/** Ways in to your taste twins: the card on You, the heads-up on Nearby when they were new, and the switch in settings. */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, type Href } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useApi, useSession, type TwinKind } from '@/data';
import { markSeen, onFewDays, seen } from '@/data/once';
import { colors } from '@/theme';
import { Card, PosterButton, Stamp, Txt } from './print';
import { useSlip } from './Slip';

const openTwin = (kind: TwinKind) => router.push(`/twin/${kind}` as Href); // cast: the typed route list only learns about new screens when the dev server next runs

/** Resolves to whether it saved. */
function useSetTwinnable() {
  const api = useApi();
  const slip = useSlip();
  const [busy, setBusy] = useState(false);
  const set = async (on: boolean) => {
    setBusy(true);
    try {
      await api.setTwinnable(on);
      Haptics.selectionAsync().catch(() => {});
      return true;
    } catch {
      slip('That didn’t save. Try again.');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { set, busy };
}

/** Twins are off for you, so there's nothing to look for. */
export function InHiding() {
  const { set, busy } = useSetTwinnable();
  return (
    <>
      <Txt variant="body" style={{ marginTop: 6 }}>
        You’re in hiding. To find yours, you have to be findable.
      </Txt>
      <PosterButton label={busy ? 'one moment…' : 'come out of hiding'} kind="plain" small disabled={busy} onPress={() => set(true)} style={{ alignSelf: 'flex-start', marginTop: 14 }} />
    </>
  );
}

export function TwinCard() {
  const { data: session } = useSession();
  const on = session?.twinnable;
  if (on === undefined) return null;
  return (
    <Card rotate={-0.5} style={{ marginTop: 26 }} innerStyle={{ padding: 16 }}>
      <Txt variant="titleSm">Your twins</Txt>
      {on ? (
        <>
          <Txt variant="body" tone="soft" style={{ marginTop: 4 }}>
            One for this week. One for life.
          </Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
            <PosterButton label="twin of the week" small onPress={() => openTwin('week')} />
            <PosterButton label="twinem4life" kind="plain" small onPress={() => openTwin('life')} />
          </View>
          <Txt variant="small" tone="soft" style={{ marginTop: 12 }}>
            A new weekly twin every Monday. The other one’s for life, unless someone closer turns up.
          </Txt>
        </>
      ) : (
        <InHiding />
      )}
    </Card>
  );
}

/** On Nearby until it's answered, or for two days. Waits for the room hopping and playlist ones, so there's one at a time. */
export function TwinNote({ meId }: { meId: string }) {
  const [show, setShow] = useState(false);
  const { set, busy } = useSetTwinnable();
  const { data: session } = useSession();
  const hoppable = session?.hoppable;
  const key = `twin-note.${meId}`;
  useEffect(() => {
    let left = false;
    (async () => {
      if ((await seen(key)) || (hoppable && !(await seen(`hop-note.${meId}`))) || !(await seen(`tape-note.${meId}`))) return;
      if (!left && (await onFewDays(`${key}.days`, 2)) && !left) setShow(true);
    })();
    return () => {
      left = true;
    };
  }, [key, meId, hoppable]);
  if (!show) return null;

  const done = () => {
    setShow(false);
    markSeen(key);
  };
  return (
    <Card rotate={0.7} style={{ marginTop: 24 }} innerStyle={{ padding: 18 }}>
      <Txt variant="title">New: you’ve got a twin</Txt>
      <Txt variant="body" style={{ marginTop: 8 }}>
        Somebody on earshot plays what you play. Go see who. You can come up as someone’s twin too.
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
        <PosterButton
          label="find my twin"
          small
          onPress={() => {
            done();
            openTwin('week');
          }}
        />
        <PosterButton label="leave me out" kind="plain" small disabled={busy} onPress={() => set(false).then((ok) => ok && done())} />
      </View>
    </Card>
  );
}

export function TwinSwitch() {
  const { data: session } = useSession();
  const { set, busy } = useSetTwinnable();
  const on = session?.twinnable;
  if (on === undefined) return null;
  return (
    <Card rotate={0.5} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <Txt variant="title" style={{ fontSize: 19, lineHeight: 24, flexShrink: 1 }}>
          Twins
        </Txt>
        <Stamp rotate={2} color={on ? colors.teal : colors.inkSoft} filled={on}>
          {on ? 'On' : 'Off'}
        </Stamp>
      </View>
      <Txt variant="body" style={{ marginTop: 8 }}>
        Off means you can’t look for yours, and nobody sees who you are. Someone who matches you may still see your city or country.
      </Txt>
      <PosterButton label={busy ? 'one moment…' : on ? 'go into hiding' : 'come out of hiding'} kind={on ? 'plain' : 'primary'} small disabled={busy} onPress={() => set(!on)} style={{ alignSelf: 'flex-start', marginTop: 14 }} />
    </Card>
  );
}
