/** On You: an artist picked for you each week from a friend's listening, and what your friends play most. Nothing until a friend has played something. */
import React from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useLive } from '@/data';
import { tilt } from '@/theme';
import { BadgeStack } from './BadgeStack';
import { Card, Heading, PinBadge, Txt } from './print';
import { Sleeve } from './Sleeve';
import { DashedRule } from './SongCard';

const first = (name: string) => name.split(' ')[0];

export function HandMeDowns({ scope }: { scope: string }) {
  const { data } = useLive((a) => a.getHandMeDowns(), ['inbox', 'session']);
  if (!data?.chart.length) return null;
  const { pick, chart } = data;
  const open = (artist: string) => router.push({ pathname: '/artist/[name]', params: { name: artist, scope } });
  const only = chart.every((c) => c.friends === 1 && c.people[0].id === chart[0].people[0].id) ? first(chart[0].people[0].name) : null;

  return (
    <View style={{ marginTop: 34 }}>
      <Heading>hand-me-downs</Heading>
      {pick ? (
        <Card rotate={0.5} style={{ marginBottom: 18 }} innerStyle={{ padding: 16 }}>
          <Txt variant="label" tone="soft">
            One for you
          </Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 12 }}>
            <Sleeve track={pick.track} size={76} record={false} />
            <Pressable
              onPress={() => open(pick.track.artist)}
              accessibilityRole="button"
              accessibilityLabel={`One for you: ${pick.track.artist}. Open their page`}
              style={{ flex: 1, minHeight: 76, justifyContent: 'center' }}
            >
              <Txt variant="title" numberOfLines={2}>
                {pick.track.artist}
              </Txt>
              <Txt variant="small" tone="soft" numberOfLines={2} style={{ marginTop: 4 }}>
                Start with “{pick.track.title}”
              </Txt>
            </Pressable>
          </View>
          <Pressable
            onPress={() => router.push({ pathname: '/room/[id]', params: { id: pick.person.id } })}
            accessibilityRole="button"
            accessibilityHint={`Opens ${first(pick.person.name)}’s room`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 }}
          >
            <PinBadge label={pick.person.badge} color={pick.person.badgeColor} size={34} rotate={tilt(pick.person.id, 9)} />
            <Txt variant="small" style={{ flex: 1 }}>
              You and {first(pick.person.name)} both play {pick.because}. {first(pick.person.name)}’s been playing this a lot.
            </Txt>
          </Pressable>
        </Card>
      ) : null}
      <Card rotate={-0.4} innerStyle={{ paddingHorizontal: 12, paddingTop: 14, paddingBottom: 4 }}>
        <Txt variant="label" tone="soft" style={{ marginBottom: 4 }}>
          {only ? `What ${only}’s been playing` : 'What your friends are playing'}
        </Txt>
        {chart.map((c, i) => (
          <View key={c.track.id}>
            {i > 0 ? <DashedRule /> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
              <Txt variant="titleSm" style={{ width: 16 }}>
                {i + 1}
              </Txt>
              <Sleeve track={c.track} size={44} record={false} />
              <Pressable
                onPress={() => open(c.track.artist)}
                accessibilityRole="button"
                accessibilityLabel={`${i + 1}, ${c.track.artist}${only ? '' : `, ${c.friends === 1 ? first(c.people[0].name) : `${c.friends} friends`}`}. Open their page`}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}
              >
                <View style={{ flex: 1 }}>
                  <Txt variant="titleSm" numberOfLines={2}>
                    {c.track.artist}
                  </Txt>
                  {only ? null : (
                    <Txt variant="meta" tone="soft" numberOfLines={1}>
                      {c.friends === 1 ? first(c.people[0].name) : `${c.friends} friends`}
                    </Txt>
                  )}
                </View>
                {only ? null : <BadgeStack people={c.people} />}
              </Pressable>
            </View>
          </View>
        ))}
      </Card>
    </View>
  );
}
