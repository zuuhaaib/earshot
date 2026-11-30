/** Your room link (earshot.lol/@handle), on the You tab. Off until you turn it on. */
import React, { useState } from 'react';
import { Share, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useApi, useSession } from '@/data';
import { roomLink } from '@/data/links';
import { colors } from '@/theme';
import { Card, PosterButton, Stamp, Txt } from './print';
import { useSlip } from './Slip';

export function RoomLinkCard() {
  const api = useApi();
  const slip = useSlip();
  const { data: session } = useSession();
  const [busy, setBusy] = useState(false);

  if (api.kind !== 'server' || !session?.me) return null;
  const on = session.findable;
  const link = roomLink(session.me.handle);

  const flip = async () => {
    setBusy(true);
    try {
      await api.setFindable(!on);
      Haptics.selectionAsync().catch(() => {});
      slip(on ? 'Off. Your link doesn’t open your room any more.' : 'On. Put it in your bio.');
    } catch {
      slip('That didn’t save. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card rotate={0.5} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <Txt variant="title" style={{ fontSize: 19, lineHeight: 24, flexShrink: 1 }}>
          Your room link
        </Txt>
        <Stamp rotate={2} color={on ? colors.teal : colors.inkSoft} filled={on}>
          {on ? 'On' : 'Off'}
        </Stamp>
      </View>
      <Txt variant="meta" style={{ marginTop: 10 }} selectable>
        {link}
      </Txt>
      <Txt variant="body" style={{ marginTop: 8 }}>
        Anyone on earshot who opens it lands in your room, and can send you a song from there, wherever they are.
      </Txt>
      <Txt variant="small" tone="soft" style={{ marginTop: 8 }}>
        It only works while this is on, and never for people you’ve blocked. It shows your room, never where you are.
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
        <PosterButton label={busy ? 'one moment…' : on ? 'turn it off' : 'turn it on'} kind={on ? 'plain' : 'primary'} small disabled={busy} onPress={flip} />
        {on ? <PosterButton label="share it" small onPress={() => Share.share({ message: link, url: link }).catch(() => {})} /> : null}
      </View>
    </Card>
  );
}
