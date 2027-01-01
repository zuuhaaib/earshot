import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, FlatList, Pressable, View } from 'react-native';
import { router, useFocusEffect, type Href } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi, useLive, useSession, type Friend, type Session, type Sighting } from '@/data';
import { areaById, REGION } from '@/data/areas';
import { warmHops } from '@/data/hops';
import { relocateQuietly } from '@/data/locate';
import { markSeen, seen } from '@/data/once';
import { findRegion, widerOf } from '@/data/places';
import { colors, fonts, tilt, type } from '@/theme';
import { Card, InkLink, Paper, PinBadge, PosterButton, Stamp, Txt } from '@/ui/print';
import { BracketStrip } from '@/ui/BracketStrip';
import { JamStrip } from '@/ui/JamStrip';
import { HopNote } from '@/ui/HopCards';
import { HopPin } from '@/ui/HopPin';
import { FindFriends } from '@/ui/FindFriends';
import { PushCard } from '@/ui/PushCard';
import { Sleeve } from '@/ui/Sleeve';
import { useSpotify } from '@/spotify/sync';
import { useSlip } from '@/ui/Slip';
import { SongCard } from '@/ui/SongCard';
import { TapeNote } from '@/ui/TapeNote';
import { TwinNote } from '@/ui/TwinCards';
import { usePull } from '@/ui/usePull';
import { WorldPosts } from '@/ui/WorldPosts';

/** How often the feed asks for fresh data while you're looking at it. */
const PULSE_MS = 15_000;
const LIVE_PULSE_MS = 30_000; // nobody announces that a song has ended
/** How long the page takes to fall off when the pin goes in. */
const FALL_MS = 380;
/** Fewer people nearby than this, and the World board's latest goes underneath. */
const QUIET = 3;

/** The wordmark, printed twice, slightly out of register. */
function Wordmark() {
  return (
    <View>
      <Txt variant="wordmark" color={colors.tomato} style={{ position: 'absolute', left: 3, top: 3 }} accessible={false}>
        earshot
      </Txt>
      <Txt variant="wordmark" accessibilityRole="header">
        earshot
      </Txt>
    </View>
  );
}

const openPerson = (s: Sighting) => router.push({ pathname: '/room/[id]', params: { id: s.person.id } });
const sendTo = ({ link, person, track }: Sighting) => {
  if (link.kind === 'chat') router.push({ pathname: '/chat/[id]', params: { id: link.id } });
  else if (link.kind === 'none') router.push({ pathname: '/send/[id]', params: { id: person.id, artist: track.artist } });
  else router.navigate('/inbox');
};

type Side = 'nearby' | 'friends';
const SIDE_KEY = 'earshot.nearby-side';
// localStorage is provided on phones by expo-sqlite (installed by the backend account code) and natively on web
const lastSide = (): Side => {
  try {
    return globalThis.localStorage?.getItem(SIDE_KEY) === 'friends' ? 'friends' : 'nearby';
  } catch {
    return 'nearby';
  }
};

