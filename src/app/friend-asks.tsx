/** Everyone who wants to be your friend, opened from the inbox when there are more than a couple. */
import React from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLive } from '@/data';
import { tilt } from '@/theme';
import { BackLink } from '@/ui/Field';
import { FRIENDS_MEANS, useAnswerFriend } from '@/ui/FriendAsks';
import { Heading, Paper, PinBadge, PosterButton, Txt } from '@/ui/print';
import { DashedRule } from '@/ui/SongCard';

export default function FriendAsksScreen() {
  const insets = useSafeAreaInsets();
  const { data: asks, error } = useLive((a) => a.getFriendAsks(), ['inbox', 'session']);
  const { answer, busy } = useAnswerFriend();

  return (
    <Paper>
      <FlatList
        data={asks ?? []}
        keyExtractor={(p) => p.id}
        extraData={busy}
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
            <BackLink label="inbox" />
            <Heading style={{ marginTop: 18 }}>want to be friends</Heading>
            <Txt variant="small" tone="soft">
              {FRIENDS_MEANS}
            </Txt>
          </View>
        }
        ItemSeparatorComponent={DashedRule}
        renderItem={({ item: p }) => (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 }}>
            <Pressable
              onPress={() => router.push({ pathname: '/room/[id]', params: { id: p.id } })}
              accessibilityRole="button"
              accessibilityLabel={`Open ${p.name}'s room`}
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
            >
              <PinBadge label={p.badge} color={p.badgeColor} size={38} rotate={tilt(p.id, 9)} />
              <View style={{ flex: 1 }}>
                <Txt variant="titleSm" numberOfLines={1}>
                  {p.name}
                </Txt>
                <Txt variant="meta" tone="soft" numberOfLines={1}>
                  @{p.handle}
                </Txt>
              </View>
            </Pressable>
            <PosterButton label="yes" small disabled={busy !== null} accessibilityLabel={`Yes to ${p.name}`} onPress={() => answer(p, true)} />
            <PosterButton label="no" kind="plain" small disabled={busy !== null} accessibilityLabel={`No to ${p.name}`} onPress={() => answer(p, false)} />
          </View>
        )}
        ListEmptyComponent={
          <Txt variant="body" tone="soft" style={{ marginTop: 12 }}>
            {asks ? 'That’s everyone.' : error ? 'These didn’t load. Go back and try again.' : 'one moment…'}
          </Txt>
        }
      />
    </Paper>
  );
}
