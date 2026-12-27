import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi, useLive, usePulse, useSession, type ChatSummary, type SongRequest } from '@/data';
import { newLabel } from '@/data/newLabel';
import { outboxFor, useOutbox } from '@/data/outbox';
import { colors, fonts, tilt } from '@/theme';
import { Card, Heading, Holdable, Paper, PinBadge, PosterButton, Stamp, Tape, Txt } from '@/ui/print';
import { FriendAsks } from '@/ui/FriendAsks';
import { PushCard } from '@/ui/PushCard';
import { Sheet, type SheetSpec } from '@/ui/Sheet';
import { Sleeve } from '@/ui/Sleeve';
import { useSlip } from '@/ui/Slip';
import { ago } from '@/ui/SongPicker';
import { SkeletonScreen } from '@/ui/Skeleton';
import { usePull } from '@/ui/usePull';

const openRoom = (id: string) => router.push({ pathname: '/room/[id]', params: { id } });
const openChat = (id: string) => router.push({ pathname: '/chat/[id]', params: { id } });

/** A song someone sent you, waiting for a yes or a quiet no. */
function Waiting({ request }: { request: SongRequest }) {
  const api = useApi();
  const slip = useSlip();
  const [busy, setBusy] = useState(false);
  const first = request.from.name.split(' ')[0];

  const answer = async (accept: boolean) => {
    setBusy(true);
    try {
      await api.answerSong(request.id, accept);
      Haptics.notificationAsync(
        accept ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning,
      ).catch(() => {});
      if (accept) {
        slip('Chat’s open. The song stays on top.');
        openChat(request.id);
      } else {
        slip(`Gone. ${first} won’t be told.`);
      }
    } catch {
      slip('That didn’t go through. Try again.');
      setBusy(false);
    }
  };

  return (
    <Card rotate={tilt(request.id + 'w', 1.2)} innerStyle={{ padding: 14 }}>
      <Pressable
        onPress={() => openRoom(request.from.id)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${request.from.name}'s room`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 }}
      >
        <PinBadge label={request.from.badge} color={request.from.badgeColor} size={38} rotate={tilt(request.from.id, 9)} />
        <View style={{ flex: 1 }}>
          <Txt variant="titleSm" numberOfLines={1}>
            {request.from.name}
          </Txt>
          <Txt variant="meta" tone="soft">
            {request.reply === 'post' ? 'messaged you about your post' : request.reply ? 'messaged you about your guestbook note' : 'sent you a song'} · {ago(request.sentAt)}
          </Txt>
        </View>
      </Pressable>

      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Sleeve track={request.track} size={96} />
        <View style={{ flex: 1, justifyContent: 'center', paddingLeft: 4 }}>
          <Txt variant="title" numberOfLines={3}>
            {request.track.title}
          </Txt>
          <Txt variant="bodyItalic" numberOfLines={1}>
            {request.track.artist}
          </Txt>
        </View>
      </View>

      {request.note ? (
        <View style={{ marginTop: 16, marginHorizontal: 4 }}>
          <View style={{ backgroundColor: colors.highlighter, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 8, transform: [{ rotate: '-0.8deg' }] }}>
            <Txt variant="hand">{request.note}</Txt>
          </View>
          <Tape rotate={4} width={58} style={{ top: -9, left: '36%' }} />
        </View>
      ) : null}

      {request.about && !request.reply ? (
        <Txt variant="meta" tone="soft" style={{ marginTop: 12 }} numberOfLines={2}>
          You had on: {request.about.title} · {request.about.artist}
        </Txt>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <PosterButton label="accept" small disabled={busy} onPress={() => answer(true)} style={{ flex: 1 }} />
        <PosterButton label="not for me" kind="plain" small disabled={busy} onPress={() => answer(false)} style={{ flex: 1 }} />
      </View>
      <Txt variant="small" tone="soft" style={{ marginTop: 10 }}>
        Accept and a chat opens with this song pinned on top. Say no and it simply goes away; {first} is never told.
      </Txt>
    </Card>
  );
}

const ChatRow = React.memo(function ChatRow({ chat, meId, onHold }: { chat: ChatSummary; meId: string; onHold: (chat: ChatSummary) => void }) {
  const fresh = chat.unread > 0;
  const label = fresh ? newLabel(chat) : null;
  const counted = label !== null && label !== 'New';
  const unsent = useOutbox(outboxFor(useApi(), meId, chat.id)).filter((o) => o.failed).pop();
  return (
    <Holdable
      pop={1.03}
      onPress={() => openChat(chat.id)}
      onLongPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        onHold(chat);
      }}
      accessibilityRole="button"
      accessibilityLabel={`Chat with ${chat.other.name}${counted ? `, ${label}` : ''}${unsent ? '. A message didn’t send' : ''}`}
      accessibilityHint="Hold for more: mute, delete, block or report"
    >
      <Card
        rotate={tilt(chat.id + 'c', 0.8)}
        shadow={4}
        fill={fresh ? colors.highlighter : undefined}
        innerStyle={{ padding: 12, flexDirection: 'row', gap: 12, alignItems: 'center' }}
      >
        <View>
          <PinBadge label={chat.other.badge} color={chat.other.badgeColor} size={42} />
          {counted ? (
            <View
              style={{
                position: 'absolute',
                right: -8,
                top: -8,
                minWidth: 24,
                height: 24,
                paddingHorizontal: 5,
                borderRadius: 12,
                backgroundColor: colors.tomato,
                borderWidth: 2,
                borderColor: colors.white,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontFamily: fonts.poster, fontSize: 12, lineHeight: 15, color: colors.white }}>
                {chat.unread > 4 ? '4+' : chat.unread}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Txt variant="titleSm" numberOfLines={1} style={{ flexShrink: 1 }}>
              {chat.other.name}
            </Txt>
            {fresh && !counted ? <Stamp rotate={-3}>New</Stamp> : null}
          </View>
          <Txt variant="small" tone="soft" numberOfLines={1}>
            {chat.last ? `${counted ? `${label} · ` : ''}${chat.last.mine ? 'You: ' : ''}${chat.last.text}` : 'You both said yes. Somebody say something.'}
          </Txt>
          <Txt variant="meta" tone={unsent ? 'accent' : 'soft'} numberOfLines={1} style={{ marginTop: 2 }}>
            {unsent ? `didn’t send: ${unsent.body}` : `started with ${chat.opener.title}`}
          </Txt>
        </View>
        <Sleeve track={chat.opener} size={44} record={false} playable={false} />
      </Card>
    </Holdable>
  );
});

function SentRow({ request, onHold }: { request: SongRequest; onHold: () => void }) {
  return (
    <Holdable
      pop={1.03}
      onLongPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        onHold();
      }}
      onPress={() => openRoom(request.to.id)}
      accessibilityRole="button"
      accessibilityLabel={`${request.track.title}, sent to ${request.to.name}, no answer yet. Open their room`}
      accessibilityHint="Hold to delete"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}
    >
      <Sleeve track={request.track} size={44} record={false} playable={false} />
      <View style={{ flex: 1 }}>
        <Txt variant="titleSm" numberOfLines={1}>
          {request.track.title}
        </Txt>
        <Txt variant="meta" tone="soft" numberOfLines={1}>
          to {request.to.name} · {ago(request.sentAt)}
        </Txt>
      </View>
      <PinBadge label={request.to.badge} color={request.to.badgeColor} size={32} />
    </Holdable>
  );
}

