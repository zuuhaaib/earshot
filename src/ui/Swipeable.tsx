/**
 * Swipe a message to reply to it: in chats, and in jams.
 */
import React, { useRef } from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import Svg, { Path } from 'react-native-svg';
import { colors } from '@/theme';

/** How far a finger moves before it's a swipe and not a tap, then how far the bubble follows before letting go replies. */
const SWIPE_FROM = 14;
const SWIPE_REPLIES = 48;

/** Swipe a message toward the middle (theirs right, yours left) to reply to it. Drag it back before letting go to change your mind. */
export function Swipeable({ mine, enabled, onReply, stretch, children }: { mine: boolean; enabled: boolean; onReply: () => void; stretch?: boolean; children: React.ReactNode }) {
  const way = mine ? -1 : 1;
  const pulled = useSharedValue(0);
  const armed = useRef(false);
  const pan = usePanGesture({
    runOnJS: true,
    enabled,
    // the other way, or up and down, isn't ours: that's the list scrolling
    activeOffsetX: way * SWIPE_FROM,
    failOffsetX: way * -10,
    failOffsetY: [-10, 10],
    hitSlop: { left: -12 }, // leaves the screen's edge to swiping back
    onActivate: () => {
      armed.current = false;
    },
    onUpdate: (e) => {
      // counted from where it became a swipe, so the bubble doesn't jump
      const far = Math.min(Math.max(0, e.translationX * way), SWIPE_REPLIES + 16);
      pulled.set(far);
      const ready = far >= SWIPE_REPLIES;
      if (ready && !armed.current) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      armed.current = ready;
    },
    onFinalize: () => {
      pulled.set(withTiming(0, { duration: 180, easing: Easing.out(Easing.cubic) }));
      if (armed.current) onReply();
      armed.current = false;
    },
  });
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: pulled.get() * way }] }));
  const arrow = useAnimatedStyle(() => {
    const near = Math.min(1, pulled.get() / SWIPE_REPLIES);
    return { opacity: near, transform: [{ scale: 0.6 + near * 0.4 }] };
  });
  return (
    <GestureDetector gesture={pan}>
      <View style={{ marginBottom: stretch ? 0 : 4 }}>
        <Animated.View
          aria-hidden
          pointerEvents="none"
          style={[{ position: 'absolute', top: 0, bottom: 0, justifyContent: 'center' }, mine ? { right: 8 } : { left: 8 }, arrow]}
        >
          <Svg width={24} height={20} viewBox="0 0 24 20">
            <Path d="M9 2 L2 8.5 L9 15 M2.5 8.5 H14 C19 8.5 22 12 22 18" stroke={colors.tomato} strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </Animated.View>
        <Animated.View style={[{ alignItems: stretch ? 'stretch' : mine ? 'flex-end' : 'flex-start' }, slide]}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
}
