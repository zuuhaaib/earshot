/**
 * A chat. It exists because someone accepted a song, and that song is taped to
 * the top of the conversation for as long as the conversation exists.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, LayoutAnimation, Pressable, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clearNotificationsFor } from '@/backend/push';
import { useApi, useLive, usePulse, useSession, type Chat, type ChatMessage } from '@/data';
import { hitLimit } from '@/data/api';
import { stopPreview } from '@/music';
import { colors, fonts, tilt } from '@/theme';
import { BackLink } from '@/ui/Field';
import { Card, Paper, PinBadge, PosterButton, Tape, Txt } from '@/ui/print';
import { Sleeve } from '@/ui/Sleeve';
import { Sheet } from '@/ui/Sheet';
import { useSlip } from '@/ui/Slip';
import { SkeletonScreen } from '@/ui/Skeleton';

const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();

/** The song that started it: the first thing in the conversation. */
function Pinned({ chat, meId }: { chat: Chat; meId: string }) {
  const { opener } = chat;
  const mine = opener.from.id === meId;
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14 }}>
      <Card rotate={-0.7} shadow={4} fill={colors.card} innerStyle={{ paddingHorizontal: 12, paddingVertical: 10 }}>
        <Txt variant="label" tone="accent" style={{ marginBottom: 8 }}>
          The song that started this
        </Txt>
        <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
          <Sleeve track={opener.track} size={60} />
          <View style={{ flex: 1 }}>
            <Txt variant="titleSm" numberOfLines={2}>
              {opener.track.title}
            </Txt>
            <Txt variant="meta" tone="soft" numberOfLines={1}>
              {opener.track.artist}
            </Txt>
            <Txt variant="meta" tone="soft" numberOfLines={1}>
              {mine ? 'you' : opener.from.name.split(' ')[0]} {opener.reply ? 'messaged about it' : 'sent it'}
            </Txt>
          </View>
        </View>
        {opener.note ? (
          <Txt variant="hand" numberOfLines={3} style={{ marginTop: 8, fontSize: 20, lineHeight: 21 }}>
            “{opener.note}”
          </Txt>
        ) : null}
      </Card>
      <Tape rotate={-4} width={62} style={{ top: 3, left: '42%' }} />
    </View>
  );
}

/** Messages closer together than this, from the same person, share one timestamp. */
const GROUP_MS = 5 * 60_000;
const exactly = (at: number) =>
  new Date(at)
    .toLocaleString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
    .toLowerCase();

