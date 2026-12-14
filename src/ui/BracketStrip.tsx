/**
 * The bracket, on Nearby, so nobody has to go looking for it: today's matchup as a fight poster to vote on right
 * there, or, between brackets, a call for nominations. Once you've voted it folds down to a ticket stub showing how
 * your pick is doing; once you've nominated, the call goes away. Hidden when there's nothing to do.
 */
import React, { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useApi, useLive } from '@/data';
import { roundName, shown, timeLeft } from '@/data/brackets';
import type { Bracket, BracketEntry, BracketKind, Matchup, NextBracket } from '@/data/types';
import { colors } from '@/theme';
import { Card, PinBadge, PosterButton, Stamp, Tape, Txt } from './print';
import { Sleeve } from './Sleeve';
import { useSlip } from './Slip';

const open = () => router.push('/bracket' as Href);

/** The stamped VS between the two, breathing a little so the card reads as live. */
function Versus() {
  const still = useReducedMotion();
  const beat = useSharedValue(1);
  useEffect(() => {
    if (!still) beat.value = withRepeat(withSequence(withTiming(1.1, { duration: 650 }), withTiming(1, { duration: 650 })), -1, false);
  }, [beat, still]);
  const pulse = useAnimatedStyle(() => ({ transform: [{ rotate: '-10deg' }, { scale: beat.value }] }));
  return (
    <Animated.View
      accessible
      accessibilityLabel="versus"
      style={[
        { width: 50, height: 50, borderRadius: 25, backgroundColor: colors.tomato, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
        pulse,
      ]}
    >
      <Txt variant="posterSm" color={colors.card} style={{ fontSize: 18, lineHeight: 22 }}>
        VS
      </Txt>
    </Animated.View>
  );
}

/** One side: the sleeve pasted on crooked with its seed pinned to it, the name, and the button. */
function Side({ kind, entry, lean, onVote }: { kind: BracketKind; entry: BracketEntry; lean: number; onVote: () => void }) {
  const t = shown(kind, entry.track);
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <View style={{ transform: [{ rotate: `${lean}deg` }] }}>
        <View style={{ padding: 4, backgroundColor: colors.card, borderWidth: 2, borderColor: colors.ink, borderRadius: 3 }}>
          <Sleeve track={entry.track} size={92} record={false} />
        </View>
        <View style={{ position: 'absolute', top: -10, [lean < 0 ? 'left' : 'right']: -10 }}>
          <PinBadge label={`#${entry.seed}`} color={colors.card} size={30} rotate={lean * 2} />
        </View>
      </View>
      <Txt variant="titleSm" center numberOfLines={2} style={{ marginTop: 10 }}>
        {t.title}
      </Txt>
      {kind === 'artist' ? null : (
        <Txt variant="meta" tone="soft" center numberOfLines={1}>
          {entry.track.artist}
        </Txt>
      )}
      {/* pushed to the bottom, so both buttons line up however the titles wrap */}
      <View style={{ marginTop: 'auto', paddingTop: 10 }}>
        <PosterButton label="this one" small onPress={onVote} />
      </View>
    </View>
  );
}

