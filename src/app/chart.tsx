/** This week's chart for your area: songs, ranked by how many different people played them here. No names. */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLive, useSession } from '@/data';
import { areaById } from '@/data/areas';
import { colors } from '@/theme';
import { BackLink, TrackRow } from '@/ui/Field';
import { Card, Heading, Paper, Stamp, Txt } from '@/ui/print';
import { DashedRule } from '@/ui/SongCard';
import { SkeletonRows } from '@/ui/Skeleton';

export default function ChartScreen() {
  const insets = useSafeAreaInsets();
  // area: another neighbourhood's chart, opened from the city map; otherwise yours
  const { area: other } = useLocalSearchParams<{ area?: string }>();
  const { data: session } = useSession();
  const { data: chart, loading } = useLive((a) => a.getAreaChart(other), ['nearby', 'session'], [other]);
  const area = other ? areaById(other).name : (session?.area?.name ?? 'your area');

  return (
    <Paper>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: insets.top + 14,
          paddingBottom: insets.bottom + 32,
          paddingHorizontal: 20,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
        }}
      >
        <BackLink />
        <Heading style={{ marginTop: 18 }} kicker="this week">
          {area}
        </Heading>
        <Txt variant="body" tone="soft">
          The songs the most different people played here on air over the last seven days. Playing one on repeat only counts once.
        </Txt>

        {loading ? <SkeletonRows n={6} /> : chart?.length ? (
          <Card style={{ marginTop: 18 }} innerStyle={{ paddingHorizontal: 12, paddingVertical: 4 }}>
            {chart.map((c, i) => (
              <View key={c.track.id}>
                {i > 0 ? <DashedRule /> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Txt variant="titleSm" tone="accent" style={{ width: 26 }} accessibilityLabel={`Number ${i + 1}`}>
                    {i + 1}
                  </Txt>
                  <View style={{ flex: 1 }}>
                    <TrackRow
                      track={c.track}
                      size={46}
                      right={
                        <Txt variant="meta" tone="soft">
                          {c.people === 1 ? '1 person' : `${c.people} people`}
                        </Txt>
                      }
                    />
                    {c.earlyDays && c.earlyDays >= 1 ? (
                      <View style={{ alignSelf: 'flex-start', marginLeft: 6, marginBottom: 8 }}>
                        <Stamp rotate={-2} color={colors.teal} filled>
                          {`you called it · ${c.earlyDays === 1 ? '1 day' : `${c.earlyDays} days`} early`}
                        </Stamp>
                      </View>
                    ) : null}
                  </View>
                </View>
              </View>
            ))}
          </Card>
        ) : (
          <Card rotate={-0.6} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
            <Txt variant="title">Nothing on the chart yet.</Txt>
            <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
              It fills up as people around here go on air. Put something on and you might be the one who called it.
            </Txt>
          </Card>
        )}

        <Txt variant="small" tone="soft" style={{ marginTop: 14 }}>
          “You called it” means you played it here before anyone else did. Only you see your stamps.
        </Txt>
      </ScrollView>
    </Paper>
  );
}
