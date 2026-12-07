/**
 * Placeholders while something loads, in paper rather than grey bars: blank index cards, dashed boxes where covers go,
 * pencil lines where words go, shaped like what's coming. They only appear once a load has taken a moment, so a quick
 * one never flashes, and they breathe gently unless the phone asks for less motion.
 */
import React, { useEffect, useState } from 'react';
import { View, type DimensionValue } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { BackLink } from './Field';
import { Card } from './print';

const LATE_MS = 300;

/** Nothing for the first moment, then the placeholder, fading softly. */
function Late({ children }: { children: React.ReactNode }) {
  const [late, setLate] = useState(false);
  const still = useReducedMotion();
  const fade = useSharedValue(1);
  useEffect(() => {
    const t = setTimeout(() => setLate(true), LATE_MS);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (late && !still) fade.value = withRepeat(withTiming(0.5, { duration: 900 }), -1, true);
  }, [late, still, fade]);
  const style = useAnimatedStyle(() => ({ opacity: fade.value }));
  if (!late) return null;
  return (
    <Animated.View style={style} accessible accessibilityLabel="Loading" accessibilityRole="progressbar">
      {children}
    </Animated.View>
  );
}

/** A pencil line where text will be. */
function Line({ w = '70%', h = 10, style }: { w?: DimensionValue; h?: number; style?: object }) {
  return <View style={[{ width: w, height: h, borderRadius: 2, backgroundColor: colors.inkFaint, opacity: 0.75 }, style]} />;
}

/** A dashed box where a cover will be; round for a person's badge. */
function Box({ size, round }: { size: number; round?: boolean }) {
  return (
    <View
      style={{ width: size, height: size, borderRadius: round ? size / 2 : 3, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.inkFaint }}
    />
  );
}

/** One row: a cover (or a badge) and two lines. */
function Row({ round, i }: { round?: boolean; i: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
      <Box size={round ? 40 : 46} round={round} />
      <View style={{ flex: 1, gap: 7 }}>
        <Line w={['68%', '52%', '74%', '60%'][i % 4]} h={12} />
        <Line w={['40%', '34%', '46%', '30%'][i % 4]} h={9} />
      </View>
    </View>
  );
}

/** A card of rows, for lists inside a screen that's already drawn: a chart, the blocked list. */
export function SkeletonRows({ n = 5, round = false, style }: { n?: number; round?: boolean; style?: object }) {
  return (
    <Late>
      <Card style={[{ marginTop: 18 }, style]} innerStyle={{ paddingHorizontal: 12, paddingVertical: 4 }}>
        {Array.from({ length: n }, (_, i) => (
          <Row key={i} i={i} round={round} />
        ))}
      </Card>
    </Late>
  );
}

/** A face-off: two covers and a VS, for the bracket. */
export function SkeletonFaceOff() {
  return (
    <Late>
      <Line w="55%" h={22} style={{ marginTop: 22 }} />
      <Line w="30%" h={10} style={{ marginTop: 8 }} />
      <Card style={{ marginTop: 18 }} innerStyle={{ padding: 16, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' }}>
        {[0, 1].map((i) => (
          <View key={i} style={{ alignItems: 'center', gap: 8 }}>
            <Box size={110} />
            <Line w={90} h={12} />
            <Line w={60} h={9} />
          </View>
        ))}
      </Card>
    </Late>
  );
}

function Chat() {
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18 }}>
        <Box size={44} round />
        <View style={{ flex: 1, gap: 7 }}>
          <Line w="45%" h={16} />
          <Line w="28%" h={9} />
        </View>
      </View>
      {/* bubbles, theirs on the left and yours on the right */}
      {[false, true, false, true, true].map((mine, i) => (
        <View key={i} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', width: ['62%', '48%', '70%', '40%', '56%'][i], marginTop: 16 }}>
          <Card shadow={3} innerStyle={{ padding: 12, gap: 7 }}>
            <Line w="90%" />
            {i % 2 === 0 ? <Line w="55%" /> : null}
          </Card>
        </View>
      ))}
    </>
  );
}

function Room() {
  return (
    <>
      <View style={{ alignItems: 'center', marginTop: 22, gap: 10 }}>
        <Box size={64} round />
        <Line w="50%" h={22} />
        <Line w="35%" h={10} />
      </View>
      {[0, 1].map((s) => (
        <Card key={s} style={{ marginTop: 22 }} innerStyle={{ padding: 14 }}>
          <Line w="40%" h={14} />
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            {[0, 1, 2].map((c) => (
              <View key={c} style={{ flex: 1, gap: 6 }}>
                <View style={{ aspectRatio: 1, borderRadius: 3, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.inkFaint }} />
                <Line w="80%" h={9} />
              </View>
            ))}
          </View>
        </Card>
      ))}
    </>
  );
}

function Thread() {
  return (
    <>
      <Card style={{ marginTop: 18 }} innerStyle={{ padding: 16, gap: 9 }}>
        <Line w="30%" h={9} />
        <Line w="85%" h={18} />
        <Line w="60%" h={18} />
        <Line w="95%" style={{ marginTop: 6 }} />
        <Line w="75%" />
      </Card>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
          <Box size={30} round />
          <View style={{ flex: 1, gap: 7, paddingTop: 4 }}>
            <Line w="35%" h={12} />
            <Line w={['90%', '70%', '82%'][i]} />
            {i !== 1 ? <Line w="45%" /> : null}
          </View>
        </View>
      ))}
    </>
  );
}

function Inbox() {
  return (
    <>
      <Line w="40%" h={26} style={{ marginTop: 18 }} />
      <Line w="30%" h={14} style={{ marginTop: 28 }} />
      <Card style={{ marginTop: 12 }} innerStyle={{ paddingHorizontal: 12, paddingVertical: 4 }}>
        {[0, 1, 2, 3].map((i) => (
          <Row key={i} i={i} round />
        ))}
      </Card>
    </>
  );
}

const SHAPES = { chat: Chat, room: Room, thread: Thread, inbox: Inbox };

/**
 * A whole screen still loading, in the shape of what's coming. Screens you open from somewhere keep their back link,
 * so nobody is stuck waiting; a tab has none.
 */
export function SkeletonScreen({ kind, back = true }: { kind: keyof typeof SHAPES; back?: boolean }) {
  const insets = useSafeAreaInsets();
  const Shape = SHAPES[kind];
  return (
    <View style={{ paddingTop: insets.top + 14, paddingHorizontal: 20, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
      {back ? <BackLink /> : null}
      <Late>
        <Shape />
      </Late>
    </View>
  );
}
