/** On an artist's page: which of your friends play them. Nothing at all if none do. Tap it to see each one's song. */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useLive } from '@/data';
import { friendsLine } from '@/data/friendsLine';
import { tilt } from '@/theme';
import { Card, PinBadge, Txt } from './print';
import { DashedRule } from './SongCard';

export function ArtistFriends({ artist }: { artist: string }) {
  const { data: friends } = useLive((a) => a.getArtistFriends(artist), ['artist', 'session'], [artist]);
  const [open, setOpen] = useState(false);
  if (!friends?.length) return null;
  const line = friendsLine(friends.map((f) => f.person.name), artist);

  return (
    <Card rotate={-0.4} shadow={4} style={{ marginTop: 18 }} innerStyle={{ paddingHorizontal: 12 }}>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityLabel={line}
        accessibilityState={{ expanded: open }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}
      >
        <View style={{ flexDirection: 'row' }}>
          {friends.slice(0, 3).map((f, i) => (
            <View key={f.person.id} style={{ marginLeft: i ? -12 : 0 }}>
              <PinBadge label={f.person.badge} color={f.person.badgeColor} size={34} rotate={tilt(f.person.id, 9)} />
            </View>
          ))}
        </View>
        <Txt variant="titleSm" style={{ flex: 1 }}>
          {line}
        </Txt>
      </Pressable>
      {open
        ? friends.map((f) => (
            <View key={f.person.id}>
              <DashedRule />
              <Pressable
                onPress={() => router.push({ pathname: '/room/[id]', params: { id: f.person.id } })}
                accessibilityRole="button"
                accessibilityLabel={`${f.person.name}, mostly ${f.track.title}. Open their room`}
                style={{ paddingVertical: 10 }}
              >
                <Txt variant="titleSm" numberOfLines={1}>
                  {f.person.name}
                </Txt>
                <Txt variant="meta" tone="soft" numberOfLines={1}>
                  mostly {f.track.title}
                </Txt>
              </Pressable>
            </View>
          ))
        : null}
    </Card>
  );
}
