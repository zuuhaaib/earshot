/** One of your city posts, and everyone who likes it. From the number on the post, or a "liked your post" notification. */
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLive } from '@/data';
import { cityOf } from '@/data/places';
import { colors, tilt } from '@/theme';
import { BackLink } from '@/ui/Field';
import { Card, Heading, InkLink, Paper, PinBadge, Txt } from '@/ui/print';
import { SkeletonRows } from '@/ui/Skeleton';
import { Sleeve } from '@/ui/Sleeve';
import { ago } from '@/ui/SongPicker';
import { usePull } from '@/ui/usePull';

export default function PostLikes() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { data, error, reload } = useLive((a) => a.getPostLikes(id), ['city'], [id]);
  const refreshControl = usePull(reload);

  return (
    <Paper>
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
        contentContainerStyle={{
          paddingHorizontal: 20,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
          paddingTop: insets.top + 14,
          paddingBottom: insets.bottom + 36,
        }}
      >
        <BackLink />
        {data ? (
          <>
            <Card rotate={tilt(id + 'post', 1.2)} style={{ marginTop: 18 }} innerStyle={{ padding: 14 }}>
              <Txt variant="meta" tone="soft">
                {`you posted to ${cityOf(data.city)} · ${ago(data.postedAt)}`}
              </Txt>
              <View style={{ backgroundColor: colors.highlighter, paddingHorizontal: 12, paddingTop: 13, paddingBottom: 9, marginTop: 12 }}>
                <Txt variant="hand">{data.note}</Txt>
              </View>
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 16 }}>
                <Sleeve track={data.track} size={84} />
                <View style={{ flex: 1, justifyContent: 'center', paddingLeft: 2 }}>
                  <Txt variant="title" numberOfLines={2} style={{ fontSize: 19, lineHeight: 23 }}>
                    {data.track.title}
                  </Txt>
                  <Txt variant="bodyItalic" numberOfLines={1}>
                    {data.track.artist}
                  </Txt>
                </View>
              </View>
            </Card>
            <Heading style={{ marginTop: 28 }}>{data.people.length ? 'liked by' : 'no likes right now'}</Heading>
            {data.people.map((p) => (
              <Pressable
                key={p.id}
                onPress={() => router.push({ pathname: '/room/[id]', params: { id: p.id } })}
                accessibilityRole="button"
                accessibilityLabel={`Open ${p.name}'s room`}
              >
                <Card rotate={tilt(p.id, 0.8)} style={{ marginBottom: 14 }} innerStyle={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <PinBadge label={p.badge} color={p.badgeColor} size={40} rotate={tilt(p.id, 9)} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="titleSm" numberOfLines={1}>
                      {p.name}
                    </Txt>
                    <Txt variant="meta" tone="soft" numberOfLines={1}>
                      @{p.handle} · {cityOf(p.homeCity)}
                    </Txt>
                  </View>
                  <Txt variant="meta" style={{ fontSize: 16 }}>
                    →
                  </Txt>
                </Card>
              </Pressable>
            ))}
          </>
        ) : data === null ? (
          <Heading style={{ marginTop: 18 }}>that post isn’t up any more</Heading>
        ) : error ? (
          <View style={{ marginTop: 18, gap: 12 }}>
            <Heading>that didn’t load</Heading>
            <InkLink label="try again" onPress={() => void reload()} />
          </View>
        ) : (
          <SkeletonRows n={3} round style={{ marginTop: 18 }} />
        )}
      </ScrollView>
    </Paper>
  );
}
