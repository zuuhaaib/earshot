/** The pushpin on Nearby: press it in and you're hopping rooms. */
import React, { useCallback } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Ellipse, Path } from 'react-native-svg';
import { colors } from '@/theme';
import { Txt } from './print';

const IN_MS = 120;

export function Pushpin({ size = 40 }: { size?: number }) {
  const line = { stroke: colors.ink, strokeWidth: 2, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size * 1.3} viewBox="0 0 40 52">
      <Path d="M20 34 V51" stroke={colors.ink} strokeWidth={2.4} strokeLinecap="round" />
      <Path d="M7 32 Q8 25 14 24 H26 Q32 25 33 32 Q20 38 7 32 Z" fill={colors.tomato} {...line} />
      <Path d="M13 9 L14.5 26 Q20 28.5 25.5 26 L27 9 Z" fill={colors.tomato} {...line} />
      <Ellipse cx={20} cy={8} rx={11.5} ry={5.6} fill={colors.tomato} {...line} />
      <Path d="M13 7 Q16 4.6 21 4.8" stroke={colors.white} strokeWidth={2} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

/** `onIn` runs once the pin is in. It pops back out when you return. */
export function HopPin({ size = 40, onIn }: { size?: number; onIn: () => void }) {
  const pushed = useSharedValue(0);
  useFocusEffect(useCallback(() => pushed.set(withSpring(0, { damping: 12, stiffness: 260, mass: 1 })), [pushed]));

  const press = () => {
    pushed.set(withTiming(1, { duration: IN_MS, easing: Easing.in(Easing.quad) }));
    setTimeout(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      onIn();
    }, IN_MS);
  };

  // the needle goes below the box's edge, where it's cut off: that's it going into the page
  const pin = useAnimatedStyle(() => ({ transform: [{ translateY: pushed.get() * size * 0.36 }, { rotate: `${16 * (1 - pushed.get())}deg` }] }));
  const shadow = useAnimatedStyle(() => ({ opacity: 0.22 + pushed.get() * 0.2, transform: [{ translateX: -size * 0.16 * (1 - pushed.get()) }, { scaleX: 1 - pushed.get() * 0.35 }] }));

  return (
    <Pressable onPress={press} accessibilityRole="button" accessibilityLabel="hop rooms" accessibilityHint="Flip through decorated rooms" hitSlop={8} style={{ alignItems: 'center' }}>
      <View style={{ width: size * 1.6, height: size * 1.4, alignItems: 'center', justifyContent: 'flex-end' }}>
        <Animated.View style={[{ position: 'absolute', bottom: -size * 0.06, width: size * 0.8, height: size * 0.16, borderRadius: size, backgroundColor: colors.ink }, shadow]} />
        <View style={{ width: size * 1.6, height: size * 1.4, overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' }}>
          <Animated.View style={[{ transformOrigin: 'bottom' }, pin]}>
            <Pushpin size={size} />
          </Animated.View>
        </View>
      </View>
      <View style={{ backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.ink, borderRadius: 3, paddingHorizontal: 8, paddingVertical: 2, marginTop: 4, transform: [{ rotate: '-3deg' }] }}>
        <Txt variant="meta">hop rooms</Txt>
      </View>
    </Pressable>
  );
}
