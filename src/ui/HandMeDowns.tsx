/** On You: an artist picked for you each week from a friend's listening, and what your friends play most (swipe for the ones new to you). Nothing until a friend has played something. */
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useLive } from '@/data';
import { tilt } from '@/theme';
import { BadgeStack } from './BadgeStack';
import type { HandMeDowns as Data } from '@/data/types';
import { Card, Heading, PinBadge, Txt, useInks } from './print';
import { Sleeve } from './Sleeve';
import { DashedRule } from './SongCard';

const first = (name: string) => name.split(' ')[0];
type Chart = Data['chart'];
/** One friend behind every artist: their first name, so the list can say whose it is. */
const onlyOf = (chart: Chart) => (chart.every((c) => c.friends === 1 && c.people[0].id === chart[0].people[0].id) ? first(chart[0].people[0].name) : null);

export function HandMeDowns({ scope }: { scope: string }) {
  const { data } = useLive((a) => a.getHandMeDowns(), ['inbox', 'session']);
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  const inks = useInks();
  if (!data?.chart.length) return null;
  const { pick, chart } = data;
  const fresh = data.fresh ?? [];
  const open = (artist: string) => router.push({ pathname: '/artist/[name]', params: { name: artist, scope } });
  const only = onlyOf(chart);
  const pages = [
    { label: only ? `What ${only}’s been playing` : 'What your friends are playing', list: chart },
    ...(fresh.length ? [{ label: 'New to you', list: fresh }] : []),
  ];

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
      <Card rotate={-0.4} innerStyle={{ paddingTop: 14, paddingBottom: pages.length > 1 ? 12 : 4 }}>
        {/* pages wait for the card's width: unsized, a long name lays out on one line and pushes the badges onto the next page */}
        <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {width ? (
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              scrollEnabled={pages.length > 1}
              scrollEventThrottle={50}
              onScroll={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
            >
              {pages.map((pg) => (
                <View key={pg.label} style={{ width, paddingHorizontal: 12, overflow: 'hidden' }}>
                  <Txt variant="label" tone="soft" style={{ marginBottom: 4 }}>
                    {pg.label}
                  </Txt>
                  <Rows list={pg.list} open={open} />
                </View>
              ))}
            </ScrollView>
          ) : null}
        </View>
        {pages.length > 1 ? (
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 6 }} accessible accessibilityLabel={`Page ${page + 1} of ${pages.length}. Swipe for ${page ? 'what your friends are playing' : 'artists new to you'}`}>
            {pages.map((pg, i) => (
              <View key={pg.label} style={{ width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: inks.ink, backgroundColor: i === page ? inks.ink : 'transparent' }} />
            ))}
          </View>
        ) : null}
      </Card>
    </View>
  );
}

/** Five artists, top first, with who plays them. */
function Rows({ list, open }: { list: Chart; open: (artist: string) => void }) {
  const only = onlyOf(list);
  return list.map((c, i) => (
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
          style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt variant="titleSm" numberOfLines={2}>
              {c.track.artist}
            </Txt>
            {only ? null : (
              <Txt variant="meta" tone="soft" numberOfLines={1}>
                {c.friends === 1 ? first(c.people[0].name) : `${c.friends} friends`}
              </Txt>
            )}
          </View>
          {only ? null : <View style={{ flexShrink: 0 }}><BadgeStack people={c.people} /></View>}
        </Pressable>
      </View>
    </View>
  ));
}