const Bubble = React.memo(function Bubble({
  message,
  mine,
  showTime,
  onHold,
}: {
  message: ChatMessage;
  mine: boolean;
  /** The last of a run: the next message is someone else's, or a while later. */
  showTime: boolean;
  onHold: (message: ChatMessage) => void;
}) {
  const [open, setOpen] = useState(false); // tapped: the exact day and time
  return (
    <View
      style={{
        alignItems: mine ? 'flex-end' : 'flex-start',
        marginBottom: showTime || open ? 12 : 4,
      }}
    >
      <Pressable
        onPress={() => {
          // ease the time in and the bubbles below apart, instead of a jump
          LayoutAnimation.configureNext(
            LayoutAnimation.create(200, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity),
          );
          setOpen((o) => !o);
        }}
        onLongPress={() => onHold(message)}
        // screen readers can't hold, so the same options are offered as actions
        accessibilityHint="Tap for the time it was sent. Hold for more."
        accessibilityActions={[mine ? { name: 'unsend', label: 'Unsend this message' } : { name: 'report', label: 'Report this message' }]}
        onAccessibilityAction={() => onHold(message)}
        style={{
          maxWidth: '84%',
          backgroundColor: mine ? colors.highlighter : colors.card,
          borderWidth: 2,
          borderColor: colors.ink,
          borderRadius: 3,
          paddingHorizontal: 12,
          paddingVertical: 9,
          transform: [{ rotate: `${tilt(message.id + 'm', 0.9)}deg` }],
        }}
      >
        {message.track ? (
          <View
            style={{
              flexDirection: 'row',
              gap: 12,
              alignItems: 'center',
              paddingLeft: 6,
              paddingBottom: message.body ? 8 : 4,
              paddingTop: 2,
            }}
          >
            <Sleeve track={message.track} size={52} record={false} />
            <View style={{ flexShrink: 1 }}>
              <Txt variant="titleSm" numberOfLines={2}>
                {message.track.title}
              </Txt>
              <Txt variant="meta" tone="soft" numberOfLines={1}>
                {message.track.artist}
              </Txt>
            </View>
          </View>
        ) : null}
        {message.body ? <Txt variant="body">{message.body}</Txt> : null}
      </Pressable>
      {open || showTime ? (
        <Txt variant="meta" tone="faint" style={{ marginTop: 3, fontSize: 10, lineHeight: 13 }}>
          {open ? exactly(message.sentAt) : clock(message.sentAt)}
        </Txt>
      ) : null}
    </View>
  );
});

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const api = useApi();
  const slip = useSlip();
  const { data: session } = useSession();
  const { data: chat, loading } = useLive((a) => a.getChat(id), ['inbox', 'session'], [id]);
  usePulse(5_000);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [menu, setMenu] = useState(false);
  const [sure, setSure] = useState(false);
  const [held, setHeld] = useState<ChatMessage | null>(null);
  const hold = useCallback((m: ChatMessage) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setHeld(m);
  }, []);

  // Seeing it counts as reading it, and clears this chat's notifications (only this chat's) from the tray.
  const count = chat?.messages.length ?? -1;
  useEffect(() => {
    if (count < 0) return;
    api.markChatRead(id).catch(() => {});
    clearNotificationsFor(`/chat/${id}`).catch(() => {});
  }, [api, id, count]);
  useEffect(() => () => stopPreview(), []);

  // The list is drawn bottom-up, so newest first.
  const newestFirst = useMemo(() => (chat ? [...chat.messages].reverse() : []), [chat]);
  const meId = session?.me?.id;

  if (loading || !meId) return <Paper><SkeletonScreen kind="chat" /></Paper>;

  if (!chat) {
    return (
      <Paper>
        <View style={{ paddingTop: insets.top + 14, paddingHorizontal: 20 }}>
          <BackLink />
          <Card rotate={-1} style={{ marginTop: 24 }} innerStyle={{ padding: 18 }}>
            <Txt variant="title">This isn’t your conversation.</Txt>
            <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
              Either it doesn’t exist or it belongs to two other people. If you just switched accounts, that’ll be why.
            </Txt>
          </Card>
        </View>
      </Paper>
    );
  }

  const first = chat.other.name.split(' ')[0];

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setDraft('');
    try {
      await api.sendMessage(chat.id, text);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } catch (e) {
      setDraft(text); // give it back so nothing typed is lost
      slip(
        hitLimit(e)
          ? 'That’s a lot of messages very fast. Give it a minute; your message is still in the box.'
          : 'That didn’t send. Your message is still in the box.',
      );
    } finally {
      setSending(false);
    }
  };

  const remove = async () => {
    if (!sure) {
      setSure(true);
      setTimeout(() => setSure(false), 4000);
      return;
    }
    try {
      await api.deleteChat(chat.id);
      slip(`Chat deleted on your side. ${first} isn’t told and keeps their copy.`);
      if (router.canGoBack()) router.back();
      else router.replace('/inbox');
    } catch {
      setSure(false);
      slip('Couldn’t delete that. Try again.');
    }
  };

  const toggleMute = async () => {
    try {
      await api.setChatMuted(chat.id, !chat.muted);
      slip(
        chat.muted
          ? `Unmuted. You’ll hear when ${first} writes.`
          : `Muted. ${first}’s messages still arrive, just quietly. They aren’t told.`,
      );
    } catch {
      slip('That didn’t save. Try again.');
    }
  };

  return (
    <Paper>
      {/* keyboard-controller's version follows the keyboard frame by frame, including when you drag it down */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={{ flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          {/* who you're talking to */}
          <View
            style={{
              paddingTop: insets.top + 8,
              paddingHorizontal: 16,
              paddingBottom: 10,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
              borderBottomWidth: 2,
              borderBottomColor: colors.ink,
              backgroundColor: colors.card,
            }}
          >
            <BackLink label="inbox" onPress={() => (router.canGoBack() ? router.back() : router.replace('/inbox'))} />
            <Pressable
              onPress={() => {
                setMenu((open) => !open);
                setSure(false);
              }}
              accessibilityRole="button"
              accessibilityLabel="More options for this chat"
              accessibilityState={{ expanded: menu }}
              hitSlop={10}
              style={{ marginLeft: 14 }}
            >
              <Txt variant="small" tone="soft" style={{ textDecorationLine: 'underline' }}>
                {menu ? 'less' : 'more'}
              </Txt>
            </Pressable>
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/room/[id]',
                  params: { id: chat.other.id },
                })
              }
              accessibilityRole="button"
              accessibilityLabel={`Open ${chat.other.name}'s room`}
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: 10,
              }}
            >
              <Txt variant="titleSm" numberOfLines={1} style={{ flexShrink: 1 }}>
                {chat.other.name}
              </Txt>
              <PinBadge label={chat.other.badge} color={chat.other.badgeColor} size={34} rotate={tilt(chat.other.id, 9)} />
            </Pressable>
          </View>

          {menu ? (
            <View
              style={{
                paddingHorizontal: 16,
                paddingVertical: 12,
                borderBottomWidth: 2,
                borderBottomColor: colors.ink,
                backgroundColor: colors.paper,
              }}
            >
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {api.kind === 'server' ? (
                  <PosterButton label={chat.muted ? 'unmute' : 'mute'} kind="plain" small onPress={toggleMute} />
                ) : null}
                <PosterButton
                  label={sure ? 'tap again to delete' : 'delete chat'}
                  kind={sure ? 'primary' : 'plain'}
                  small
                  onPress={remove}
                />
                <PosterButton
                  label="block or report"
                  kind="plain"
                  small
                  onPress={() => {
                    setMenu(false);
                    router.push({
                      pathname: '/safety/[id]',
                      params: { id: chat.other.id, kind: 'chat', cid: chat.id },
                    });
                  }}
                />
              </View>
              <Txt variant="small" tone="soft" style={{ marginTop: 10 }}>
                Deleting clears it on your side only; {first} isn’t told. Hold a message to report it, or to unsend one of yours.
              </Txt>
            </View>
          ) : null}

          {newestFirst.length === 0 ? (
            <View style={{ flex: 1 }}>
              <Pinned chat={chat} meId={meId} />
              <View
                style={{
                  flex: 1,
                  justifyContent: 'flex-end',
                  paddingVertical: 24,
                  paddingHorizontal: 28,
                }}
              >
                <Txt variant="hand" tone="soft" center style={{ fontSize: 24, lineHeight: 26 }}>
                  you both said yes to a song. that’s further than most conversations get. say something to {first.toLowerCase()}.
                </Txt>
              </View>
            </View>
          ) : (
            <FlatList
              data={newestFirst}
              inverted
              keyExtractor={(m) => m.id}
              renderItem={({ item, index }) => {
                const newer = newestFirst[index - 1]; // drawn bottom-up, so the next message in time is the one before
                const showTime = !newer || newer.fromId !== item.fromId || newer.sentAt - item.sentAt > GROUP_MS;
                return <Bubble message={item} mine={item.fromId === meId} showTime={showTime} onHold={hold} />;
              }}
              // the song that started it is the first thing in the conversation, and scrolls away like the rest (inverted: the footer is the top)
              ListFooterComponent={
                <View style={{ marginHorizontal: -16 }}>
                  <Pinned chat={chat} meId={meId} />
                </View>
              }
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{
                paddingHorizontal: 16,
                paddingTop: 4,
                flexGrow: 1,
              }}
            />
          )}

          {/* composer */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-end',
              gap: 8,
              paddingHorizontal: 12,
              paddingTop: 10,
              paddingBottom: Math.max(insets.bottom, 10),
              borderTopWidth: 2,
              borderTopColor: colors.ink,
              backgroundColor: colors.card,
            }}
          >
            <PosterButton
              label="+ song"
              kind="plain"
              small
              accessibilityLabel={`Send ${first} another song`}
              onPress={() =>
                router.push({
                  pathname: '/send/[id]',
                  params: { id: chat.other.id },
                })
              }
            />
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder={`Say something to ${first}`}
              placeholderTextColor={colors.inkFaint}
              selectionColor={colors.tomato}
              multiline
              maxLength={1000}
              accessibilityLabel="Message"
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
            <PosterButton label="send" small disabled={!draft.trim() || sending} onPress={send} />
          </View>
        </View>
      </KeyboardAvoidingView>
      <Sheet
        spec={
          !held
            ? null
            : held.fromId === meId
              ? {
                  title: 'Take it back?',
                  note: `Unsending removes it for you and for ${first}. If they’ve already read it, well, they’ve read it.`,
                  actions: [
                    {
                      label: 'unsend',
                      loud: true,
                      onPress: () => api.unsendMessage(held.id).catch(() => slip('That didn’t unsend. Try again.')),
                    },
                  ],
                }
              : {
                  title: `${first} said…`,
                  note: `If this one crossed a line, report it. ${first} isn’t told who reported it, or that anyone did.`,
                  actions: [
                    {
                      label: 'report this message',
                      loud: true,
                      onPress: () =>
                        router.push({
                          pathname: '/safety/[id]',
                          params: {
                            id: chat.other.id,
                            kind: 'message',
                            cid: held.id,
                          },
                        }),
                    },
                  ],
                }
        }
        onClose={() => setHeld(null)}
      />
    </Paper>
  );
}