/** Two sides of the same page: who's around you, and your friends wherever they are. The dot: a friend has something on. */
function Sides({ side, dot, onPick }: { side: Side; dot: boolean; onPick: (s: Side) => void }) {
  const x = useSharedValue(side === 'friends' ? 1 : 0);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    x.value = withSpring(side === 'friends' ? 1 : 0, { mass: 1, damping: 38, stiffness: 300 }); // no bounce: it stops at the edge (the default mass is 4)
  }, [side, x]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: (x.value * width) / 2 }] }));
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width - 4)}
      style={{ flexDirection: 'row', borderWidth: 2, borderColor: colors.ink, borderRadius: 4, backgroundColor: colors.card, marginTop: 12 }}
    >
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '50%', backgroundColor: colors.highlighter }, slide]} />
      {(['nearby', 'friends'] as const).map((s) => (
        <Pressable
          key={s}
          onPress={() => onPick(s)}
          accessibilityRole="tab"
          accessibilityState={{ selected: s === side }}
          accessibilityLabel={s === 'friends' && dot ? 'friends, someone has something on' : s}
          style={{ flex: 1, height: 44, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center' }}
        >
          <Txt style={{ fontFamily: fonts.poster, fontSize: 15, lineHeight: 20 }} color={s === side ? colors.ink : colors.inkSoft}>
            {s}
          </Txt>
          {s === 'friends' && dot ? (
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.tomato, borderWidth: 1.5, borderColor: colors.ink }} />
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

/** Friends who haven't played anything lately while sharing, or keep it hidden. */
function QuietFriends({ friends }: { friends: Friend[] }) {
  if (!friends.length) return null;
  return (
    <View style={{ marginBottom: 24 }}>
      <Txt variant="label" tone="soft" style={{ marginBottom: 10 }}>
        Nothing on lately
      </Txt>
      <View style={{ gap: 12 }}>
        {friends.map(({ person: p }) => (
          <Pressable
            key={p.id}
            onPress={() => router.push({ pathname: '/room/[id]', params: { id: p.id } })}
            accessibilityRole="button"
            accessibilityLabel={`Open ${p.name}'s room`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
          >
            <PinBadge label={p.badge} color={p.badgeColor} size={38} rotate={tilt(p.id, 9)} />
            <Txt variant="titleSm" numberOfLines={1} style={{ flex: 1 }}>
              {p.name}
            </Txt>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** The sharing switch, as a studio ON AIR sign you can flick. */
function OnAir({ on, onFlick }: { on: boolean; onFlick: () => void }) {
  const x = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    x.value = withSpring(on ? 1 : 0, { damping: 13, stiffness: 260 });
  }, [on, x]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * 26 }] }));
  return (
    <Card rotate={-0.6} fill={on ? colors.card : colors.paper} innerStyle={{ padding: 12 }}>
      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          onFlick();
        }}
        accessibilityRole="switch"
        accessibilityState={{ checked: on }}
        accessibilityLabel="Share what I'm playing with people nearby and your friends"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
      >
        <View
          style={{
            borderWidth: 2,
            borderColor: colors.ink,
            backgroundColor: on ? colors.tomato : 'transparent',
            paddingHorizontal: 8,
            paddingVertical: 6,
            transform: [{ rotate: '-3deg' }],
          }}
        >
          <Txt style={{ fontFamily: fonts.poster, fontSize: 13, lineHeight: 16 }} color={on ? colors.white : colors.inkSoft}>
            {on ? 'ON AIR' : 'OFF AIR'}
          </Txt>
        </View>
        <View style={{ flex: 1 }}>
          <Txt variant="titleSm">{on ? 'You’re sharing.' : 'You’re listening in private.'}</Txt>
          <Txt variant="small" tone="soft">
            {on
              ? 'People nearby and your friends can see what you’re playing. Never where you are.'
              : 'Nobody nearby can see a thing. Very enigmatic. Suits you.'}
          </Txt>
        </View>
        <View
          style={{
            width: 58,
            height: 32,
            borderWidth: 2,
            borderColor: colors.ink,
            borderRadius: 4,
            backgroundColor: on ? colors.highlighter : colors.inkFaint,
            padding: 2,
          }}
        >
          <Animated.View style={[{ width: 24, height: 24, borderRadius: 2, backgroundColor: colors.ink }, knob]} />
        </View>
      </Pressable>
    </Card>
  );
}

/** What you've got on. Set by hand for now; a streaming service fills this in later. */
function NowPlayingStrip({ session }: { session: Session }) {
  const now = session.nowPlaying;
  const linked = useSpotify().status === 'on';
  const pick = () => router.push('/set-song');
  if (!now) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 }}>
        <View style={{ width: 46, height: 46, borderWidth: 2, borderColor: colors.ink, borderStyle: 'dashed', borderRadius: 2 }} />
        <View style={{ flex: 1 }}>
          <Txt variant="label" tone="soft">
            You’ve got on
          </Txt>
          <Txt variant="titleSm">{linked ? 'Nothing. Spotify’s quiet.' : 'Nothing. Suspicious.'}</Txt>
        </View>
        <InkLink label="put something on" onPress={pick} />
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16, paddingLeft: 6 }}>
      <Sleeve track={now.track} size={46} record={false} />
      <View style={{ flex: 1 }}>
        <Txt variant="label" tone="soft">
          {now.note ? 'You shared' : linked ? 'You’ve got on, via Spotify' : 'You’ve got on'}
          {session.sharing ? '' : ' (only you can see this)'}
        </Txt>
        <Txt variant="titleSm" numberOfLines={1}>
          {now.track.title}
        </Txt>
        <Txt variant="meta" tone="soft" numberOfLines={1}>
          {now.track.artist}
        </Txt>
      </View>
      <InkLink label="change" onPress={pick} />
    </View>
  );
}

