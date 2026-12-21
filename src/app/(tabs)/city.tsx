/**
 * City: the notice board for a home area. Songs people who live there have
 * posted, with why, and who the place is paying attention to. Browsable from
 * anywhere; it has nothing to do with where your phone is.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pushProfile } from '@/backend/sync';
import { useApi, useLive, usePulse, useSession, type ArtistCrowd, type ArtistHeat, type CityPost } from '@/data';
import { cities } from '@/data/areas';
import { cityOf, countryOf, EVERYWHERE, isWide, scopeName, scopesFor } from '@/data/places';
import { ArtistSearch } from '@/ui/ArtistSearch';
import { BracketStrip } from '@/ui/BracketStrip';
import { JamStrip } from '@/ui/JamStrip';
import { HomePicker } from '@/ui/HomePicker';
import { colors } from '@/theme';
import { Card, Heading, InkLink, Paper, PosterButton, Stamp, Tape, Txt } from '@/ui/print';
import { PostCard } from '@/ui/PostCard';
import { useSlip } from '@/ui/Slip';
import { DashedRule } from '@/ui/SongCard';
import { usePull } from '@/ui/usePull';

type ChartRow = { artist: string; score: number; counts: string };

/** The chart: who this place can't stop posting and playing, then swipe for who the most people are on. */
function Chart({ scope, trending, crowd, onOpen }: { scope: string; trending: ArtistHeat[]; crowd: ArtistCrowd[]; onOpen: (artist: string) => void }) {
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  if (!trending.length) return null;
  const n = (k: number, one: string, many: string) => (k ? `${k} ${k === 1 ? one : many}` : '');
  const pages: { label: string; rows: ChartRow[] }[] = [
    {
      label: 'most plays',
      rows: trending.map((t) => ({ artist: t.artist, score: t.posts * 3 + t.plays, counts: [n(t.posts, 'post', 'posts'), n(t.plays, 'play', 'plays')].filter(Boolean).join(' · ') })),
    },
    ...(crowd.length ? [{ label: 'most people', rows: crowd.map((c) => ({ artist: c.artist, score: c.people, counts: n(c.people, 'person', 'people') })) }] : []),
  ];
  return (
    <View style={{ marginTop: 26 }}>
      <Heading>{`what ${scopeName(scope).toLowerCase()} won’t shut up about`}</Heading>
      <Card rotate={-0.6} innerStyle={{ paddingVertical: 6, paddingBottom: pages.length > 1 ? 12 : 6 }}>
        {/* pages wait for the card's width, as on the You tab */}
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
                <View key={pg.label} style={{ width, paddingHorizontal: 14 }}>
                  {pages.length > 1 ? (
                    <Txt variant="label" tone="soft" style={{ marginTop: 8 }}>
                      {pg.label}
                    </Txt>
                  ) : null}
                  <ChartRows rows={pg.rows} onOpen={onOpen} />
                </View>
              ))}
            </ScrollView>
          ) : null}
        </View>
        {pages.length > 1 ? (
          <View
            style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 6 }}
            accessible
            accessibilityLabel={`Page ${page + 1} of 2. Swipe for ${page ? 'most plays' : 'most people'}`}
          >
            {pages.map((pg, i) => (
              <View key={pg.label} style={{ width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: i === page ? colors.ink : 'transparent' }} />
            ))}
          </View>
        ) : null}
      </Card>
      <Tape rotate={3} width={66} style={{ top: 34, right: 26 }} />
    </View>
  );
}

function ChartRows({ rows, onOpen }: { rows: ChartRow[]; onOpen: (artist: string) => void }) {
  const top = Math.max(...rows.map((r) => r.score));
  return rows.map((t, i) => (
    <View key={t.artist}>
      {i > 0 ? <DashedRule /> : null}
      <Pressable
        onPress={() => onOpen(t.artist)}
        accessibilityRole="button"
        accessibilityLabel={`${t.artist}, number ${i + 1}. ${t.counts} this week.`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}
      >
        <Txt variant="poster" tone="accent" style={{ width: 30, fontSize: 26, lineHeight: 30 }}>
          {String(i + 1)}
        </Txt>
        <View style={{ flex: 1 }}>
          <Txt variant="titleSm" numberOfLines={1}>
            {t.artist}
          </Txt>
          {/* a highlighter swipe as long as the attention they're getting */}
          <View style={{ height: 8, width: `${Math.max(12, (t.score / top) * 100)}%`, backgroundColor: colors.highlighter, borderWidth: 1.5, borderColor: colors.ink, marginTop: 4 }} />
          <Txt variant="meta" tone="soft" style={{ marginTop: 4 }}>
            {t.counts} this week
          </Txt>
        </View>
        <Txt variant="meta" style={{ fontSize: 16 }}>
          →
        </Txt>
      </Pressable>
    </View>
  ));
}

