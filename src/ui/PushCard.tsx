/**
 * Where earshot asks to send notifications: the inbox, where they'd point, and once you've put a song on or voted.
 * `once`: outside the inbox, "not now" is for good.
 */
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { pushState, turnOnPush, type PushState } from '@/backend/push';
import { markSeen, seen } from '@/data/once';
import { Card, PosterButton, Txt } from './print';
import { useSlip } from './Slip';

const KEY = 'push-not-now';

export function PushCard({ once = false }: { once?: boolean }) {
  const slip = useSlip();
  const [state, setState] = useState<PushState | null>(null);
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState(false);

  // on every visit: it may have been answered on another screen since
  useFocusEffect(
    useCallback(() => {
      (async () => {
        if (once && (await seen(KEY))) return setLater(true); // checked first, so it never flashes up and goes
        setState(await pushState().catch(() => 'unsupported' as const));
      })();
    }, [once]),
  );

  if (later || state !== 'ask') return null;

  const turnOn = async () => {
    setBusy(true);
    try {
      const on = await turnOnPush();
      setState(on ? 'on' : 'off');
      slip(on ? 'Notifications on. Songs will find you.' : 'No notifications. You can change that in your phone’s settings.');
    } catch {
      slip('Couldn’t set up notifications just now. Try again later.');
      setBusy(false);
    }
  };

  const notNow = () => {
    setLater(true);
    if (once) markSeen(KEY);
  };

  return (
    <Card rotate={0.8} style={{ marginTop: 24 }} innerStyle={{ padding: 18 }}>
      <Txt variant="title">Want a tap on the shoulder?</Txt>
      <Txt variant="body" style={{ marginTop: 8 }}>
        earshot can tell you when someone sends you a song, says yes to yours, writes to you, or signs your guestbook. Never
        who’s nearby, and never a no. (One more, only if you switch it on in settings: when a song finds its twin nearby.)
      </Txt>
      <Txt variant="small" tone="soft" style={{ marginTop: 8 }}>
        Messages show what they say, so they can appear on your lock screen. Pick which kinds you get in settings.
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
        <PosterButton label={busy ? 'asking…' : 'turn on notifications'} small disabled={busy} onPress={turnOn} />
        <PosterButton label="not now" kind="plain" small onPress={notNow} />
      </View>
    </Card>
  );
}
