/** All your friends, A to Z, opened from your profile on You. Only you can see this list. */
import React from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLive } from '@/data';
import { tilt } from '@/theme';
import { BackLink } from '@/ui/Field';
import { FindFriends } from '@/ui/FindFriends';
import { Heading, InkLink, Paper, PinBadge, Txt } from '@/ui/print';
import { DashedRule } from '@/ui/SongCard';

export default function Friends() {
  const insets = useSafeAreaInsets();
  const { data: friends, error } = useLive((a) => a.getFriends(), ['inbox', 'session']);
  const people = (friends ?? []).map((f) => f.person).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Paper>
      <FlatList
        data={people}
        keyExtractor={(p) => p.id}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: insets.top + 14,
          paddingBottom: insets.bottom + 36,
          paddingHorizontal: 16,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
        }}
        ListHeaderComponent={
          <View style={{ marginBottom: 8 }}>
            <BackLink label="you" />
            <Heading style={{ marginTop: 18 }}>your friends</Heading>
            {people.length ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Txt variant="meta" tone="soft" style={{ flexShrink: 1 }}>
                  {people.length === 1 ? '1 friend' : `${people.length} friends`}. Only you can see this.
                </Txt>
                <InkLink label="add a friend" onPress={() => router.push('/add-friend' as Href)} />
              </View>
            ) : null}
          </View>
        }
        ItemSeparatorComponent={DashedRule}
        renderItem={({ item: p }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/room/[id]', params: { id: p.id } })}
            accessibilityRole="button"
            accessibilityLabel={`Open ${p.name}'s room`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}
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
            <Txt variant="title">→</Txt>
          </Pressable>
        )}
        ListEmptyComponent={
          friends ? (
            <FindFriends none />
          ) : (
            <Txt variant="body" tone="soft">
              {error ? 'Your friends didn’t load. Go back and try again.' : 'one moment…'}
            </Txt>
          )
        }
      />
    </Paper>
  );
}
