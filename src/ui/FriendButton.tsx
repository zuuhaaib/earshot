/** On someone's room: ask to be friends, say yes, take it back, or stop. Both of you have to agree. */
import React, { useState } from 'react';
import { View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useApi, useLive, type Person } from '@/data';
import { hitLimit } from '@/data/api';
import { PosterButton } from './print';
import { Sheet, type SheetSpec } from './Sheet';
import { useSlip } from './Slip';

export function FriendButton({ person }: { person: Person }) {
  const api = useApi();
  const slip = useSlip();
  const { data: stand } = useLive((a) => a.getFriendship(person.id), ['inbox', 'session'], [person.id]);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  if (api.kind !== 'server' || person.seeded || !stand) return null;
  const first = person.name.split(' ')[0];

  const run = async (job: () => Promise<string>) => {
    setBusy(true);
    try {
      slip(await job());
      Haptics.selectionAsync().catch(() => {});
    } catch (e) {
      slip(hitLimit(e) ? 'That’s a lot of friends for one day. Try again tomorrow.' : 'That didn’t go through. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const ask = () =>
    run(async () => ((await api.askFriend(person.id)) === 'friends' ? `You and ${first} are friends.` : `Asked. If ${first} says yes, they’ll show up in your friends.`));
  const end = (title: string, note: string, label: string, done: string) =>
    setSheet({ title, note, actions: [{ label, loud: true, onPress: () => run(() => api.endFriend(person.id).then(() => done)) }] });

  const now = {
    none: { label: 'add friend', press: ask },
    asked: { label: `say yes to being friends`, press: ask },
    sent: {
      label: 'friend request sent',
      press: () => end('Take back your request?', `${first} isn’t told.`, 'take it back', 'Taken back.'),
    },
    friends: {
      label: 'friends',
      press: () => end(`Stop being friends with ${first}?`, 'You won’t see each other in friends any more. They aren’t told, and any chat you have stays.', 'stop being friends', 'Done. They aren’t told.'),
    },
  }[stand];

  return (
    <View style={{ marginTop: 10 }}>
      <PosterButton label={busy ? 'one moment…' : now.label} kind="plain" disabled={busy} onPress={now.press} />
      <Sheet spec={sheet} onClose={() => setSheet(null)} />
    </View>
  );
}