type Row =
  | { kind: 'heading'; id: string; title: string; note?: string }
  | { kind: 'waiting' | 'sent'; id: string; request: SongRequest }
  | { kind: 'chat'; id: string; chat: ChatSummary };
const GAP = { heading: 0, waiting: 20, chat: 12, sent: 0 };

export default function InboxScreen() {
  const insets = useSafeAreaInsets();
  const api = useApi();
  const slip = useSlip();
  const { data: session } = useSession();
  const { data: inbox, reload } = useLive((a) => a.getInbox(), ['inbox', 'chat', 'unread', 'session']);
  const { data: asks = [], reload: reloadAsks } = useLive((a) => a.getFriendAsks(), ['inbox', 'session']);
  const refreshControl = usePull(async () => (await Promise.all([reload(), reloadAsks()]))[0]);
  usePulse(15_000);
  // one sheet for the held chat; "delete" swaps it for the are-you-sure
  const [sheet, setSheet] = useState<SheetSpec | null>(null);

  const hold = useCallback((c: ChatSummary) => {
    const first = c.other.name.split(' ')[0];
    const sure: SheetSpec = {
      title: `Delete your chat with ${first}?`,
      note: `It’s cleared on your side only. ${first} isn’t told and keeps their copy.`,
      actions: [
        {
          label: 'delete it',
          loud: true,
          onPress: () =>
            api.deleteChat(c.id).then(
              () => slip(`Chat deleted on your side. ${first} isn’t told.`),
              () => slip('Couldn’t delete that. Try again.'),
            ),
        },
      ],
    };
    setSheet({
      title: c.other.name,
      actions: [
        ...(api.kind === 'server'
          ? [
              {
                label: c.muted ? 'unmute' : 'mute',
                onPress: () =>
                  api.setChatMuted(c.id, !c.muted).then(
                    () => slip(c.muted ? `Unmuted. You’ll hear when ${first} writes.` : `Muted. ${first}’s messages still arrive, just quietly. They aren’t told.`),
                    () => slip('That didn’t save. Try again.'),
                  ),
              },
            ]
          : []),
        { label: 'delete chat', onPress: () => setSheet(sure) },
        { label: 'block or report', onPress: () => router.push({ pathname: '/safety/[id]', params: { id: c.other.id, kind: 'chat', cid: c.id } }) },
      ],
    });
  }, [api, slip]);

  const holdSent = (r: SongRequest) => {
    const first = r.to.name.split(' ')[0];
    setSheet({
      title: 'Delete this from your inbox?',
      note: `It isn’t unsent. If ${first} says yes, the chat still shows up here.`,
      actions: [
        {
          label: 'delete it',
          loud: true,
          onPress: () =>
            api.deleteChat(r.id).then(
              () => slip('Deleted from your inbox.'),
              () => slip('Couldn’t delete that. Try again.'),
            ),
        },
      ],
    });
  };

  if (!session?.me || !inbox) return <Paper><SkeletonScreen kind="inbox" back={false} /></Paper>;
  const meId = session.me.id;
  const rows: Row[] = [];
  if (inbox.waiting.length) rows.push({ kind: 'heading', id: 'waiting', title: inbox.waiting.some((r) => r.reply) ? 'for you' : inbox.waiting.length === 1 ? 'a song for you' : 'songs for you' });
  rows.push(...inbox.waiting.map((request): Row => ({ kind: 'waiting', id: request.id, request })));
  if (inbox.chats.length) rows.push({ kind: 'heading', id: 'chats', title: 'chats' });
  rows.push(...inbox.chats.map((chat): Row => ({ kind: 'chat', id: chat.id, chat })));
  if (inbox.sent.length)
    rows.push({
      kind: 'heading',
      id: 'sent',
      title: 'sent, no answer yet',
      note: 'If someone accepts, it moves up to chats. If they don’t, it just stays here. Nobody gets a rejection, including you.',
    });
  rows.push(...inbox.sent.map((request): Row => ({ kind: 'sent', id: request.id, request })));
  const empty = !asks.length && !inbox.waiting.length && !inbox.chats.length && !inbox.sent.length;

  return (
    <Paper>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.kind + r.id}
        refreshControl={refreshControl}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: insets.top + 10,
          paddingBottom: 36,
          paddingHorizontal: 16,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
        }}
        ListHeaderComponent={
          <View>
            <Txt variant="poster" accessibilityRole="header">
              inbox
            </Txt>

            <PushCard />

            {empty ? (
              <Card rotate={-1.2} style={{ marginTop: 28 }} innerStyle={{ padding: 20 }}>
                <Txt variant="title">Nothing yet, and not because nobody likes you.</Txt>
                <Txt variant="body" tone="soft" style={{ marginTop: 8 }}>
                  Songs people send you land here. So do the chats that open when one of you says yes. To get things moving, send
                  someone a song from Nearby, or go on air with something playing and see who bites.
                </Txt>
                <PosterButton label="see who’s nearby" onPress={() => router.navigate('/')} style={{ marginTop: 16, alignSelf: 'flex-start' }} />
              </Card>
            ) : null}

            <FriendAsks asks={asks} />
          </View>
        }
        renderItem={({ item: r, index }) =>
          r.kind === 'heading' ? (
            <View style={{ marginTop: r.id === 'waiting' ? 24 : 30 }}>
              <Heading>{r.title}</Heading>
              {r.note ? (
                <Txt variant="small" tone="soft" style={{ marginBottom: 6 }}>
                  {r.note}
                </Txt>
              ) : null}
            </View>
          ) : (
            <View style={{ marginTop: rows[index - 1]?.kind === r.kind ? GAP[r.kind] : 0 }}>
              {r.kind === 'waiting' ? (
                <Waiting request={r.request} />
              ) : r.kind === 'chat' ? (
                <ChatRow chat={r.chat} meId={meId} onHold={hold} />
              ) : (
                <SentRow request={r.request} onHold={() => holdSent(r.request)} />
              )}
            </View>
          )
        }
      />
      <Sheet spec={sheet} onClose={() => setSheet(null)} />
    </Paper>
  );
}
