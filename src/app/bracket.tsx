/**
 * The community bracket: one matchup at a time to vote on, with talk under it, the whole bracket drawn out,
 * next week's nominations (with their own talk), and finished brackets to look back on (and keep talking in). Matchups close on their own; the server settles them.
 */
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi, useLive, usePulse } from '@/data';
import { roundName, shown, timeLeft } from '@/data/brackets';
import type { Bracket, BracketEntry, BracketKind, Brackets, Matchup, NextBracket, PastBracket } from '@/data/types';
import { colors, fonts, tilt } from '@/theme';
import { BracketTree, ChampionPoster, FaceOff } from '@/ui/BracketArt';
import { BackLink, TrackRow } from '@/ui/Field';
import { PushCard } from '@/ui/PushCard';
import { chooseSong } from '@/ui/roomDraft';
import { Sleeve } from '@/ui/Sleeve';
import { Card, Heading, Paper, PinBadge, PosterButton, Scribble, Stamp, Txt } from '@/ui/print';
import { useSlip } from '@/ui/Slip';
import { DashedRule } from '@/ui/SongCard';
import { ago } from '@/ui/SongPicker';
import { Composer, keyOf, Talk, type ReplyTo, type Where } from '@/ui/Talk';
import { SkeletonFaceOff } from '@/ui/Skeleton';

const NOUN: Record<BracketKind, string> = { song: 'song', album: 'album', artist: 'artist' };
/** What a matchup's face-off says underneath it. */
function footnote(b: Bracket, m: Matchup): string {
  if (m.closed) return m.aPct === null ? 'nobody voted, so the higher seed went through' : 'final score';
  if (m.play > b.playing) return `opens in ${timeLeft(m.opensAt)}`;
  if (m.picked) return `your pick · ${timeLeft(m.closesAt)} left`;
  return `tap one · ${timeLeft(m.closesAt)} left · no takesies backsies`;
}

function Current({ b, past, featured, onPick, onReply }: { b: Bracket; past: boolean; featured: Matchup | undefined; onPick: (m: Matchup) => void; onReply?: (to: ReplyTo) => void }) {
  const api = useApi();
  const slip = useSlip();
  const done = b.playing > b.total;
  const live = featured && featured.play === b.playing && !featured.closed;
  const vote = async (e: BracketEntry) => {
    if (!featured) return;
    Haptics.selectionAsync();
    try {
      const r = await api.voteBracket(featured.id, e.id);
      if (r === 'closed') slip('That one just closed.');
    } catch {
      slip('That vote didn’t go through. Try again.');
    }
  };
  const when = new Date(b.startsAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
  return (
    <View>
      <Heading style={{ marginTop: 18 }} kicker={past ? `the week of ${when} · it’s over` : done ? 'this week’s bracket · it’s over' : `matchup ${b.playing} of ${b.total}`}>
        {b.title}
      </Heading>
      <ChampionPoster b={b} />
      <Txt variant="label" tone="soft" style={{ marginTop: 16 }}>
        the whole bracket · tap a matchup
      </Txt>
      <BracketTree b={b} selected={featured?.id ?? null} onPick={onPick} />
      {featured ? (
        <>
          <Txt variant="label" tone={live ? 'accent' : 'soft'}>
            {`${roundName(featured.round, b.rounds)}${live ? ' · voting now' : ''}`}
          </Txt>
          <FaceOff kind={b.kind} m={featured} onVote={live && !featured.picked ? vote : undefined} footnote={footnote(b, featured)} />
          {live && featured.picked ? <PushCard once /> : null}
          <Talk
            where={{ kind: 'matchup', id: featured.id }}
            count={featured.talk}
            empty={onReply ? 'nobody’s said anything yet. pick a side and defend it.' : 'nobody said anything about this one.'}
            onReply={onReply}
          />
        </>
      ) : null}
    </View>
  );
}

/** The talk about the nominations, folded to its newest line: tap for all of it, on its own page. */
function NomsTalk({ n }: { n: NextBracket }) {
  const { data: talk } = useLive((a) => a.getNominationTalk(n.id), ['city'], [n.id]);
  const latest = talk?.flatMap((c) => [c, ...c.replies]).reduce<(typeof talk)[number] | null>((x, y) => (!x || y.at > x.at ? (y as typeof x) : x), null);
  const open = () => router.push({ pathname: '/nominations/[id]', params: { id: n.id, title: n.title } });
  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={n.talk ? `The yapping, ${n.talk} comments. Read it all and reply` : 'The yapping. Say something'}>
      <Card rotate={tilt(n.id + 'talk', 1)} style={{ marginTop: 18 }} innerStyle={{ padding: 12 }}>
        <Txt variant="label" tone="accent">{n.talk ? `the yapping · ${n.talk}` : 'the yapping'}</Txt>
        {latest ? (
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <PinBadge label={latest.person.badge} color={latest.person.badgeColor} size={26} rotate={tilt(latest.person.id, 9)} />
            <View style={{ flex: 1 }}>
              <Txt variant="body" numberOfLines={2}>{latest.body}</Txt>
              <Txt variant="meta" tone="soft">{`${latest.person.name.split(' ')[0].toLowerCase()} · ${ago(latest.at)}`}</Txt>
            </View>
          </View>
        ) : (
          <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>nobody’s said anything yet. make the case for yours.</Txt>
        )}
        {/* looks like a link; the whole card is the button */}
        <View style={{ alignSelf: 'flex-start', marginTop: 10 }}>
          <Txt variant="meta" style={{ fontFamily: fonts.typeBold }}>{`${latest ? 'read it all and reply' : 'say something'} →`}</Txt>
          <Scribble color={colors.tomato} height={5} />
        </View>
      </Card>
    </Pressable>
  );
}

