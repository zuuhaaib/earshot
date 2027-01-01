/** The way in to everything people do together (tapes, jams, the bracket, hopping rooms): one card on City. */
import React from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useLive } from '@/data';
import { hasNominated, liveMatchup, timeLeft } from '@/data/brackets';
import { colors } from '@/theme';
import { Card, Tape, Txt } from './print';

const line = { stroke: colors.ink, strokeWidth: 2.5, strokeLinejoin: 'round', strokeLinecap: 'round', fill: 'none' } as const;
const ART = {
  tapes: (
    <>
      <Rect x={2} y={6} width={40} height={28} rx={3} {...line} fill={colors.tomato} />
      <Rect x={8} y={12} width={28} height={12} rx={6} {...line} fill={colors.card} />
      <Circle cx={15} cy={18} r={2} {...line} />
      <Circle cx={29} cy={18} r={2} {...line} />
      <Path d="M12 34 L15 28 H29 L32 34" {...line} />
    </>
  ),
  jams: (
    <>
      <Path d="M6 26 V20 A16 16 0 0 1 38 20 V26" {...line} />
      <Rect x={3} y={23} width={9} height={13} rx={3} {...line} fill={colors.teal} />
      <Rect x={32} y={23} width={9} height={13} rx={3} {...line} fill={colors.teal} />
    </>
  ),
  bracket: <Path d="M3 7 H14 V17 H3 M3 23 H14 V33 H3 M14 12 H26 V28 H14 M26 20 H41" {...line} />,
  hop: (
    <>
      <Path d="M3 36 H41" {...line} />
      <Path d="M11 36 V5 H33 V36 Z" {...line} fill={colors.pink} />
      <Circle cx={27} cy={21} r={1.5} {...line} />
    </>
  ),
};

/** The little drawing for each thing. */
export function HangoutArt({ of, width }: { of: keyof typeof ART; width: number }) {
  return (
    <Svg width={width} height={(width * 40) / 44} viewBox="0 0 44 40">
      {ART[of]}
    </Svg>
  );
}

/** What's going on in each, in a few words. Null for nothing, or not known yet. */
export function useHangout() {
  const { data: tapes } = useLive((a) => a.getTapeNews(), ['city']);
  const { data: jams } = useLive((a) => a.getJams(), ['jam', 'city']);
  const { data: brackets } = useLive((a) => a.getBrackets(), ['city']);
  const b = brackets?.current;
  const live = b && liveMatchup(b);
  const next = brackets?.next;
  return {
    tapes: tapes?.week ? `${tapes.week} new this week` : null,
    jams: jams?.length ? `${jams.length} on now` : null,
    /** `todo`: there's a vote or a nomination of yours still to put in. */
    bracket: live
      ? { todo: !live.picked, line: live.picked ? `you voted, ${timeLeft(live.closesAt)} left` : `vote, ${timeLeft(live.closesAt)} left` }
      : next
        ? { todo: !hasNominated(next), line: 'nominations open' }
        : b?.champion
          ? { todo: false, line: 'we have a winner' }
          : null,
  };
}

/** One thing you can do, as a sticker stuck on the card. */
function Sticker({ of, name, fill, lean }: { of: keyof typeof ART; name: string; fill: string; lean: number }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <View style={{ width: 58, height: 54, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.ink, borderRadius: 3, backgroundColor: fill, transform: [{ rotate: `${lean}deg` }] }}>
        <HangoutArt of={of} width={38} />
      </View>
      <Txt variant="label" style={{ marginTop: 7, letterSpacing: 0.4 }}>
        {name}
      </Txt>
    </View>
  );
}

export function HangoutCard() {
  return (
    <Pressable onPress={() => router.push('/hangout')} accessibilityRole="button" accessibilityLabel="The hangout. Tapes, jams, the bracket and room hopping">
      <Card rotate={-0.6} fill={colors.highlighter} innerStyle={{ paddingTop: 14, paddingBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14 }}>
          <View style={{ flex: 1 }}>
            <Txt variant="poster" color={colors.tomato} style={{ position: 'absolute', left: 2, top: 2 }} accessible={false} numberOfLines={1} adjustsFontSizeToFit>
              the hangout
            </Txt>
            <Txt variant="poster" numberOfLines={1} adjustsFontSizeToFit>
              the hangout
            </Txt>
          </View>
          <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink }}>
            <Txt variant="title" color={colors.highlighter}>
              →
            </Txt>
          </View>
        </View>
        <View style={{ flexDirection: 'row', marginTop: 18, paddingHorizontal: 6 }}>
          <Sticker of="tapes" name="tapes" fill={colors.card} lean={-4} />
          <Sticker of="jams" name="jams" fill={colors.pink} lean={3} />
          <Sticker of="bracket" name="bracket" fill={colors.white} lean={-2} />
          <Sticker of="hop" name="hop" fill={colors.teal} lean={4} />
        </View>
      </Card>
      <Tape rotate={5} width={50} style={{ top: -9, right: '24%' }} />
    </Pressable>
  );
}