/** Shown until the phone has been placed somewhere. */
function NoPlaceYet() {
  return (
    <Card rotate={0.8} innerStyle={{ padding: 18 }}>
      <Stamp rotate={-3}>First things first</Stamp>
      <Txt variant="title" style={{ marginTop: 12 }}>
        Where’s “nearby”?
      </Txt>
      <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
        To show you who’s listening around you, earshot needs a rough idea of where you are. A neighbourhood, not an
        address. You can use your location or just pick a spot.
      </Txt>
      <View style={{ gap: 10, marginTop: 16 }}>
        <PosterButton label="turn on sharing" onPress={() => router.push({ pathname: '/place', params: { share: '1' } })} />
        <PosterButton label="just look around for now" kind="plain" onPress={() => router.push('/place')} />
      </View>
    </Card>
  );
}

/** Shown when you're placed but nobody near you is on air: somewhere to go instead of a dead end. */
/** `gta`: only the GTA has a map drawn. */
function QuietHere({ gta, onHop }: { gta: boolean; onHop?: () => void }) {
  const busy = useLive((a) => a.getBusyAreas(), ['nearby']);
  const spots = busy.data ?? [];
  return (
    <Card rotate={-0.8} innerStyle={{ padding: 18 }}>
      <Txt variant="title">Quiet around here.</Txt>
      <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
        Either it’s just you, or everyone within earshot has something to hide. Pull down to check again.
      </Txt>
      {spots.length ? (
        <View style={{ marginTop: 14 }}>
          <Txt variant="label" tone="soft" style={{ marginBottom: 6 }}>
            Busier right now
          </Txt>
          {spots.map((s) => (
            <Txt key={s.areaId} variant="body">
              {areaById(s.areaId).name}: {s.onAir} on air
            </Txt>
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 14 }}>
        <InkLink label="pick a different spot" onPress={() => router.push('/place')} />
        {gta ? <InkLink label="see the map" onPress={() => router.push('/map' as Href)} /> : null}
      </View>
      {onHop ? (
        <View style={{ alignItems: 'center', marginTop: 18 }}>
          <HopPin size={64} onIn={onHop} />
        </View>
      ) : null}
    </Card>
  );
}

export default function NearbyScreen() {
  const insets = useSafeAreaInsets();
  const api = useApi();
  const slip = useSlip();
  const { data: session } = useSession();
  const feed = useLive((a) => a.getNearby(), ['nearby', 'session']);
  const { reload } = feed;
  const hasFriends = api.kind === 'server';
  const [picked, setPicked] = useState<Side>(lastSide);
  const side = hasFriends ? picked : 'nearby';
  const { data: friends, error: friendsError, reload: reloadFriends } = useLive((a) => a.getFriends(), ['nearby', 'inbox', 'session']);
  const pickSide = (s: Side) => {
    Haptics.selectionAsync().catch(() => {});
    setPicked(s);
    try {
      globalThis.localStorage?.setItem(SIDE_KEY, s);
    } catch {}
  };

  const areaId = session?.area?.id ?? null;
  const areaSource = session?.areaSource ?? null;
  const homeCity = session?.me?.homeCity ?? 'Toronto';
  const [pulsed, setPulsed] = useState<string | null>(null); // the area we've had a first answer for
  const busy = useRef(false);
  const [voted, setVoted] = useState(false); // in the bracket, just now

  // New here, or never said where they are: ask for a place, then their Last.fm, once. Every way of signing up lands here.
  const placeless = session?.me && !session.me.seeded && !areaId ? session.me.id : null;
  useFocusEffect(
    useCallback(() => {
      if (!placeless) return;
      let left = false;
      const key = `settle-in.${placeless}`;
      (async () => {
        if ((await seen(key)) || left) return;
        if ((await markSeen(key)) && !left) router.push({ pathname: '/place', params: { first: '1' } });
      })();
      return () => {
        left = true;
      };
    }, [placeless]),
  );

  const pulse = useCallback(async () => {
    if ((!areaId && side !== 'friends') || busy.current) return;
    busy.current = true;
    try {
      await api.refreshNearby(LIVE_PULSE_MS);
      setPulsed(areaId);
    } catch {
      // A missed beat is fine; the next one will catch up.
    } finally {
      busy.current = false;
    }
  }, [api, areaId, side]);

  // Keep the feed moving while this tab is on screen and the app is open.
  useFocusEffect(
    useCallback(() => {
      pulse();
      const timer = setInterval(pulse, PULSE_MS);
      const sub = AppState.addEventListener('change', (s) => s === 'active' && pulse());
      return () => {
        clearInterval(timer);
        sub.remove();
      };
    }, [pulse]),
  );

  // If you gave location permission, see whether you've moved: when the app opens, comes back, or you pull.
  const checkMoved = useCallback(async () => {
    if (areaSource !== 'gps') return;
    const area = await relocateQuietly();
    if (area && area.id !== areaId) {
      // too many moves just now: stay where you were rather than fail
      if (await api.setArea(area.id, 'gps').then(() => true, () => false)) slip(`You’ve moved. Now around ${area.name}.`);
    }
  }, [api, areaId, areaSource, slip]);

  useEffect(() => {
    checkMoved();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && checkMoved());
    return () => sub.remove();
  }, [checkMoved]);

  const pulls = useRef<number[]>([]);
  const onPull = useCallback(async () => {
    // easter egg: ten pulls inside a minute
    const now = Date.now();
    pulls.current = [...pulls.current.filter((t) => t > now - 60_000), now];
    if (pulls.current.length >= 10) {
      pulls.current = [];
      slip('Refreshing won’t make anyone cooler. Keep going though.');
    }
    checkMoved(); // finding the phone can take a while, so the list doesn't wait; if you've moved, it reloads for there
    await api.refreshNearby(); // this one sits out while live updates are on, so read the list again either way
    return (await Promise.all([reload(), reloadFriends()]))[side === 'friends' ? 1 : 0];
  }, [api, checkMoved, reload, reloadFriends, side, slip]);
  const refreshControl = usePull(onPull);

  const flick = useCallback(async () => {
    if (!session) return;
    // Going on air needs your real location; a picked spot is only for looking around.
    if (!session.sharing && session.areaSource !== 'gps') {
      router.push({ pathname: '/place', params: { share: '1' } });
      return;
    }
    await api.setSharing(!session.sharing).catch(() => slip('That switch stuck. Try it again.'));
  }, [api, session, slip]);

  const openArtist = useCallback((s: Sighting) => router.push({ pathname: '/artist/[name]', params: { name: s.track.artist, scope: homeCity } }), [homeCity]);
  const renderItem = useCallback(
    ({ item, index }: { item: Sighting; index: number }) => (
      <SongCard
        sighting={item}
        index={index}
        cityLabel={homeCity}
        corner={side === 'friends' ? 'your friend' : undefined}
        onOpenPerson={openPerson}
        onSend={sendTo}
        onOpenArtist={openArtist}
      />
    ),
    [homeCity, openArtist, side],
  );

  // pin in, then the page falls off round its corner, faster as it goes, leaving bare wall for the first room to land on
  const fall = useSharedValue(0);
  useFocusEffect(useCallback(() => fall.set(withTiming(0, { duration: 360, easing: Easing.out(Easing.cubic) })), [fall]));
  const fallen = useAnimatedStyle(() => ({ transform: [{ rotate: `${fall.get() * -96}deg` }] }));
  const hop = () => {
    warmHops(api);
    fall.set(withTiming(1, { duration: FALL_MS, easing: Easing.in(Easing.cubic) }));
    setTimeout(() => router.push('/hop' as Href), FALL_MS);
  };

  if (!session?.me) return <Paper />;

  const playing = (friends ?? []).filter((f) => f.song?.status === 'playing').length;
  const friendCards: Sighting[] = (friends ?? []).flatMap((f) => (f.song ? [{ id: f.person.id, person: f.person, link: f.link, ...f.song }] : []));
  const onFriends = side === 'friends';

  const items = areaId ? (feed.data ?? []) : [];
  const waiting = !!areaId && (pulsed !== areaId || feed.loading) && items.length === 0;
  const listening = items.filter((i) => i.status === 'playing').length;
  const aroundCode = items[0]?.around;
  const canHop = session.hoppable !== undefined; // the server knows how
  const quiet = !onFriends && !!areaId && !waiting && !items.length; // the pin's on the card then, bigger
  const around = aroundCode === `CA|${REGION}` ? `the ${REGION}` : aroundCode ? (findRegion(aroundCode.split('|')[1], aroundCode.split('|')[0])?.name ?? aroundCode.split('|')[1]) : null;

  return (
    <Paper>
      <Animated.View style={[{ flex: 1, transformOrigin: 'bottom right' }, fallen]}>
      <FlatList
        data={onFriends ? friendCards : items}
        keyExtractor={(i) => side + i.id}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        initialNumToRender={4}
        windowSize={7}
        refreshControl={areaId || onFriends ? refreshControl : undefined}
        contentContainerStyle={{
          paddingTop: insets.top + 10,
          paddingHorizontal: 16,
          paddingBottom: canHop && !quiet ? 120 : 28, // the last card clears the pin
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
        }}
        ListHeaderComponent={
          <View style={{ marginBottom: 24 }}>
            <Wordmark />
            {hasFriends ? <Sides side={side} dot={playing > 0} onPick={pickSide} /> : null}
            {onFriends ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, marginBottom: 16 }}>
                <Txt variant="meta" tone="soft" style={{ flexShrink: 1 }}>
                  {friends?.length ? `${friends.length === 1 ? '1 friend' : `${friends.length} friends`}. ${playing} mid-song.` : 'Your friends, wherever they are.'}
                </Txt>
                {/* cast: the typed route list only learns about new screens when the dev server next runs */}
                {friends?.length ? <InkLink label="add a friend" onPress={() => router.push('/add-friend' as Href)} /> : null}
              </View>
            ) : session.area ? (
              <View style={{ marginTop: hasFriends ? 10 : 2, marginBottom: 16 }}>
                <Txt variant="meta" tone="soft">
                  {around
                    ? `Nobody in ${session.area.name} right now, so here’s the rest of ${around}. ${listening} mid-song.`
                    : `${items.length === 1 ? '1 person' : `${items.length} people`} within earshot. ${listening} mid-song.`}
                </Txt>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 }}>
                  <Txt variant="meta" tone="soft" style={{ flexShrink: 1 }} numberOfLines={1}>
                    {session.areaSource === 'picked' ? `Visiting: ${session.area.name}` : `Roughly: ${session.area.name}`}
                  </Txt>
                  <InkLink label="move" onPress={() => router.push('/place')} />
                  {/* cast: the typed route list only learns about new screens when the dev server next runs */}
                  <InkLink label="this week’s chart" onPress={() => router.push('/chart' as Href)} />
                </View>
              </View>
            ) : (
              <View style={{ height: 14 }} />
            )}
            <OnAir on={session.sharing} onFlick={flick} />
            <NowPlayingStrip session={session} />
            {!onFriends && areaId && session.hoppable ? <HopNote meId={session.me.id} /> : null}
            {!onFriends && api.kind === 'server' ? <TapeNote meId={session.me.id} hopFirst={!!areaId && !!session.hoppable} /> : null}
            {!onFriends && session.twinnable ? <TwinNote meId={session.me.id} /> : null}
            {onFriends ? null : <JamStrip />}
            {onFriends ? null : <BracketStrip onVoted={() => setVoted(true)} />}
            {!onFriends && (session.nowPlaying || voted) ? <PushCard once /> : null}
          </View>
        }
        ListEmptyComponent={
          onFriends ? undefined : !areaId ? (
            <View>
              <NoPlaceYet />
              <WorldPosts />
            </View>
          ) : waiting ? (
            <Txt style={[type.hand, { fontSize: 26, lineHeight: 28, marginTop: 20 }]} tone="soft" center>
              holding a glass to the wall…
            </Txt>
          ) : (
            <View>
              <QuietHere gta={widerOf(homeCity) === REGION} onHop={canHop ? hop : undefined} />
              <WorldPosts />
            </View>
          )
        }
        ListFooterComponent={
          onFriends ? (
            friends ? (
              <View>
                <QuietFriends friends={friends.filter((f) => !f.song)} />
                {friends.length ? null : <FindFriends none />}
              </View>
            ) : (
              <Txt variant="body" tone="soft" center>
                {friendsError ? 'Your friends didn’t load. Pull down to try again.' : 'one moment…'}
              </Txt>
            )
          ) : items.length ? (
            <View style={{ paddingTop: 6 }}>
              <Txt style={[type.hand, { fontSize: 24, lineHeight: 26, paddingHorizontal: 20 }]} tone="soft" center>
                that’s everyone for now. it changes as people come and go.
              </Txt>
              {items.length < QUIET ? <WorldPosts /> : null}
            </View>
          ) : undefined
        }
      />
      </Animated.View>
      {canHop && !quiet ? (
        <View style={{ position: 'absolute', right: 12, bottom: 12 }}>
          <HopPin onIn={hop} />
        </View>
      ) : null}
    </Paper>
  );
}
