/** Whether your room comes up when people hop rooms: the switch in settings, and the one-time heads-up on Nearby. */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useApi, useSession } from '@/data';
import { markSeen, seen } from '@/data/once';
import { colors } from '@/theme';
import { Card, PosterButton, Stamp, Txt } from './print';
import { useSlip } from './Slip';

/** Resolves to whether it saved. */
function useSetHoppable() {
  const api = useApi();
  const slip = useSlip();
  return async (on: boolean) => {
    try {
      await api.setHoppable(on);
      Haptics.selectionAsync().catch(() => {});
      slip(on ? 'Your room’s in the mix.' : 'Your room’s left out.');
      return true;
    } catch {
      slip('That didn’t save. Try again.');
      return false;
    }
  };
}

export function HopCard() {
  const api = useApi();
  const { data: session } = useSession();
  const setHoppable = useSetHoppable();
  const [busy, setBusy] = useState(false);
  const on = session?.hoppable;
  if (api.kind !== 'server' || on === undefined) return null;

  return (
    <Card rotate={-0.5} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <Txt variant="title" style={{ fontSize: 19, lineHeight: 24, flexShrink: 1 }}>
          Room hopping
        </Txt>
        <Stamp rotate={2} color={on ? colors.teal : colors.inkSoft} filled={on}>
          {on ? 'On' : 'Off'}
        </Stamp>
      </View>
      <Txt variant="body" style={{ marginTop: 8 }}>
        Once your room’s decorated, it can come up when people hop rooms. Turn this off and it won’t. People can still open it from your posts, songs and guestbook notes.
      </Txt>
      <PosterButton
        label={busy ? 'one moment…' : on ? 'leave mine out' : 'put mine in'}
        kind={on ? 'plain' : 'primary'}
        small
        disabled={busy}
        onPress={() => {
          setBusy(true);
          setHoppable(!on).finally(() => setBusy(false));
        }}
        style={{ alignSelf: 'flex-start', marginTop: 14 }}
      />
    </Card>
  );
}

export function HopNote({ meId }: { meId: string }) {
  const [show, setShow] = useState(false);
  const setHoppable = useSetHoppable();
  const key = `hop-note.${meId}`;
  useEffect(() => {
    let left = false;
    seen(key).then((was) => !left && setShow(!was));
    return () => {
      left = true;
    };
  }, [key]);
  if (!show) return null;

  const done = () => {
    setShow(false);
    markSeen(key);
  };
  return (
    <Card rotate={-0.7} style={{ marginTop: 24 }} innerStyle={{ padding: 18 }}>
      <Txt variant="title">New: hop rooms</Txt>
      <Txt variant="body" style={{ marginTop: 8 }}>
        Push the pin to flip through decorated rooms. Once yours is decorated, it can come up for other people too.
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
        <PosterButton label="sounds good" small onPress={done} />
        <PosterButton label="leave mine out" kind="plain" small onPress={() => setHoppable(false).then((ok) => ok && done())} />
      </View>
    </Card>
  );
}