function FightCard({ b, m, onVoted }: { b: Bracket; m: Matchup; onVoted?: () => void }) {
  const api = useApi();
  const slip = useSlip();
  const vote = async (e: BracketEntry) => {
    Haptics.selectionAsync();
    try {
      if ((await api.voteBracket(m.id, e.id)) === 'closed') slip('That one just closed.');
      else onVoted?.();
    } catch {
      slip('That vote didn’t go through. Try again.');
    }
  };
  return (
    <View style={{ marginTop: 26 }}>
      <Card rotate={-0.8} fill={colors.highlighter} innerStyle={{ paddingHorizontal: 12, paddingTop: 16, paddingBottom: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Stamp filled color={colors.tomato} rotate={-4}>
            vote today
          </Stamp>
          <Stamp rotate={3}>{`${timeLeft(m.closesAt)} left`}</Stamp>
        </View>
        <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${b.title}, ${roundName(m.round, b.rounds)}: open the bracket`}>
          <Txt variant="poster" center style={{ marginTop: 10, fontSize: 26, lineHeight: 30 }}>
            {roundName(m.round, b.rounds).replace(/^the /, '').toUpperCase()}
          </Txt>
          <Txt variant="meta" center numberOfLines={1} style={{ textDecorationLine: 'underline' }}>
            {`${b.title} →`}
          </Txt>
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'stretch', marginTop: 18 }}>
          <Side kind={b.kind} entry={m.a} lean={-4} onVote={() => vote(m.a)} />
          <View style={{ width: 14 }} />
          <Side kind={b.kind} entry={m.b} lean={4} onVote={() => vote(m.b)} />
          {/* over the gap between the sleeves */}
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 22, alignItems: 'center' }}>
            <Versus />
          </View>
        </View>
        <Txt variant="hand" center tone="soft" style={{ marginTop: 10 }}>
          no takesies backsies.
        </Txt>
      </Card>
      <Tape rotate={-6} width={56} style={{ top: -8, left: '10%' }} />
      <Tape rotate={5} width={56} style={{ top: -8, right: '10%' }} />
    </View>
  );
}

/** After you've voted: a torn-off stub with the two of them, yours ringed, and the split so far. */
function Stub({ b, m }: { b: Bracket; m: Matchup }) {
  const mine = m.picked === m.a.id;
  const pct = m.aPct === null ? null : mine ? m.aPct : 100 - m.aPct;
  const ring = (e: BracketEntry) => (
    <View style={{ padding: 2, borderRadius: 3, backgroundColor: e.id === m.picked ? colors.highlighter : 'transparent' }}>
      <Sleeve track={e.track} size={38} record={false} playable={false} />
    </View>
  );
  const picked = shown(b.kind, (mine ? m.a : m.b).track).title;
  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`You picked ${picked}. Open the bracket`} style={{ marginTop: 18 }}>
      <Card rotate={0.6} innerStyle={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 10, borderStyle: 'dashed' }}>
        {ring(m.a)}
        <Txt variant="posterSm" color={colors.tomato} style={{ fontSize: 13, lineHeight: 16 }}>
          VS
        </Txt>
        {ring(m.b)}
        <View style={{ flex: 1, marginLeft: 2 }}>
          <Txt variant="label" tone="soft">
            your pick
          </Txt>
          <Txt variant="titleSm" numberOfLines={1}>
            {picked}
          </Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
            {pct === null ? null : (
              <View style={{ flex: 1, height: 8, borderWidth: 1.5, borderColor: colors.ink, borderRadius: 2, overflow: 'hidden', backgroundColor: colors.card }}>
                <View style={{ width: `${pct}%`, height: '100%', backgroundColor: colors.highlighter }} />
              </View>
            )}
            <Txt variant="meta" tone="soft" numberOfLines={1}>
              {`${pct === null ? '' : `${pct}% · `}${timeLeft(m.closesAt)} left`}
            </Txt>
          </View>
        </View>
      </Card>
    </Pressable>
  );
}

/**
 * Between brackets: a call for entries, with three empty sleeves waiting for yours. Once you've nominated (the City
 * tab keeps showing it), the sleeves are the three most backed so far.
 */
function CallForEntries({ n, nominated }: { n: NextBracket; nominated: boolean }) {
  const top = nominated ? n.noms.slice(0, 3) : [];
  return (
    <View style={{ marginTop: 26 }}>
      <Card rotate={0.8} fill={colors.pink} innerStyle={{ padding: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Stamp filled color={colors.tomato} rotate={-3}>
            nominations open
          </Stamp>
          <Stamp rotate={3}>{`closes in ${timeLeft(n.startsAt)}`}</Stamp>
        </View>
        <Txt variant="poster" center numberOfLines={2} style={{ marginTop: 12, fontSize: 24, lineHeight: 28 }}>
          {n.title.toUpperCase()}
        </Txt>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 12, marginTop: 14 }}>
          {[-5, 2, 6].map((lean, i) =>
            top[i] ? (
              <View key={lean} style={{ padding: 3, backgroundColor: colors.card, borderWidth: 2, borderColor: colors.ink, borderRadius: 3, transform: [{ rotate: `${lean}deg` }] }}>
                <Sleeve track={top[i].track} size={50} record={false} />
              </View>
            ) : (
            <View
              key={lean}
              style={{
                width: 58,
                height: 58,
                borderWidth: 2,
                borderStyle: 'dashed',
                borderColor: colors.ink,
                borderRadius: 3,
                backgroundColor: colors.card,
                alignItems: 'center',
                justifyContent: 'center',
                transform: [{ rotate: `${lean}deg` }],
              }}
            >
              <Txt variant="poster" tone="soft" style={{ fontSize: 24, lineHeight: 28 }}>
                +
              </Txt>
            </View>
            ),
          )}
        </View>
        <Txt variant="hand" center style={{ marginTop: 8 }}>
          {top.length ? 'the most backed so far.' : `three ${n.kind}s. most backed get in.`}
        </Txt>
        <PosterButton label={nominated ? 'see the nominations' : 'nominate yours'} small onPress={open} style={{ alignSelf: 'center', marginTop: 10 }} />
      </Card>
      <Tape rotate={-4} width={60} style={{ top: -8, left: '40%' }} />
    </View>
  );
}

/** The bracket's over: a small champion poster. */
function Winner({ b }: { b: Bracket }) {
  const champ = b.champion!;
  const t = shown(b.kind, champ.track);
  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${t.title} won ${b.title}. Open the bracket`} style={{ marginTop: 26 }}>
      <Card rotate={-0.8} fill={colors.tomato} innerStyle={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ padding: 3, backgroundColor: colors.card, borderWidth: 2, borderColor: colors.ink, borderRadius: 3, transform: [{ rotate: '-4deg' }] }}>
          <Sleeve track={champ.track} size={72} record={false} playable={false} />
        </View>
        <View style={{ flex: 1 }}>
          <Stamp filled color={colors.ink} rotate={-3}>
            we have a winner
          </Stamp>
          <Txt variant="posterSm" color={colors.card} numberOfLines={2} style={{ marginTop: 8 }}>
            {t.title.toUpperCase()}
          </Txt>
          <Txt variant="meta" color={colors.card} numberOfLines={1} style={{ textDecorationLine: 'underline' }}>
            {`won ${b.title} →`}
          </Txt>
        </View>
      </Card>
      <Tape rotate={5} width={56} style={{ top: -8, right: '12%' }} />
    </Pressable>
  );
}

/**
 * `always`: the City tab's way in to the bracket, so it never disappears there; it also shows the champion, and the
 * nominations after you've put yours in. Nearby only shows what you've still got to do.
 */
export function BracketStrip({ always = false, onVoted }: { always?: boolean; onVoted?: () => void }) {
  const { data } = useLive((a) => a.getBrackets(), ['city']);
  const b = data?.current;
  const n = data?.next;
  const live = b && !b.champion ? b.matchups.find((m) => m.play === b.playing && !m.closed) : undefined;

  if (b && live) return live.picked ? <Stub b={b} m={live} /> : <FightCard b={b} m={live} onVoted={onVoted} />;
  // between brackets: the call for nominations, until you've put one in (hosts have no count, so look for theirs)
  const nominated = !!n && (n.nomsLeft === null ? n.noms.some((x) => x.mine) : n.nomsLeft < 3);
  if (n && (always || !nominated)) return <CallForEntries n={n} nominated={nominated} />;
  // nothing left to do: the City tab still shows who won
  if (always && b?.champion) return <Winner b={b} />;
  return null;
}
