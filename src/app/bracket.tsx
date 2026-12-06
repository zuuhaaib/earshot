/**
 * The community bracket: one matchup at a time to vote on, with talk under it,
 * and next week's nominations. Matchups close on their own; the server settles them.
 */
import React, { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi, useLive, usePulse, useSession } from '@/data';
import { hitLimit } from '@/data/api';
import { roundName, shown, timeLeft } from '@/data/brackets';
import type { Bracket, BracketEntry, BracketKind, Matchup, NextBracket, TalkReply } from '@/data/types';
import { colors, fonts, tilt } from '@/theme';
import { BackLink, TrackRow } from '@/ui/Field';
import { chooseSong } from '@/ui/roomDraft';
import { Sleeve } from '@/ui/Sleeve';
import { Card, Heading, InkLink, Paper, PinBadge, PosterButton, Stamp, Tape, Txt, wash } from '@/ui/print';
import { Sheet } from '@/ui/Sheet';
import { useSlip } from '@/ui/Slip';
import { DashedRule } from '@/ui/SongCard';
import { ago } from '@/ui/SongPicker';

const NOUN: Record<BracketKind, string> = { song: 'song', album: 'album', artist: 'artist' };
type ReplyTo = { matchup: string; id: string; name: string };

function Side({ kind, entry, pct, mine, won, onVote }: { kind: BracketKind; entry: BracketEntry; pct: number | null; mine: boolean; won: boolean; onVote?: () => void }) {
  return (
    <View>
      <TrackRow
        track={shown(kind, entry.track)}
        size={56}
        onPress={onVote}
        right={
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Txt variant="meta" tone="soft">{`#${entry.seed}`}</Txt>
            {pct !== null ? <Txt variant="titleSm" tone={won ? 'accent' : undefined}>{`${pct}%`}</Txt> : null}
          </View>
        }
      />
      {mine || won ? (
        <View style={{ flexDirection: 'row', gap: 6, marginLeft: 6, marginBottom: 6 }}>
          {mine ? <Stamp rotate={-2} color={colors.teal} filled>your pick</Stamp> : null}
          {won ? <Stamp rotate={1.5}>through</Stamp> : null}
        </View>
      ) : null}
    </View>
  );
}

/** The matchup open now: tap a side to vote. */
function LiveMatchup({ kind, m }: { kind: BracketKind; m: Matchup }) {
  const api = useApi();
  const slip = useSlip();
  const open = !m.closed && !m.picked; // a late vote gets "closed" back from the server
  const vote = (e: BracketEntry) => async () => {
    Haptics.selectionAsync();
    try {
      const r = await api.voteBracket(m.id, e.id);
      if (r === 'closed') slip('That one just closed.');
    } catch {
      slip('That vote didn’t go through. Try again.');
    }
  };
  // the split, once you've voted or it's over; null when nobody voted
  const bPct = m.aPct === null ? null : 100 - m.aPct;
  return (
    <Card rotate={-0.5} style={{ marginTop: 8 }} innerStyle={{ paddingHorizontal: 12, paddingVertical: 4 }}>
      <Side kind={kind} entry={m.a} pct={m.aPct} mine={m.picked === m.a.id} won={m.winner === m.a.id} onVote={open ? vote(m.a) : undefined} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <DashedRule />
        </View>
        <Txt variant="label" tone="soft">vs</Txt>
        <View style={{ flex: 1 }}>
          <DashedRule />
        </View>
      </View>
      <Side kind={kind} entry={m.b} pct={bPct} mine={m.picked === m.b.id} won={m.winner === m.b.id} onVote={open ? vote(m.b) : undefined} />
      <Txt variant="small" tone="soft" style={{ marginBottom: 8 }}>
        {open ? `Tap one to vote. You can’t change it after. ${timeLeft(m.closesAt)} left.` : m.closed ? 'Voting’s closed.' : `Voting closes in ${timeLeft(m.closesAt)}.`}
      </Txt>
    </Card>
  );
}