function Next({ n, first }: { n: NextBracket; first: boolean }) {
  const api = useApi();
  const slip = useSlip();
  const noun = NOUN[n.kind];
  const only = n.years ? `Only ${n.years[0] === n.years[1] ? `${n.years[0]} releases` : `releases from ${n.years[0]} to ${n.years[1]}`}.` : '';
  const nominate = async () => {
    const t = await chooseSong(n.kind === 'artist' ? 'Pick any song by the artist' : `Nominate ${noun === 'album' ? 'an album' : 'a song'}`, n.kind === 'album');
    if (!t) return;
    try {
      const r = await api.nominate(n.id, t);
      slip({ ok: 'Nominated. Get people to back it.', backed: 'Someone beat you to it, so you’re backing it.', 'too-many': 'That’s your three. Spend the rest of the week campaigning.', closed: 'Nominations just closed.' }[r]);
    } catch (e) {
      if (e instanceof Error && e.message === 'wrong-year') slip(`${only} Pick another one.`);
      else slip(n.kind === 'album' ? 'That one didn’t work. Pick an album.' : 'That didn’t go through. Try again.');
    }
  };
  const back = (id: string, on: boolean) => () => {
    Haptics.selectionAsync();
    api.backNomination(id, on).catch(() => slip('Nominations just closed.'));
  };

  return (
    <View style={{ marginTop: first ? 18 : 30 }}>
      <Heading kicker={`next up · nominations close in ${timeLeft(n.startsAt)}`}>{n.title}</Heading>
      <Txt variant="body" tone="soft">
        {`Nominate up to three ${noun}s and back the ones you want in. The top ${n.size} when nominations close make the bracket, seeded by how many people back them.${only ? ` ${only}` : ''}`}
      </Txt>
      <PosterButton
        label={n.nomsLeft === 0 ? 'you’ve nominated three' : `nominate ${noun === 'album' || noun === 'artist' ? 'an' : 'a'} ${noun}`}
        disabled={n.nomsLeft === 0}
        onPress={nominate}
        style={{ marginTop: 14 }}
      />
      <NomsTalk n={n} />
      {n.noms.length ? (
        <Card rotate={-0.4} style={{ marginTop: 18 }} innerStyle={{ paddingHorizontal: 12, paddingVertical: 4 }}>
          {n.noms.map((x, i) => (
            <View key={x.id}>
              {i === n.size ? (
                <Txt variant="label" tone="accent" style={{ marginTop: 8, textAlign: 'center' }}>
                  — the cut —
                </Txt>
              ) : i > 0 ? (
                <DashedRule />
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, opacity: i < n.size ? 1 : 0.7 }}>
                <Txt variant="titleSm" tone="accent" style={{ width: 26 }} accessibilityLabel={`Number ${i + 1}`}>
                  {i + 1}
                </Txt>
                <View style={{ flex: 1 }}>
                  <TrackRow
                    track={shown(n.kind, x.track)}
                    size={42}
                    right={
                      x.mine ? (
                        <Txt variant="meta" tone="soft">yours</Txt>
                      ) : (
                        <Pressable onPress={back(x.id, !x.backed)} hitSlop={10} accessibilityRole="button" accessibilityState={{ selected: x.backed }}>
                          <Stamp rotate={x.backed ? -2 : 0} color={x.backed ? colors.teal : undefined} filled={x.backed}>
                            {x.backed ? 'backed' : 'back it'}
                          </Stamp>
                        </Pressable>
                      )
                    }
                  />
                </View>
              </View>
            </View>
          ))}
        </Card>
      ) : (
        <Txt variant="body" style={{ marginTop: 14 }}>
          Nothing nominated yet. Be first.
        </Txt>
      )}
    </View>
  );
}

