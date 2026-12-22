/** Hopping rooms: decorated rooms, one on top of the other like flyers on one pin. Swipe one away for the next. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi } from '@/data';
import { forgetLooked, lookedAt, nextHops } from '@/data/hops';
import { BackLink, goBack } from '@/ui/Field';
import { Pushpin } from '@/ui/HopPin';
import { Card, Paper, PosterButton, Txt } from '@/ui/print';
import { RoomPage } from '@/ui/RoomPage';

const AWAY_MS = 260;
/** The first room waits a moment for its contents before swinging in; after this it comes blank and fills in, rather than leave a bare wall. */
const WAIT_MS = 250;
const LAND_MS = 550;
const FOOT = 64;
const END = 'end';

type Way = 'next' | 'back';

/** One flyer. `going`: it's on its way off. `returning`: it's one you'd swiped away, coming back. `held`: the first one, kept off to the side until it's ready to swing in. */
function Flyer({ top, going, returning, held, canBack, onSwipe, children }: { top: boolean; going: boolean; returning: boolean; held: boolean; canBack: boolean; onSwipe: (way: Way) => void; children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const off = -width * 1.3;
  const x = useSharedValue(returning ? off : held ? -off : 0);
  const swingsIn = useRef(held);
  useEffect(() => {
    if (held) return;
    if (swingsIn.current) {
      swingsIn.current = false;
      x.set(withSpring(0, { mass: 1, damping: 17, stiffness: 140 })); // a little past and back, like paper on a pin
      return;
    }
    x.set(withTiming(going ? off : 0, { duration: AWAY_MS, easing: going ? Easing.in(Easing.quad) : Easing.out(Easing.cubic) }));
  }, [going, held, off, x]);

  const last = useRef({ far: 0, fast: 0 });
  const pan = usePanGesture({
    runOnJS: true,
    enabled: top && !going && !held,
    activeOffsetX: [-24, 24], // a sideways shelf starts moving sooner than this, so it gets its own swipes
    failOffsetY: [-14, 14], // up and down is the room scrolling
    hitSlop: { left: -24 }, // leaves the screen's edge to swiping back
    // it follows your finger to the left; to the right it only gives a little, since that brings the last one back
    onUpdate: (e) => {
      last.current = { far: e.translationX, fast: e.velocityX };
      x.set(e.translationX < 0 ? e.translationX : canBack ? e.translationX * 0.15 : 0);
    },
    onFinalize: () => {
      const { far, fast } = last.current;
      last.current = { far: 0, fast: 0 };
      if (far < -width * 0.25 || (far < -40 && fast < -600)) return onSwipe('next');
      if (canBack && far > width * 0.2) onSwipe('back');
      x.set(withTiming(0, { duration: 180 }));
    },
  });
  // it hangs from the pin, so it swings as it goes
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { rotate: `${interpolate(x.get(), [off, 0, -off], [16, 0, -16], 'clamp')}deg` }] }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        pointerEvents={top ? 'auto' : 'none'}
        accessibilityElementsHidden={!top}
        importantForAccessibility={top ? 'auto' : 'no-hide-descendants'}
        aria-hidden={!top}
        style={[StyleSheet.absoluteFill, { transformOrigin: 'top' }, style]}
      >
        {children}
      </Animated.View>
    </GestureDetector>
  );
}

function Notice({ title, words, action, onPress }: { title: string; words: string; action: string; onPress: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Paper>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <BackLink />
        <Card style={{ marginTop: 32 }} innerStyle={{ padding: 20 }}>
          <Txt variant="title">{title}</Txt>
          <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
            {words}
          </Txt>
          <PosterButton label={action} onPress={onPress} style={{ alignSelf: 'flex-start', marginTop: 16 }} />
        </Card>
      </View>
    </Paper>
  );
}