/** One comment or reply. */
function Said({ said, meId, onReply, onDelete }: { said: TalkReply; meId: string; onReply: () => void; onDelete: () => void }) {
  const p = said.person;
  return (
    <View style={{ paddingVertical: 10 }}>
      <Pressable
        onPress={() => router.push({ pathname: '/room/[id]', params: { id: p.id } })}
        accessibilityRole="button"
        accessibilityLabel={`Open ${p.name}'s room`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
      >
        <PinBadge label={p.badge} color={p.badgeColor} size={26} rotate={tilt(p.id, 9)} />
        <Txt variant="titleSm" numberOfLines={1} style={{ flexShrink: 1 }}>
          {p.name}
        </Txt>
        <Txt variant="meta" tone="soft">
          {ago(said.at)}
        </Txt>
      </Pressable>
      <Txt variant="body" style={{ marginTop: 6 }}>
        {said.body}
      </Txt>
      <View style={{ flexDirection: 'row', gap: 18, marginTop: 6 }}>
        <Pressable onPress={onReply} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Reply to ${p.name}`}>
          <Txt variant="meta" style={{ textDecorationLine: 'underline' }}>
            reply
          </Txt>
        </Pressable>
        {p.id === meId ? (
          <Pressable onPress={onDelete} hitSlop={10} accessibilityRole="button" accessibilityLabel="Delete your comment">
            <Txt variant="meta" tone="faint" style={{ textDecorationLine: 'underline' }}>
              delete
            </Txt>
          </Pressable>
        ) : (
          <Pressable
            onPress={() => router.push({ pathname: '/safety/[id]', params: { id: p.id, kind: 'comment', cid: said.id } })}
            hitSlop={10}
            accessibilityRole="link"
            accessibilityLabel="Report this comment"
          >
            <Txt variant="meta" tone="faint" style={{ textDecorationLine: 'underline' }}>
              report
            </Txt>
          </Pressable>
        )}
      </View>
    </View>
  );
}

/** The talk under a matchup: comments, with replies tucked under each. */
function Talk({ m, onReply }: { m: Matchup; onReply: (to: ReplyTo) => void }) {
  const { data: session } = useSession();
  const { data: talk } = useLive((a) => a.getMatchupTalk(m.id), ['city'], [m.id]);
  const meId = session?.me?.id ?? '';
  const reply = (to: TalkReply, under: string) => () => onReply({ matchup: m.id, id: under, name: to.person.name });
  const api = useApi();
  const slip = useSlip();
  const [doomed, setDoomed] = useState<{ id: string; replies: number } | null>(null);
  return (
    <View style={{ marginTop: 22 }}>
      <Heading kicker={talk?.length ? `${m.talk} ${m.talk === 1 ? 'comment' : 'comments'}` : undefined}>the talk</Heading>
      {/* its own pinned-up sheet, tinted, so the matchup above stays the loudest thing */}
      <View>
        <Card rotate={0.4} shadow={4}>
          <View style={{ backgroundColor: wash(colors.highlighter, 0.16), paddingHorizontal: 14, paddingVertical: 12 }}>
            {talk?.length ? (
              talk.map((c, i) => (
                <View key={c.id}>
                  {i > 0 ? <DashedRule /> : null}
                  <Said said={c} meId={meId} onReply={reply(c, c.id)} onDelete={() => setDoomed({ id: c.id, replies: c.replies.length })} />
                  {c.replies.length ? (
                    <View style={{ marginLeft: 14, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: colors.inkFaint }}>
                      {c.replies.map((r) => (
                        <Said key={r.id} said={r} meId={meId} onReply={reply(r, c.id)} onDelete={() => setDoomed({ id: r.id, replies: 0 })} />
                      ))}
                    </View>
                  ) : null}
                </View>
              ))
            ) : (
              <Txt variant="hand" tone="soft" style={{ fontSize: 22, lineHeight: 25 }}>
                nobody’s said anything yet. pick a side and defend it.
              </Txt>
            )}
          </View>
        </Card>
        <Tape rotate={-3} width={60} style={{ top: -9, left: '42%' }} />
      </View>
      <Sheet
        spec={
          doomed && {
            title: 'Delete what you said?',
            note: doomed.replies
              ? `The ${doomed.replies === 1 ? 'reply' : `${doomed.replies} replies`} under it go too. There’s no undo.`
              : 'There’s no undo.',
            actions: [{ label: 'delete it', loud: true, onPress: () => api.deleteTalk(doomed.id).catch(() => slip('That didn’t delete. Try again.')) }],
          }
        }
        onClose={() => setDoomed(null)}
      />
    </View>
  );
}

function Composer({ matchupId, replyTo, onDone }: { matchupId: string; replyTo: ReplyTo | null; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const api = useApi();
  const slip = useSlip();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await api.talkOnMatchup(matchupId, text, replyTo?.id ?? null);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setDraft('');
      onDone();
    } catch (e) {
      slip(hitLimit(e) ? 'That’s the most comments for one day. Yours is still in the box for tomorrow.' : 'That didn’t post. It’s still in the box.');
    } finally {
      setSending(false);
    }
  };
  return (
    <View style={{ borderTopWidth: 2, borderTopColor: colors.ink, backgroundColor: colors.card, paddingHorizontal: 12, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 10) }}>
      {replyTo ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <Txt variant="small" numberOfLines={1} style={{ flex: 1 }}>
            {`Replying to ${replyTo.name}`}
          </Txt>
          <InkLink label="cancel" onPress={onDone} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={replyTo ? 'Your reply' : 'Say something about this matchup'}
          placeholderTextColor={colors.inkFaint}
          selectionColor={colors.tomato}
          multiline
          maxLength={500}
          accessibilityLabel={replyTo ? `Your reply to ${replyTo.name}` : 'Your comment'}
          style={{
            flex: 1,
            minHeight: 42,
            maxHeight: 110,
            borderWidth: 2,
            borderColor: colors.ink,
            borderRadius: 3,
            backgroundColor: colors.paper,
            paddingHorizontal: 10,
            paddingTop: 9,
            paddingBottom: 9,
            fontFamily: fonts.serif,
            fontSize: 16,
            color: colors.ink,
          }}
        />
        <PosterButton label={replyTo ? 'reply' : 'post'} small disabled={!draft.trim() || sending} onPress={send} />
      </View>
    </View>
  );
}

function Current({ b, featured, onReply }: { b: Bracket; featured: Matchup | undefined; onReply: (to: ReplyTo) => void }) {
  const done = b.playing > b.total;
  const upNext = b.matchups.filter((m) => m.play > b.playing).sort((x, y) => x.play - y.play);
  const results = b.matchups.filter((m) => m.closed && m.id !== featured?.id).sort((x, y) => y.play - x.play);
  const unknown = b.total - b.matchups.length; // later matchups wait for their winners
  return (
    <View>
      <Heading
        style={{ marginTop: 18 }}
        kicker={done ? 'this week’s bracket · it’s over' : `matchup ${b.playing} of ${b.total}${featured ? ` · ${roundName(featured.round, b.rounds)}` : ''}`}
      >
        {b.title}
      </Heading>
      {b.champion ? (
        <Card rotate={-1} style={{ marginTop: 6, marginBottom: 14 }} innerStyle={{ padding: 16, alignItems: 'center' }}>
          <Sleeve track={b.champion.track} size={150} />
          <Txt variant="title" style={{ marginTop: 14, textAlign: 'center' }}>
            {shown(b.kind, b.champion.track).title}
          </Txt>
          {b.kind !== 'artist' ? (
            <Txt variant="meta" tone="soft" style={{ textAlign: 'center' }}>
              {b.champion.track.artist}
            </Txt>
          ) : null}
          <View style={{ marginTop: 10 }}>
            <Stamp rotate={-3} color={colors.tomato} filled>{`champion · seeded #${b.champion.seed}`}</Stamp>
          </View>
        </Card>
      ) : null}
      {featured ? (
        <>
          {done ? (
            <Txt variant="label" tone="soft" style={{ marginTop: 6 }}>
              the final
            </Txt>
          ) : null}
          <LiveMatchup kind={b.kind} m={featured} />
          <Talk m={featured} onReply={onReply} />
        </>
      ) : null}

      {upNext.length || unknown > 0 ? (
        <View style={{ marginTop: 26 }}>
          <Heading>up next</Heading>
          {upNext.map((m) => (
            <Txt key={m.id} variant="small" numberOfLines={1} style={{ marginTop: 4 }}>
              <Txt variant="small" style={{ fontWeight: '700' }}>{`${shown(b.kind, m.a.track).title} vs ${shown(b.kind, m.b.track).title}`}</Txt>
              <Txt variant="small" tone="soft">{` · in ${timeLeft(m.opensAt)}`}</Txt>
            </Txt>
          ))}
          {unknown > 0 ? (
            <Txt variant="small" tone="soft" style={{ marginTop: 4 }}>
              {`Then ${unknown} more as the winners go through.`}
            </Txt>
          ) : null}
        </View>
      ) : null}

      {results.length ? (
        <Card rotate={0.4} style={{ marginTop: 22 }} innerStyle={{ padding: 12 }}>
          <Txt variant="label" tone="soft" style={{ marginBottom: 2 }}>
            so far
          </Txt>
          {results.map((m) => {
            const [w, l] = m.winner === m.a.id ? [m.a, m.b] : [m.b, m.a];
            const pct = m.aPct === null ? null : m.winner === m.a.id ? m.aPct : 100 - m.aPct;
            return (
              <Txt key={m.id} variant="small" numberOfLines={1} style={{ marginTop: 3 }}>
                <Txt variant="small" style={{ fontWeight: '700' }}>{shown(b.kind, w.track).title}</Txt>
                <Txt variant="small" tone="soft">{` beat ${shown(b.kind, l.track).title}${pct !== null ? `, ${pct}%` : ''}`}</Txt>
              </Txt>
            );
          })}
        </Card>
      ) : null}
    </View>
  );
}

