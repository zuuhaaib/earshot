/**
 * Comments, with replies tucked under each (one level deep: a reply to a reply goes under the same comment, starting with
 * @their name). Under a bracket matchup, about the next bracket's nominations, under a city post, and under a tape, where
 * a reply can carry a song and playlist links open.
 */
import React, { useState } from 'react';
import { Linking, Pressable, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi, useLive, useSession } from '@/data';
import { hitLimit } from '@/data/api';
import { splitLinks } from '@/data/chatLinks';
import type { TalkReply } from '@/data/types';
import type { Track } from '@/music';
import { colors, fonts, tilt } from '@/theme';
import { Card, Heading, InkLink, PinBadge, PosterButton, Tape, Txt, wash } from '@/ui/print';
import { chooseSong } from '@/ui/roomDraft';
import { Sheet } from '@/ui/Sheet';
import { Sleeve } from '@/ui/Sleeve';
import { useSlip } from '@/ui/Slip';
import { DashedRule } from '@/ui/SongCard';
import { ago } from '@/ui/SongPicker';

/** What a bit of talk is under: a matchup, or the next bracket's nominations. */
/** For a guestbook note, `id` is the room owner's id and the signer's, with a space between. */
export type Where = { kind: 'matchup' | 'noms' | 'post' | 'guestbook' | 'tape'; id: string };
export const keyOf = (w: Where) => `${w.kind}:${w.id}`;
const pair = (w: Where) => w.id.split(' ') as [string, string];
/** `at` when it answers a reply: the box starts with @their name. */
export type ReplyTo = { where: string; id: string; name: string; at?: boolean };

