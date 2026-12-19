/** Every jam on now, anywhere in the world, the busiest first, and a way to start your own. */
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLive } from '@/data';
import { colors, tilt } from '@/theme';
import { BackLink } from '@/ui/Field';
import { Card, Heading, Paper, PinBadge, PosterButton, Txt } from '@/ui/print';
import { SkeletonRows } from '@/ui/Skeleton';
import { Sleeve } from '@/ui/Sleeve';

export default function Jams() {
  const insets = useSafeAreaInsets();
  const { data: jams } = useLive((a) => a.getJams(), ['jam', 'city']);

  return (
    <Paper>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: 36, paddingHorizontal: 20, width: '100%', maxWidth: 560, alignSelf: 'center' }}
      >
        <BackLink />
        <Heading style={{ marginTop: 18 }} kicker="on now, anywhere">
          jams
        </Heading>
        <Txt variant="body" tone="soft">
          Someone’s Spotify Jam, and a room to talk about it. Join the Jam to hear it in sync, or just hang out in the chat.
        </Txt>
        <PosterButton label="start a jam" onPress={() => router.push('/start-jam')} style={{ marginTop: 14 }} />

        {!jams ? (
          <View style={{ marginTop: 22 }}>
            <SkeletonRows n={3} round />
          </View>
        ) : jams.length ? (
          jams.map((j) => (
            <Pressable
              key={j.id}
              onPress={() => router.push({ pathname: '/jam/[id]', params: { id: j.id } })}
              accessibilityRole="button"
              accessibilityLabel={`${j.name}, hosted by ${j.host.name}, ${j.here} here${j.playing ? `, playing ${j.playing.title}` : ''}`}
            >
              <Card rotate={tilt(j.id + 'jam', 1)} style={{ marginTop: 18 }} innerStyle={{ padding: 14 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <PinBadge label={j.host.badge} color={j.host.badgeColor} size={34} rotate={tilt(j.host.id, 9)} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="title" numberOfLines={2} style={{ fontSize: 18, lineHeight: 22 }}>
                      {j.name}
                    </Txt>
                    <Txt variant="meta" tone="soft" numberOfLines={1}>
                      {`${j.host.name.split(' ')[0].toLowerCase()} · ${j.here} here`}
                    </Txt>
                  </View>
                  <Txt variant="titleSm" color={colors.tomato}>
                    →
                  </Txt>
                </View>
                {j.playing ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 }}>
                    <Sleeve track={j.playing} size={40} record={false} playable={false} />
                    <View style={{ flex: 1 }}>
                      <Txt variant="label" tone="accent">
                        on now
                      </Txt>
                      <Txt variant="small" numberOfLines={1}>{`${j.playing.title} · ${j.playing.artist}`}</Txt>
                    </View>
                  </View>
                ) : null}
              </Card>
            </Pressable>
          ))
        ) : (
          <Card rotate={-0.8} style={{ marginTop: 22 }} innerStyle={{ padding: 16 }}>
            <Txt variant="title">No jams on right now.</Txt>
            <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
              Start one and be the first room open.
            </Txt>
          </Card>
        )}
      </ScrollView>
    </Paper>
  );
}