function Next({ n }: { n: NextBracket }) {
  const api = useApi();
  const slip = useSlip();
  const noun = NOUN[n.kind];
  const nominate = async () => {
    const t = await chooseSong(n.kind === 'artist' ? 'Pick any song by the artist' : `Nominate ${noun === 'album' ? 'an album' : 'a song'}`, n.kind === 'album');
    if (!t) return;
    try {
      const r = await api.nominate(n.id, t);
      slip({ ok: 'Nominated. Get people to back it.', backed: 'Someone beat you to it, so you’re backing it.', 'too-many': 'That’s your three. Spend the rest of the week campaigning.', closed: 'Nominations just closed.' }[r]);
    } catch {
      slip(n.kind === 'album' ? 'That one didn’t work. Pick an album.' : 'That didn’t go through. Try again.');
    }
  };
  const back = (id: string, on: boolean) => () => {
    Haptics.selectionAsync();
    api.backNomination(id, on).catch(() => slip('Nominations just closed.'));
  };

  return (
    <View style={{ marginTop: 30 }}>
      <Heading kicker={`next up · nominations close in ${timeLeft(n.startsAt)}`}>{n.title}</Heading>
      <Txt variant="body" tone="soft">
        {`Nominate up to three ${noun}s and back the ones you want in. The top ${n.size} when nominations close make the bracket, seeded by how many people back them.`}
      </Txt>
      <PosterButton
        label={n.nomsLeft === 0 ? 'you’ve nominated three' : `nominate ${noun === 'album' || noun === 'artist' ? 'an' : 'a'} ${noun}`}
        disabled={n.nomsLeft === 0}
        onPress={nominate}
        style={{ marginTop: 14 }}
      />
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

export default function BracketScreen() {
  const insets = useSafeAreaInsets();
  const { data, loading } = useLive((a) => a.getBrackets(), ['city']);
  usePulse(30_000); // matchups close and new talk comes in while you're looking
  const [replyTo, setReplyTo] = useState<ReplyTo | null>(null);

  const b = data?.current;
  // the one open now; once it's all over, the final
  const featured = b ? (b.matchups.find((m) => m.play === b.playing) ?? b.matchups.find((m) => m.play === b.total)) : undefined;
  const replying = replyTo && replyTo.matchup === featured?.id ? replyTo : null; // a reply in progress ends with its matchup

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
            {b ? <Current b={b} featured={featured} onReply={setReplyTo} /> : null}
            {data?.next ? <Next n={data.next} /> : null}
            {!loading && !b && !data?.next ? (
              <Card rotate={-0.6} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
                <Txt variant="title">No bracket this week.</Txt>
                <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
                  Check back soon.
                </Txt>
              </Card>
            ) : null}
          </ScrollView>
          {featured ? <Composer matchupId={featured.id} replyTo={replying} onDone={() => setReplyTo(null)} /> : <View style={{ height: insets.bottom }} />}
        </View>
      </KeyboardAvoidingView>
    </Paper>
  );
}