export default function HopScreen() {
  const api = useApi();
  const insets = useSafeAreaInsets();
  const [rooms, setRooms] = useState<string[]>([]);
  const [at, setAt] = useState(0);
  const [came, setCame] = useState<Way>('next');
  const [going, setGoing] = useState(false);
  const [state, setState] = useState<'more' | 'all' | 'failed'>('more');

  // a few ahead at all times
  const short = state === 'more' && rooms.length - at < 3;
  useEffect(() => {
    if (!short) return;
    let left = false;
    (async () => {
      try {
        const next = await nextHops(api, rooms);
        if (left) return;
        if (next.length) setRooms([...rooms, ...next]);
        else setState('all');
      } catch {
        if (!left) setState('failed');
      }
    })();
    return () => {
      left = true;
    };
  }, [api, rooms, short]);

  const here = rooms[at];
  useEffect(() => {
    if (here) lookedAt(here);
  }, [here]);

  // bare wall, then the first room swings in, then the next one goes underneath it
  const [arrival, setArrival] = useState<'waiting' | 'landing' | 'landed'>('waiting');
  const land = useCallback(() => setArrival((a) => (a === 'waiting' ? 'landing' : a)), []);
  const something = !!here || state !== 'more';
  useEffect(() => {
    if (arrival === 'landed' || (arrival === 'waiting' && !something)) return;
    const t = setTimeout(() => (arrival === 'waiting' ? land() : setArrival('landed')), arrival === 'landing' ? LAND_MS : here ? WAIT_MS : 0);
    return () => clearTimeout(t);
  }, [arrival, here, land, something]);

  useEffect(() => {
    if (!going) return;
    const t = setTimeout(() => {
      setCame('next');
      setAt((n) => n + 1);
      setGoing(false);
    }, AWAY_MS);
    return () => clearTimeout(t);
  }, [going]);

  const move = useCallback(
    (way: Way) => {
      if (going) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (way === 'next') return setGoing(true);
      setCame('back');
      setAt((n) => Math.max(0, n - 1));
    },
    [going],
  );

  const again = () => {
    forgetLooked();
    setRooms([]);
    setAt(0);
    setState('more');
  };

  const page = (key: string, top: boolean) =>
    key !== END ? (
      <RoomPage id={key} under={!top || arrival !== 'landed'} foot={FOOT} onReady={top ? land : undefined} />
    ) : state === 'failed' ? (
      <Notice title="The rooms didn’t load." words="Check your connection and try again." action="try again" onPress={() => setState('more')} />
    ) : state === 'all' ? (
      rooms.length ? (
        <Notice title="That’s every decorated room." words="More turn up as people decorate." action="go round again" onPress={again} />
      ) : (
        <Notice title="No decorated rooms yet." words="Decorate yours and be the first." action="back" onPress={goBack} />
      )
    ) : (
      <Paper />
    );

  // the one you're looking at, and the next one waiting underneath
  const landed = arrival === 'landed';
  const stack = here ? (landed ? [rooms[at + 1] ?? END, here] : [here]) : something ? [END] : [];
  return (
    <Paper>
      <View style={{ flex: 1, overflow: 'hidden' }}>
        {stack.map((key, i) => {
          const top = i === stack.length - 1;
          return (
            <Flyer key={key} top={top} going={top && going} returning={top && came === 'back'} held={arrival === 'waiting'} canBack={at > 0} onSwipe={key === END ? (way) => way === 'back' && move(way) : move}>
              {page(key, top)}
            </Flyer>
          );
        })}
        {here || !something ? (
          <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 2, left: 0, right: 0, alignItems: 'center' }}>
            <Pushpin size={24} />
          </View>
        ) : null}
        {here && landed ? (
          <Animated.View entering={FadeIn.duration(160)} pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 12, flexDirection: 'row', justifyContent: 'center', gap: 10 }}>
            {at > 0 ? <PosterButton label="last one" kind="plain" onPress={() => move('back')} /> : null}
            <PosterButton label="next room" onPress={() => move('next')} />
          </Animated.View>
        ) : null}
      </View>
    </Paper>
  );
}
