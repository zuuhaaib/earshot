/**
 * How a bracket looks: the matchup as a face-off, the whole bracket drawn in ink, and the winner's gig poster.
 */
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { roundName, shown } from '@/data/brackets';
import type { Bracket, BracketEntry, BracketKind, Matchup } from '@/data/types';
import { colors, fonts } from '@/theme';
import { Card, PosterButton, Stamp, Tape, Txt } from './print';
import { Sleeve } from './Sleeve';

// ---- the face-off -----------------------------------------------------------

function Corner({ kind, entry, picked, won, lost, onVote }: { kind: BracketKind; entry: BracketEntry; picked: boolean; won: boolean; lost: boolean; onVote?: () => void }) {
  const t = shown(kind, entry.track);
  return (
    <View style={{ flex: 1, alignItems: 'center', opacity: lost ? 0.55 : 1 }}>
      <View style={{ padding: 3, borderRadius: 4, backgroundColor: picked ? colors.highlighter : 'transparent' }}>
        <Sleeve track={entry.track} size={118} record={false} />
      </View>
      <Txt variant="titleSm" center numberOfLines={2} style={{ marginTop: 8 }}>
        {t.title}
      </Txt>
      <Txt variant="meta" tone="soft" center numberOfLines={1}>
        {kind === 'artist' ? `#${entry.seed}` : `${entry.track.artist} · #${entry.seed}`}
      </Txt>
      {onVote ? <PosterButton label="this one" small onPress={onVote} style={{ marginTop: 8 }} /> : null}
      {won ? (
        <View style={{ marginTop: 8 }}>
          <Stamp rotate={2}>through</Stamp>
        </View>
      ) : null}
    </View>
  );
}