/** This week's, once it's over: just the champion, and a way into the whole bracket and everything said about it. */
function Wrapped({ b }: { b: Bracket }) {
  const open = () => router.push({ pathname: '/bracket', params: { id: b.id } });
  const when = new Date(b.startsAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
  return (
    <View style={{ marginTop: 30 }}>
      <Heading kicker={`the week of ${when} · it’s over`}>{b.title}</Heading>
      <ChampionPoster b={b} />
      <PosterButton label="see the whole bracket" kind="plain" onPress={open} style={{ marginTop: 12 }} />
    </View>
  );
}

/** Finished brackets, newest first: open one to look back and keep talking. */
function Past({ list }: { list: PastBracket[] }) {
  return (
    <View style={{ marginTop: 30 }}>
      <Heading>past brackets</Heading>
      <Card rotate={0.3} innerStyle={{ paddingHorizontal: 12, paddingVertical: 4 }}>
        {list.map((p, i) => (
          <View key={p.id}>
            {i > 0 ? <DashedRule /> : null}
            <Pressable
              onPress={() => router.push({ pathname: '/bracket', params: { id: p.id } })}
              accessibilityRole="button"
              accessibilityLabel={`${p.title}${p.champion ? `, won by ${shown(p.kind, p.champion.track).title}` : ''}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}
            >
              {p.champion ? <Sleeve track={p.champion.track} size={44} record={false} playable={false} /> : null}
              <View style={{ flex: 1 }}>
                <Txt variant="titleSm" numberOfLines={1}>
                  {p.title}
                </Txt>
                <Txt variant="meta" tone="soft" numberOfLines={1}>
                  {`${new Date(p.startsAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}${p.champion ? ` · won by ${shown(p.kind, p.champion.track).title}` : ''}`}
                </Txt>
              </View>
              <Txt variant="titleSm" tone="soft">
                →
              </Txt>
            </Pressable>
          </View>
        ))}
      </Card>
    </View>
  );
}

export default function BracketScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>(); // set when looking back at a finished one
  const { data, loading } = useLive((a): Promise<Brackets> => (id ? a.getBracket(id).then((current) => ({ current, next: null, past: [] })) : a.getBrackets()), ['city'], [id]);
  usePulse(30_000, 30_000); // matchups close and new talk comes in while you're looking
  const [replyTo, setReplyTo] = useState<ReplyTo | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  const b = data?.current;
  // the one you tapped in the tree; otherwise the one open now; once it's all over, the final
  const featured = b ? (b.matchups.find((m) => m.id === picked) ?? b.matchups.find((m) => m.play === b.playing) ?? b.matchups.find((m) => m.play === b.total)) : undefined;
  const over = !!b?.champion; // the talk closes with the bracket; after that it's there to read
  const next = data?.next ?? null;
  const wrapped = !id && over;
  // the box at the bottom talks about the open matchup; the nominations have their own page for that
  const where: Where | null = featured && !over ? { kind: 'matchup', id: featured.id } : null;
  const replying = replyTo && where && replyTo.where === keyOf(where) ? replyTo : null; // a reply in progress ends with what it's under
  const pick = (m: Matchup) => {
    Haptics.selectionAsync();
    setPicked(m.id);
  };

  return (
    <Paper>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={{ flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: 32, paddingHorizontal: 20 }}
          >
            <BackLink />
            {loading && !data ? <SkeletonFaceOff /> : null}
            {/* once this week's is over, the nominations are what's on: they go first, and the bracket folds down to its champion */}
            {b && !(wrapped && next) ? <Current b={b} past={!!id} featured={featured} onPick={pick} onReply={over ? undefined : setReplyTo} /> : null}
            {next ? <Next n={next} first={wrapped} /> : null}
            {b && wrapped && next ? <Wrapped b={b} /> : null}
            {data?.past.length ? <Past list={data.past} /> : null}
            {!loading && !b && !data?.next ? (
              <Card rotate={-0.6} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
                <Txt variant="title">{id ? 'That bracket’s gone.' : 'No bracket this week.'}</Txt>
                <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
                  {id ? 'It may never have finished.' : 'Check back soon.'}
                </Txt>
              </Card>
            ) : null}
          </ScrollView>
          {where ? (
            <Composer where={where} replyTo={replying} onDone={() => setReplyTo(null)} />
          ) : (
            <View style={{ height: insets.bottom }} />
          )}
        </View>
      </KeyboardAvoidingView>
    </Paper>
  );
}