/** One comment or reply. */
export function Said({ said, meId, links, onReply, onDelete }: { said: TalkReply; meId: string; /** Whether links to music places can be tapped. */ links?: boolean; onReply?: () => void; onDelete: () => void }) {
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
      {said.body ? (
        <Txt variant="body" style={{ marginTop: 6 }}>
          {links
            ? splitLinks(said.body).map(({ text, link }, i) =>
                link?.known ? (
                  <Txt key={i} variant="body" style={{ textDecorationLine: 'underline' }} accessibilityRole="link" onPress={() => void Linking.openURL(link.url).catch(() => {})}>
                    {text}
                  </Txt>
                ) : (
                  text
                ),
              )
            : said.body}
        </Txt>
      ) : null}
      {said.track ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10, marginBottom: 6 }}>
          <Sleeve track={said.track} size={48} record={false} />
          <View style={{ flex: 1 }}>
            <Txt variant="titleSm" numberOfLines={2}>
              {said.track.title}
            </Txt>
            <Txt variant="meta" tone="soft" numberOfLines={1}>
              {said.track.artist}
            </Txt>
          </View>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 18, marginTop: 6 }}>
        {onReply ? (
          <Pressable onPress={onReply} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Reply to ${p.name}`}>
            <Txt variant="meta" style={{ textDecorationLine: 'underline' }}>
              reply
            </Txt>
          </Pressable>
        ) : null}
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

/** The talk under a matchup or about the nominations: comments, with replies tucked under each. */
export function Talk({ where, count, empty, onReply }: { where: Where; count: number; empty: string; onReply?: (to: ReplyTo) => void }) {
  const { data: session } = useSession();
  const { data: talk } = useLive(
    (a) =>
      where.kind === 'post'
        ? a.getPostTalk(where.id).then((t) => t.comments)
        : where.kind === 'tape'
          ? a.getTape(where.id).then((t) => t.comments)
        : where.kind === 'guestbook'
          ? a.getGuestbookTalk(...pair(where)).then((t) => t.comments)
          : where.kind === 'noms'
            ? a.getNominationTalk(where.id)
            : a.getMatchupTalk(where.id),
    ['city', 'room'],
    [keyOf(where)],
  );
  const meId = session?.me?.id ?? '';
  const reply = (to: TalkReply, under: string) => onReply && (() => onReply({ where: keyOf(where), id: under, name: to.person.name, at: to.id !== under }));
  const api = useApi();
  const slip = useSlip();
  const [doomed, setDoomed] = useState<{ id: string; replies: number } | null>(null);
  return (
    <View style={{ marginTop: 22 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
        <Heading kicker={talk?.length ? `${count} ${count === 1 ? 'comment' : 'comments'}` : undefined}>the yapping</Heading>
      </View>
      {/* its own pinned-up sheet, tinted, so the matchup above stays the loudest thing */}
      <View>
        <Card rotate={0.4} shadow={4}>
          <View style={{ backgroundColor: wash(colors.highlighter, 0.16), paddingHorizontal: 14, paddingVertical: 12 }}>
            {talk?.length ? (
              talk.map((c, i) => (
                <View key={c.id}>
                  {i > 0 ? <DashedRule /> : null}
                  <Said said={c} meId={meId} links={where.kind === 'tape'} onReply={reply(c, c.id)} onDelete={() => setDoomed({ id: c.id, replies: c.replies.length })} />
                  {c.replies.length ? (
                    <View style={{ marginLeft: 14, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: colors.inkFaint }}>
                      {c.replies.map((r) => (
                        <Said key={r.id} said={r} meId={meId} links={where.kind === 'tape'} onReply={reply(r, c.id)} onDelete={() => setDoomed({ id: r.id, replies: 0 })} />
                      ))}
                    </View>
                  ) : null}
                </View>
              ))
            ) : (
              <Txt variant="hand" tone="soft" style={{ fontSize: 22, lineHeight: 25 }}>
                {empty}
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

export function Composer({ where, replyTo, onDone }: { where: Where; replyTo: ReplyTo | null; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const api = useApi();
  const slip = useSlip();
  const [draft, setDraft] = useState('');
  // answering a reply starts with @their first name, so it's clear who it's for
  const answering = replyTo ? `${replyTo.id}:${replyTo.name}:${!!replyTo.at}` : '';
  const [was, setWas] = useState(answering);
  if (was !== answering) {
    setWas(answering);
    setDraft(replyTo?.at ? `@${replyTo.name.split(' ')[0]} ` : '');
  }
  const [song, setSong] = useState<Track | null>(null);
  const [sending, setSending] = useState(false);
  const send = async () => {
    const text = draft.trim();
    if ((!text && !song) || sending) return;
    setSending(true);
    try {
      const parent = replyTo?.id ?? null;
      await (where.kind === 'post'
        ? api.talkOnPost(where.id, text, parent)
        : where.kind === 'tape'
          ? api.talkOnTape(where.id, text, parent, song)
        : where.kind === 'guestbook'
          ? api.talkOnGuestbook(...pair(where), text, parent)
          : where.kind === 'noms'
            ? api.talkOnNominations(where.id, text, parent)
            : api.talkOnMatchup(where.id, text, parent));
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setDraft('');
      setSong(null);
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
      {song ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <Sleeve track={song} size={36} record={false} playable={false} />
          <Txt variant="small" numberOfLines={1} style={{ flex: 1 }}>
            {`${song.title} · ${song.artist}`}
          </Txt>
          <InkLink label="remove" onPress={() => setSong(null)} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        {where.kind === 'tape' ? (
          <PosterButton label="+ song" kind="plain" small accessibilityLabel="Attach a song to your reply" onPress={() => void chooseSong('Which song?').then((t) => t && setSong(t))} />
        ) : null}
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={
            replyTo
              ? 'Your reply'
              : where.kind === 'post'
                ? 'Say something about this post'
                : where.kind === 'tape'
                  ? 'Words or a song'
                : where.kind === 'guestbook'
                  ? 'Say something about this note'
                  : where.kind === 'noms'
                    ? 'Say something about the nominations'
                    : 'Say something about this matchup'
          }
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
        <PosterButton label={replyTo ? 'reply' : 'post'} small disabled={(!draft.trim() && !song) || sending} onPress={send} />
      </View>
    </View>
  );
}

