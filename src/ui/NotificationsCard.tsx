/** Which notifications you get, in settings. Everything's on until you turn it off. */
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { pushState, pushSupported, turnOnPush, type PushState } from '@/backend/push';
import { useApi, useSession, type NotifyKind } from '@/data';
import { colors } from '@/theme';
import { Card, Stamp, Txt } from './print';
import { useSlip } from './Slip';

const KINDS: { kind: NotifyKind; title: string; what: string }[] = [
  { kind: 'songs', title: 'Songs', what: 'When someone sends you a song, or says yes to yours.' },
  { kind: 'messages', title: 'Messages', what: 'New messages in your chats.' },
  { kind: 'jams', title: 'Jams', what: 'What people say in a jam you’re in. After a few in a row, the rest come without a sound.' },
  { kind: 'friends', title: 'Friends', what: 'When someone asks to be your friend.' },
  { kind: 'guestbook', title: 'Guestbook', what: 'When someone signs your guestbook.' },
  { kind: 'likes', title: 'Likes and comments', what: 'When someone likes or comments on your city post, or replies to your comment there.' },
  { kind: 'brackets', title: 'Brackets', what: 'When your nomination makes the bracket, how your picks do, and replies to what you said.' },
];

export function NotificationsCard() {
  const api = useApi();
  const slip = useSlip();
  const { data: session } = useSession();
  const [busy, setBusy] = useState<NotifyKind | 'all' | null>(null);
  const [phone, setPhone] = useState<PushState | null>(null);

  useEffect(() => {
    pushState().then(setPhone, () => {});
  }, []);

  if (api.kind !== 'server' || !pushSupported() || !session?.me) return null;

  const change = async (what: NotifyKind | 'all', on: boolean) => {
    setBusy(what);
    try {
      if (on && (await pushState()) !== 'on') {
        const allowed = await turnOnPush();
        setPhone(allowed ? 'on' : 'off');
        if (!allowed) return slip('Notifications are off for earshot. You can turn them on in your phone’s settings.');
      }
      for (const { kind } of KINDS) {
        if (what === kind || (what === 'all' && session.notify[kind] !== on)) await api.setNotify(kind, on);
      }
      Haptics.selectionAsync().catch(() => {});
    } catch {
      slip('That didn’t save. Try again.');
    } finally {
      setBusy(null);
    }
  };

  // Until the phone has been asked, nothing can arrive, even with every kind on.
  const count = phone === 'ask' ? 0 : KINDS.filter(({ kind }) => session.notify[kind]).length;
  const allOn = count === KINDS.length;

  return (
    <Card rotate={0.4} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
      {/* the master switch: a solid bar across the top of the card, so it doesn't read as one more kind */}
      <Pressable
        onPress={() => change('all', !allOn)}
        disabled={busy !== null}
        accessibilityRole="switch"
        accessibilityState={{ checked: allOn, disabled: busy !== null }}
        accessibilityLabel="All notifications"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, margin: -16, marginBottom: 6, padding: 16, backgroundColor: colors.ink }}
      >
        <View style={{ flex: 1 }}>
          <Txt variant="poster" color={colors.card} style={{ fontSize: 19, lineHeight: 25 }}>
            all notifications
          </Txt>
          <Txt variant="small" color={colors.card}>
            {allOn ? 'Tap to turn them all off.' : 'Tap to turn them all on.'}
          </Txt>
        </View>
        <Stamp rotate={2} color={allOn ? colors.teal : colors.card} filled={allOn}>
          {busy === 'all' ? '…' : allOn ? 'On' : count ? 'Some on' : 'Off'}
        </Stamp>
      </Pressable>
      {KINDS.map(({ kind, title, what }, i) => {
        const on = session.notify[kind];
        return (
          <Pressable
            key={kind}
            onPress={() => change(kind, !on)}
            disabled={busy !== null}
            accessibilityRole="switch"
            accessibilityState={{ checked: on, disabled: busy !== null }}
            accessibilityLabel={`${title} notifications`}
            accessibilityHint={what}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.inkSoft }}
          >
            <View style={{ flex: 1 }}>
              <Txt variant="title" style={{ fontSize: 17, lineHeight: 22 }}>
                {title}
              </Txt>
              <Txt variant="small" tone="soft">
                {what}
              </Txt>
            </View>
            <Stamp rotate={2} color={on ? colors.teal : colors.inkSoft} filled={on}>
              {busy === kind ? '…' : on ? 'On' : 'Off'}
            </Stamp>
          </Pressable>
        );
      })}
      <Txt variant="small" tone="soft" style={{ marginTop: 8 }}>
        Turning one off only stops the buzz. Everything still shows up in the app.
      </Txt>
      {phone === 'off' ? (
        <Txt variant="small" tone="accent" style={{ marginTop: 8 }}>
          Notifications are off for earshot in your phone’s settings, so none of these can reach you until they’re back on.
        </Txt>
      ) : null}
    </Card>
  );
}