export default function CityScreen() {
  const insets = useSafeAreaInsets();
  const api = useApi();
  const slip = useSlip();
  const { data: session } = useSession();
  const home = session?.me?.homeCity ?? cities[0];

  // Which notice board you're reading. Null until you (or an empty home board) pick one: home, wherever that is now.
  const [picked, setPicked] = useState<string | null>(null);
  const scope = picked ?? home;
  const [moving, setMoving] = useState(false);

  const feed = useLive((a) => a.getCityFeed(scope), ['city', 'inbox', 'nearby'], [scope]);
  const posts = feed.data?.scope === scope ? feed.data.posts : [];

  // Nothing on your home board: start on the one with everybody on it, until you pick.
  if (picked === null && session?.me && feed.data?.scope === home && !feed.data.posts.length) setPicked(EVERYWHERE);

  // Sent here from Nearby to read the World board, carrying on from a certain post.
  const { world, post } = useLocalSearchParams<{ world?: string; post?: string }>();
  const [sent, setSent] = useState<string>();
  if (world !== sent) {
    setSent(world);
    if (world) setPicked(EVERYWHERE);
  }
  const list = useRef<FlatList<CityPost>>(null);
  const aim = useRef<string | null>(null); // the post to have at the top of the screen, until you scroll or switch boards
  const goToAim = () => {
    const index = aim.current ? posts.findIndex((p) => p.id === aim.current) : -1;
    if (index >= 0) list.current?.scrollToIndex({ index, viewOffset: insets.top + 10, animated: false });
  };
  useEffect(() => {
    if (!world) return;
    aim.current = post || null;
    list.current?.scrollToOffset({ offset: 0, animated: false });
    goToAim(); // already on the board; otherwise it goes as the posts come in (onContentSizeChange)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, post]);

  const refreshControl = usePull(feed.reload);
  usePulse(30_000); // posts that were due while you were reading get picked up

  const openArtist = useCallback(
    (artist: string) => router.push({ pathname: '/artist/[name]', params: { name: artist, scope } }),
    [scope],
  );

  const renderItem = useCallback(
    ({ item }: { item: CityPost }) => <PostCard post={item} showCity={isWide(scope)} onOpenArtist={openArtist} />,
    [openArtist, scope],
  );

  if (!session?.me) return <Paper />;

  const scopes = scopesFor(home);
  const trending = feed.data?.scope === scope ? feed.data.trending : [];
  const crowd = (feed.data?.scope === scope && feed.data.crowd) || [];
  const loading = feed.data?.scope !== scope;

  return (
    <Paper>
      <FlatList
        ref={list}
        onContentSizeChange={goToAim}
        onScrollBeginDrag={() => {
          aim.current = null;
        }}
        // not drawn yet: go as far as it's got, which draws more and tries again
        onScrollToIndexFailed={({ highestMeasuredFrameIndex: index }) => index >= 0 && list.current?.scrollToIndex({ index, animated: false })}
        data={posts}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={4}
        windowSize={7}
        refreshControl={refreshControl}
        contentContainerStyle={{
          paddingTop: insets.top + 10,
          paddingBottom: 28,
          paddingHorizontal: 16,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
        }}
        ListHeaderComponent={
          <View style={{ marginBottom: 22 }}>
            <View style={{ marginTop: -8, marginBottom: 22 }}>
              <BracketStrip always />
              <View style={{ marginTop: 16 }}>
                <JamStrip />
              </View>
            </View>
            <Txt variant="label" tone="soft">
              The notice board for
            </Txt>
            <View>
              <Txt variant="wordmark" color={colors.tomato} style={{ position: 'absolute', left: 3, top: 3 }} accessible={false} numberOfLines={1} adjustsFontSizeToFit>
                {scopeName(scope).toLowerCase()}
              </Txt>
              <Txt variant="wordmark" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>
                {scopeName(scope).toLowerCase()}
              </Txt>
            </View>

            {/* which board to read */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, marginTop: 12 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
              {scopes.map((s) => {
                const on = s === scope;
                return (
                  <Pressable
                    key={s}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      aim.current = null;
                      setPicked(s);
                    }}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={s === home ? `${s}, your home` : isWide(s) ? `All of ${scopeName(s)}` : s}
                    style={{
                      borderWidth: 2,
                      borderColor: colors.ink,
                      backgroundColor: on ? colors.highlighter : colors.card,
                      borderRadius: 3,
                      paddingHorizontal: 12,
                      minHeight: 40,
                      justifyContent: 'center',
                    }}
                  >
                    <Txt variant="titleSm">
                      {isWide(s) ? `All of ${scopeName(s)}` : cityOf(s)}
                      {s === home ? ' (home)' : ''}
                    </Txt>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Txt variant="small" tone="soft" style={{ marginTop: 12 }}>
              {scope === EVERYWHERE || scope === countryOf(home)
                ? `Every city in ${scopeName(scope)} on one board, so the smaller ones are never talking to themselves.`
                : isWide(scope)
                  ? 'Every city around here on one board, so the smaller ones are never talking to themselves.'
                  : scope === home
                    ? 'Your home board. It stays yours wherever you go; Nearby is the one that travels.'
                    : `You’re reading ${cityOf(scope)}’s board as a visitor. Anything you post still goes to ${cityOf(home)}.`}
            </Txt>

            <ArtistSearch scope={scope} />

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14, flexWrap: 'wrap' }}>
              <PosterButton label={`post a song to ${cityOf(home).toLowerCase()}`} onPress={() => router.push('/post')} style={{ flexGrow: 1 }} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 }}>
              <Stamp rotate={-2}>{`Home: ${home}`}</Stamp>
              <InkLink label={moving ? 'never mind' : 'move home'} onPress={() => setMoving((m) => !m)} />
            </View>
            {moving ? (
              <Card rotate={0.5} style={{ marginTop: 14 }} innerStyle={{ padding: 12 }}>
                <Txt variant="small" tone="soft" style={{ marginBottom: 10 }}>
                  Moving changes where your posts go from now on; old posts stay where you left them.
                </Txt>
                <HomePicker
                  home={home}
                  lockCountry
                  onChange={(c) => {
                    if (c === home) return setMoving(false);
                    api.setHomeCity(c).then(
                      () => {
                        pushProfile(api);
                        setPicked(c);
                        setMoving(false);
                        slip(`Home is ${cityOf(c)} now. Welcome to the neighbourhood.`);
                      },
                      (e) =>
                        slip(
                          e instanceof Error && e.message === 'country-too-soon'
                            ? 'You moved country in the last 30 days. You can move to another country again a month after that.'
                            : 'Couldn’t move you. Try again.',
                        ),
                    );
                  }}
                />
              </Card>
            ) : null}

            <Chart key={scope} scope={scope} trending={trending} crowd={crowd} onOpen={openArtist} />

            {posts.length ? <Heading style={{ marginTop: 30, marginBottom: 0 }}>pinned up lately</Heading> : null}
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <Txt variant="hand" tone="soft" center style={{ marginTop: 10, fontSize: 26, lineHeight: 28 }}>
              reading the notice board…
            </Txt>
          ) : (
            <Card rotate={-0.8} innerStyle={{ padding: 18 }}>
              <Txt variant="title">{scopeName(scope)}’s board is bare.</Txt>
              <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
                {scope === home
                  ? 'Nobody here has posted yet. Somebody has to go first, and you’re the one holding a phone.'
                  : `Nobody in ${scopeName(scope)} has posted yet. If you know someone there, tell them the board’s empty and they could own it.`}
              </Txt>
            </Card>
          )
        }
        ListFooterComponent={
          posts.length ? (
            <Txt variant="hand" tone="soft" center style={{ fontSize: 24, lineHeight: 26, paddingHorizontal: 20 }}>
              that’s the bottom of the board. the rest got covered by gig posters.
            </Txt>
          ) : undefined
        }
      />
    </Paper>
  );
}
