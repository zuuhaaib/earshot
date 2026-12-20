/** Which notifications you get, in settings. Everything's on until you turn it off. */
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { pushState, pushSupported, turnOnPush } from '@/backend/push';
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
  const [busy, setBusy] = useState<NotifyKind | null>(null);
  const [canNotify, setCanNotify] = useState(true);

  useEffect(() => {
    pushState().then((s) => setCanNotify(s !== 'off'), () => {});
  }, []);

  if (api.kind !== 'server' || !pushSupported() || !session?.me) return null;

  const flip = async (kind: NotifyKind, on: boolean) => {
    setBusy(kind);
    try {
      if (!on && (await pushState()) !== 'on' && !(await turnOnPush())) {
        setCanNotify(false);
        slip('Notifications are off for earshot. You can turn them on in your phone’s settings.');
        return;
      }
      await api.setNotify(kind, !on);
      Haptics.selectionAsync().catch(() => {});
    } catch {
      slip('That didn’t save. Try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card rotate={0.4} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
      {KINDS.map(({ kind, title, what }, i) => {
        const on = session.notify[kind];
        return (
          <Pressable
            key={kind}
            onPress={() => flip(kind, on)}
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
      {!canNotify ? (
        <Txt variant="small" tone="accent" style={{ marginTop: 8 }}>
          Notifications are off for earshot in your phone’s settings, so none of these can reach you until they’re back on.
        </Txt>
      ) : null}
    </Card>
  );
}
