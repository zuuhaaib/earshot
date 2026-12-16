/** In the inbox: people who want to be friends, waiting for a yes or a quiet no. */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useApi, type Person } from '@/data';
import { tilt } from '@/theme';
import { Card, Heading, PinBadge, PosterButton, Txt } from './print';
import { useSlip } from './Slip';

export function FriendAsks({ asks }: { asks: Person[] }) {
  const api = useApi();
  const slip = useSlip();
  const [busy, setBusy] = useState<string | null>(null);
  if (!asks.length) return null;

  const answer = async (p: Person, yes: boolean) => {
    const first = p.name.split(' ')[0];
    setBusy(p.id);
    try {
      await api.answerFriend(p.id, yes);
      Haptics.selectionAsync().catch(() => {});
      slip(yes ? `You and ${first} are friends.` : `Gone. ${first} won’t be told.`);
    } catch {
      slip('That didn’t go through. Try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ marginTop: 24 }}>
      <Heading>{asks.length === 1 ? 'wants to be friends' : 'want to be friends'}</Heading>
      <View style={{ gap: 16 }}>
        {asks.map((p) => (
          <Card key={p.id} rotate={tilt(p.id + 'f', 0.8)} innerStyle={{ padding: 14 }}>
            <Pressable
              onPress={() => router.push({ pathname: '/room/[id]', params: { id: p.id } })}
              accessibilityRole="button"
              accessibilityLabel={`Open ${p.name}'s room`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
            >
              <PinBadge label={p.badge} color={p.badgeColor} size={42} rotate={tilt(p.id, 9)} />
              <View style={{ flex: 1 }}>
                <Txt variant="titleSm" numberOfLines={1}>
                  {p.name}
                </Txt>
                <Txt variant="meta" tone="soft" numberOfLines={1}>
                  @{p.handle}
                </Txt>
              </View>
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <PosterButton label="yes" small disabled={busy !== null} onPress={() => answer(p, true)} style={{ flex: 1 }} />
              <PosterButton label="no thanks" kind="plain" small disabled={busy !== null} onPress={() => answer(p, false)} style={{ flex: 1 }} />
            </View>
          </Card>
        ))}
      </View>
      <Txt variant="small" tone="soft" style={{ marginTop: 12 }}>
        Friends see what each other plays while sharing, wherever they are. Never where. Say no and they’re never told.
      </Txt>
    </View>
  );
}
