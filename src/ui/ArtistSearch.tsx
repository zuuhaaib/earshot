/**
 * Find an artist and go to their room on this board: names from the music catalogue, each with how many threads
 * they have here. Before you type, a few to start from: who the board is talking about, then who you've had on lately.
 */
import React, { useEffect, useState } from 'react';
import { Keyboard, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useApi, useLive, type ArtistPick } from '@/data';
import { music } from '@/music';
import { colors } from '@/theme';
import { Field } from './Field';
import { Card, Txt } from './print';
import { DashedRule } from './SongCard';

const threadsHere = (n: number) => (n ? `${n} ${n === 1 ? 'thread' : 'threads'} here` : 'no threads here yet');

function Row({ a, onPress }: { a: ArtistPick; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${a.name}, ${threadsHere(a.threads)}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 }}
    >
      {a.artworkUrl ? (
        <Image source={{ uri: a.artworkUrl }} style={{ width: 42, height: 42, borderRadius: 21, borderWidth: 2, borderColor: colors.ink }} />
      ) : (
        <View style={{ width: 42, height: 42, borderRadius: 21, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.highlighter, alignItems: 'center', justifyContent: 'center' }}>
          <Txt variant="titleSm">{a.name.slice(0, 1).toUpperCase()}</Txt>
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Txt variant="titleSm" numberOfLines={1}>
          {a.name}
        </Txt>
        <Txt variant="meta" tone={a.threads ? 'accent' : 'soft'}>
          {threadsHere(a.threads)}
        </Txt>
      </View>
      <Txt variant="meta" style={{ fontSize: 16 }}>
        →
      </Txt>
    </Pressable>
  );
}

export function ArtistSearch({ scope }: { scope: string }) {
  const api = useApi();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ q: string; picks: ArtistPick[] | null }>({ q: '', picks: [] });
  const suggested = useLive((a) => a.findArtists(scope, []), ['city'], [scope]);

  const asked = q.trim();
  useEffect(() => {
    if (!asked) return;
    const stop = new AbortController();
    const t = setTimeout(async () => {
      try {
        const hits = await music.searchArtists(asked, { signal: stop.signal });
        const counts = hits.length ? await api.findArtists(scope, hits.map((h) => h.name)) : [];
        if (stop.signal.aborted) return;
        setFound({ q: asked, picks: hits.map((h, i) => ({ ...h, threads: counts[i]?.threads ?? 0 })) });
      } catch {
        if (!stop.signal.aborted) setFound({ q: asked, picks: null });
      }
    }, 300);
    return () => {
      clearTimeout(t);
      stop.abort();
    };
  }, [asked, scope, api]);

  const go = (name: string) => {
    Keyboard.dismiss();
    setQ('');
    setOpen(false);
    router.push({ pathname: '/artist/[name]', params: { name, scope } });
  };

  const picks = asked ? (found.q === asked ? found.picks : undefined) : open ? suggested.data?.slice(0, 5) : undefined;

  return (
    <View style={{ marginTop: 14 }}>
      <Field
        value={q}
        onChangeText={setQ}
        onFocus={() => setOpen(true)}
        placeholder="find an artist"
        accessibilityLabel="Find an artist"
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
      {open || asked ? (
        <Card style={{ marginTop: 8 }} innerStyle={{ paddingHorizontal: 12, paddingVertical: 4 }}>
          {picks === null ? (
            <Txt variant="small" tone="soft" style={{ paddingVertical: 10 }}>
              Couldn’t search right now. Try again in a bit.
            </Txt>
          ) : picks === undefined ? (
            <Txt variant="small" tone="soft" style={{ paddingVertical: 10 }}>
              Looking…
            </Txt>
          ) : picks.length === 0 ? (
            <Txt variant="small" tone="soft" style={{ paddingVertical: 10 }}>
              {asked ? 'No artist by that name.' : 'Type a name to find their room.'}
            </Txt>
          ) : (
            picks.map((a, i) => (
              <View key={a.name}>
                {i > 0 ? <DashedRule /> : null}
                <Row a={a} onPress={() => go(a.name)} />
              </View>
            ))
          )}
          {!asked ? (
            <Pressable onPress={() => (Keyboard.dismiss(), setOpen(false))} accessibilityRole="button" style={{ alignSelf: 'flex-end', paddingVertical: 8 }}>
              <Txt variant="meta" tone="soft">
                close
              </Txt>
            </Pressable>
          ) : null}
        </Card>
      ) : null}
    </View>
  );
}
