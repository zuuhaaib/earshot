/**
 * The only door the screens use to reach data: `useApi()` for doing things,
 * `useLive()` for showing things that stay current.
 *
 * To move earshot onto a real backend, build something else that implements
 * `EarshotApi` and hand it to the provider here. Nothing in src/app changes.
 */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { colors } from '@/theme';
import { Card, Paper, PosterButton, Txt } from '@/ui/print';
import type { EarshotApi, Topic } from './api';
import { callServer, isLoggedIn, logOut as logOutOfBackend } from '@/backend/accounts';
import { cloudConfigured } from '@/backend/config';
import { listenToServer } from '@/backend/live';
import { CloudApi } from './cloud/CloudApi';
import { keep } from './keep';
import { openExpoDriver } from './local/expoDriver';
import { expoSecurity } from './local/expoSecurity';
import { LocalApi } from './local/LocalApi';

export type { EarshotApi, Topic } from './api';
export * from './types';

// One connection for the life of the app. Kept on globalThis so a hot reload
// during development reuses it instead of opening the database a second time.
const shared = globalThis as { __earshotApi?: Promise<EarshotApi> };

const sharedPhone = globalThis as { __earshotPhone?: Promise<LocalApi> };

/** The database on this phone. Used for everything when there's no backend, and to import an old account when there is. */
export function openPhone(): Promise<LocalApi> {
  sharedPhone.__earshotPhone ??= (async () => {
    const api = new LocalApi(await openExpoDriver(), Date.now, Math.random, expoSecurity);
    await api.init();
    return api;
  })().catch((e) => {
    sharedPhone.__earshotPhone = undefined;
    throw e;
  });
  return sharedPhone.__earshotPhone;
}

function openLocal(): Promise<EarshotApi> {
  shared.__earshotApi ??= (async () => {
    // With the backend configured, everything lives there.
    if (cloudConfigured()) return new CloudApi(callServer, logOutOfBackend, isLoggedIn, listenToServer);
    return openPhone();
  })().catch((e) => {
    shared.__earshotApi = undefined; // let "try again" really try again
    throw e;
  });
  return shared.__earshotApi;
}

/** Ask who's here before the screens can be drawn (the fonts are still loading), so the answer is ready or on its way when they are. */
export const startEarly = () => void openLocal().then((api) => api.getSession()).catch(() => {}); // the screens ask again, and say so if it fails

const ApiContext = createContext<EarshotApi | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [api, setApi] = useState<EarshotApi | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    openLocal().then(
      (a) => alive && setApi(a),
      (e) => alive && setError(e instanceof Error ? e : new Error(String(e))),
    );
    return () => {
      alive = false;
    };
  }, [attempt]);

  if (api) return <ApiContext.Provider value={api}>{children}</ApiContext.Provider>;

  return (
    <Paper>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 }}>
        {error ? (
          <Card rotate={-1} innerStyle={{ padding: 20 }}>
            <Txt variant="title">The record skipped.</Txt>
            <Txt variant="body" tone="soft" style={{ marginTop: 8 }}>
              earshot couldn’t open its storage on this phone, so there’s nothing to show yet. Trying again usually does it.
            </Txt>
            <Txt variant="meta" tone="soft" style={{ marginTop: 10 }}>
              {error.message}
            </Txt>
            <PosterButton label="try again" onPress={() => {
                setError(null);
                setAttempt((n) => n + 1);
              }} style={{ marginTop: 16, alignSelf: 'flex-start' }} />
          </Card>
        ) : (
          <>
            <Txt variant="wordmark">earshot</Txt>
            <Txt variant="hand" color={colors.inkSoft} style={{ marginTop: 6 }}>
              dropping the needle…
            </Txt>
          </>
        )}
      </View>
    </Paper>
  );
}

export function useApi(): EarshotApi {
  const api = useContext(ApiContext);
  if (!api) throw new Error('useApi must be used inside <DataProvider>');
  return api;
}

/** `reload` resolves once the answer is in: whether it worked. */
type Live<T> = { data: T | undefined; error: Error | null; loading: boolean; reload: () => Promise<boolean> };

// Every live screen's reload, so all of them can fetch again at once (when the connection comes back).
const reloaders = new Set<() => void>();
export const reloadEverything = () => reloaders.forEach((reload) => reload());

/**
 * Load something and keep it current: reloads whenever one of `topics`
 * changes, or when `deps` do. A screen that's covered or on another tab waits,
 * and reloads once when you're back on it, unless it's `always` needed.
 */
export function useLive<T>(load: (api: EarshotApi) => Promise<T>, topics: Topic[], deps: unknown[] = [], always = false): Live<T> {
  const api = useApi();
  const [state, setState] = useState<Omit<Live<T>, 'reload'>>({ data: undefined, error: null, loading: true });
  const loader = useRef(load);
  useEffect(() => {
    loader.current = load;
  });
  const seq = useRef(0);
  const alive = useRef(true);
  const shown = useRef(false);
  const stale = useRef(false); // something changed while it was hidden

  const run = useCallback(() => {
    stale.current = false;
    const n = ++seq.current;
    return loader.current(api).then(
      (data) => {
        if (alive.current && n === seq.current) setState((s) => ({ data: keep(s.data, data), error: null, loading: false }));
        return true;
      },
      (e) => {
        if (alive.current && n === seq.current)
          setState((s) => ({ ...s, error: e instanceof Error ? e : new Error(String(e)), loading: false }));
        return false;
      },
    );
  }, [api]);

  const changed = useCallback(() => {
    if (always || shown.current) run();
    else stale.current = true;
  }, [always, run]);
  useFocusEffect(
    useCallback(() => {
      shown.current = true;
      if (stale.current) run();
      return () => {
        shown.current = false;
      };
    }, [run]),
  );

  const topicKey = topics.join(',');
  useEffect(() => {
    alive.current = true;
    run();
    const stops = topicKey ? topicKey.split(',').map((t) => api.subscribe(t as Topic, changed)) : [];
    reloaders.add(changed);
    return () => {
      alive.current = false;
      stops.forEach((stop) => stop());
      reloaders.delete(changed);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, run, changed, topicKey, ...deps]);

  return { ...state, reload: run };
}

/** Who's signed in, whether they're on air, and roughly where the phone is. */
export const useSession = () => useLive((api) => api.getSession(), ['session'], [], true);

/**
 * While the screen using this is in front, ask for anything new every `ms`.
 * (Locally this is what lets residents' songs and replies arrive.) `liveMs` is how
 * often while changes are being announced as they happen: the default suits anything
 * the server sends notices about; say less for what it doesn't, like comments.
 */
export function usePulse(ms: number, liveMs?: number) {
  const api = useApi();
  useFocusEffect(
    useCallback(() => {
      const beat = () => {
        api.refreshNearby(liveMs).catch(() => {});
      };
      beat();
      const timer = setInterval(beat, ms);
      return () => clearInterval(timer);
    }, [api, ms, liveMs]),
  );
}