/** Two sleeves, a stamped VS, and once you've voted (or it's over) the split as a tug of war. */
export function FaceOff({ kind, m, onVote, footnote }: { kind: BracketKind; m: Matchup; onVote?: (e: BracketEntry) => void; footnote: string }) {
  const done = m.closed;
  return (
    <View style={{ marginTop: 10 }}>
      <Card rotate={-0.5} innerStyle={{ paddingHorizontal: 10, paddingTop: 16, paddingBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <Corner kind={kind} entry={m.a} picked={m.picked === m.a.id} won={m.winner === m.a.id} lost={done && m.winner !== m.a.id} onVote={onVote && (() => onVote(m.a))} />
          <Txt variant="poster" color={colors.tomato} style={{ marginTop: 44, marginHorizontal: 2, fontSize: 26, transform: [{ rotate: '-8deg' }] }} accessibilityLabel="versus">
            VS
          </Txt>
          <Corner kind={kind} entry={m.b} picked={m.picked === m.b.id} won={m.winner === m.b.id} lost={done && m.winner !== m.b.id} onVote={onVote && (() => onVote(m.b))} />
        </View>
        {m.aPct !== null ? (
          <View style={{ marginTop: 14 }} accessible accessibilityLabel={`${shown(kind, m.a.track).title} ${m.aPct} percent, ${shown(kind, m.b.track).title} ${100 - m.aPct} percent`}>
            <View style={{ height: 18, flexDirection: 'row', borderWidth: 2, borderColor: colors.ink, borderRadius: 2, overflow: 'hidden' }}>
              <View style={{ width: `${m.aPct}%`, backgroundColor: colors.highlighter }} />
              {m.aPct > 0 && m.aPct < 100 ? <View style={{ width: 2, backgroundColor: colors.ink }} /> : null}
              <View style={{ flex: 1, backgroundColor: colors.card }} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
              <Txt variant="titleSm">{`${m.aPct}%`}</Txt>
              <Txt variant="titleSm">{`${100 - m.aPct}%`}</Txt>
            </View>
          </View>
        ) : null}
        <Txt variant="hand" center color={m.picked && !done ? colors.tomato : undefined} tone={m.picked && !done ? undefined : 'soft'} style={{ marginTop: 10, fontSize: 21, lineHeight: 22 }}>
          {footnote}
        </Txt>
      </Card>
      <Tape rotate={-3} width={60} style={{ top: -9, left: '42%' }} />
    </View>
  );
}

// ---- the drawn bracket ---------------------------------------------------------

const BOX_W = 124;
const ROW_H = 22; // one entry
const BOX_H = ROW_H * 2 + 4;
const GAP_X = 24;
const GAP_Y = 14;

/**
 * The whole bracket, inked on paper, from both sides: the top half of the draw comes in from the left, the bottom half
 * from the right, and they meet in the final in the middle, with the champion under it. Winners carry on inwards,
 * losers fade, the matchup you're looking at is highlighted, the one open now says so, and slots still waiting on a
 * result are pencilled in. Tap a matchup to open it.
 */
export function BracketTree({ b, selected, onPick }: { b: Bracket; selected: string | null; onPick: (m: Matchup) => void }) {
  const R = b.rounds;
  const side = Math.max(1, 1 << (R - 2)); // first-round matchups down each side
  const treeH = side * BOX_H + (side - 1) * GAP_Y;
  const at = new Map(b.matchups.map((m) => [`${m.round}:${m.slot}`, m]));
  // round 1 stacked down each side, each later one centred on the two it comes from (the final, on the two semis)
  const centre = (round: number, slot: number): number =>
    round === 1 ? ((slot - 1) % side) * (BOX_H + GAP_Y) + BOX_H / 2 : (centre(round - 1, slot * 2 - 1) + centre(round - 1, slot * 2)) / 2;
  const onLeft = (round: number, slot: number) => round < R && slot <= 1 << (R - round - 1);
  // columns: the left side's rounds, the final in the middle, then the right side's rounds back out
  const col = (round: number, slot: number) => (round === R ? R - 1 : onLeft(round, slot) ? round - 1 : 2 * R - 1 - round);
  const x = (round: number, slot: number) => col(round, slot) * (BOX_W + GAP_X);
  const width = (2 * R - 1) * BOX_W + (2 * R - 2) * GAP_X;
  const finalY = centre(R, 1);
  const champTop = finalY + BOX_H / 2 + 26;
  const height = Math.max(treeH, champTop + 40) + 14;

  const lines: string[] = [];
  const boxes: React.ReactNode[] = [];
  for (let r = 1; r <= R; r++) {
    for (let s = 1; s <= 1 << (R - r); s++) {
      const y = centre(r, s);
      if (r === R) {
        // the final drops to the champion's box under it
        lines.push(`M${x(r, s) + BOX_W / 2} ${y + BOX_H / 2} V${champTop}`);
      } else {
        // an elbow from this box inwards to the one it feeds
        const ny = r + 1 === R ? finalY : centre(r + 1, Math.ceil(s / 2));
        const edge = onLeft(r, s) ? x(r, s) + BOX_W : x(r, s);
        const step = onLeft(r, s) ? GAP_X : -GAP_X;
        lines.push(`M${edge} ${y} H${edge + step / 2} V${ny} H${edge + step}`);
      }
      const m = at.get(`${r}:${s}`);
      const live = !!m && m.play === b.playing && !m.closed;
      const on = !!m && m.id === selected;
      boxes.push(
        <Pressable
          key={`${r}:${s}`}
          disabled={!m}
          onPress={() => m && onPick(m)}
          accessibilityRole="button"
          accessibilityLabel={m ? `${roundName(r, b.rounds)}: ${shown(b.kind, m.a.track).title} versus ${shown(b.kind, m.b.track).title}${live ? ', voting now' : ''}` : `${roundName(r, b.rounds)}: still to be decided`}
          style={{
            position: 'absolute',
            left: x(r, s) - 3,
            top: y - BOX_H / 2 - 3,
            width: BOX_W + 6,
            height: BOX_H + 6,
            padding: 3,
            backgroundColor: on ? colors.highlighter : 'transparent',
            borderRadius: 3,
          }}
        >
          <View
            style={{
              flex: 1,
              borderWidth: live ? 2.5 : 1.5,
              borderColor: live ? colors.tomato : colors.ink,
              borderStyle: m ? 'solid' : 'dashed',
              backgroundColor: m ? colors.card : 'transparent',
              borderRadius: 2,
              justifyContent: 'center',
              opacity: m ? 1 : 0.5,
            }}
          >
            {m ? (
              [m.a, m.b].map((e, i) => {
                const lost = !!m.winner && m.winner !== e.id;
                return (
                  <View key={e.id} style={{ height: ROW_H, justifyContent: 'center', paddingHorizontal: 6, borderTopWidth: i ? 1 : 0, borderTopColor: colors.inkFaint }}>
                    <Txt
                      variant="meta"
                      numberOfLines={1}
                      style={{ fontFamily: m.winner === e.id ? fonts.typeBold : fonts.type, opacity: lost ? 0.45 : 1, textDecorationLine: lost ? 'line-through' : 'none' }}
                    >
                      {shown(b.kind, e.track).title}
                    </Txt>
                  </View>
                );
              })
            ) : (
              <Txt variant="hand" tone="soft" center style={{ fontSize: 22 }}>
                ?
              </Txt>
            )}
          </View>
        </Pressable>,
      );
      if (live) {
        boxes.push(
          <Txt key={`now${r}:${s}`} variant="label" color={colors.tomato} style={{ position: 'absolute', left: x(r, s) + 4, top: y + BOX_H / 2 + 3, fontSize: 10 }}>
            voting now
          </Txt>,
        );
      }
    }
  }
  const champ = b.champion;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 22 }}>
      <View style={{ width, height }}>
        <Svg width={width} height={height} style={{ position: 'absolute' }}>
          {lines.map((d, i) => (
            <Path key={i} d={d} stroke={colors.ink} strokeWidth={2} fill="none" />
          ))}
        </Svg>
        {boxes}
        <View
          style={{
            position: 'absolute',
            left: x(R, 1),
            top: champTop,
            width: BOX_W,
            height: 40,
            borderWidth: 2,
            borderColor: champ ? colors.ink : colors.inkFaint,
            borderStyle: champ ? 'solid' : 'dashed',
            backgroundColor: champ ? colors.tomato : 'transparent',
            borderRadius: 2,
            justifyContent: 'center',
            paddingHorizontal: 6,
          }}
        >
          {champ ? (
            <Txt variant="titleSm" color={colors.white} numberOfLines={1}>
              {shown(b.kind, champ.track).title}
            </Txt>
          ) : (
            <Txt variant="label" tone="soft" center>
              champion
            </Txt>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

// ---- the winner -----------------------------------------------------------------

/** A gig poster for the champion, with the run it took to get there. */
export function ChampionPoster({ b }: { b: Bracket }) {
  const champ = b.champion;
  if (!champ) return null;
  const t = shown(b.kind, champ.track);
  const run = b.matchups
    .filter((m) => m.winner === champ.id)
    .sort((x, y) => x.round - y.round)
    .map((m) => {
      const other = m.a.id === champ.id ? m.b : m.a;
      const pct = m.aPct === null ? null : m.a.id === champ.id ? m.aPct : 100 - m.aPct;
      return `beat ${shown(b.kind, other.track).title}${pct === null ? ' on seed' : `, ${pct}%`}`;
    });
  return (
    <View style={{ marginTop: 14, marginBottom: 6 }}>
      <Card rotate={-1.2} fill={colors.tomato} innerStyle={{ padding: 18, alignItems: 'center' }}>
        <Txt variant="poster" color={colors.card} center style={{ fontSize: 40, lineHeight: 42 }} accessibilityRole="header">
          CHAMPION
        </Txt>
        <View style={{ marginTop: 14, borderWidth: 3, borderColor: colors.card, borderRadius: 3 }}>
          <Sleeve track={champ.track} size={150} record={false} />
        </View>
        <Txt variant="poster" color={colors.card} center numberOfLines={2} style={{ marginTop: 14, fontSize: 22, lineHeight: 26 }}>
          {t.title.toUpperCase()}
        </Txt>
        <Txt variant="meta" color={colors.card} center>
          {b.kind === 'artist' ? `seeded #${champ.seed}` : `${champ.track.artist} · seeded #${champ.seed}`}
        </Txt>
        {run.length ? (
          <View style={{ alignSelf: 'stretch', marginTop: 12, paddingTop: 10, borderTopWidth: 2, borderTopColor: colors.card, borderStyle: 'dashed' }}>
            {run.map((line) => (
              <Txt key={line} variant="meta" color={colors.card} numberOfLines={1}>
                {line}
              </Txt>
            ))}
          </View>
        ) : null}
      </Card>
      <Tape rotate={-5} width={58} style={{ top: -9, left: '14%' }} />
      <Tape rotate={6} width={58} style={{ top: -9, right: '14%' }} />
    </View>
  );
}
