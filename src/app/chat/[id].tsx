/**
 * A chat. It exists because someone accepted a song, and that song is taped to
 * the top of the conversation for as long as the conversation exists.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Linking, Pressable, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { clearNotificationsFor } from '@/backend/push';
import { useApi, useLive, usePulse, useSession, type Chat, type ChatMessage } from '@/data';
import { hitLimit } from '@/data/api';
import { splitLinks, type Link } from '@/data/chatLinks';
import { outboxFor, settle, useOutbox, type Outgoing } from '@/data/outbox';
import { stopPreview } from '@/music';
import { colors, fonts, tilt } from '@/theme';
import { myReactions } from '@/ui/myEmojis';
import { BackLink } from '@/ui/Field';
import { Card, Holdable, Paper, PinBadge, PosterButton, Tape, Txt } from '@/ui/print';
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

/** While you type, the other person is told at most this often. Their phone shows it until it hasn't heard for a bit longer. */
const TYPING_EVERY_MS = 3000;
const TYPING_SHOWN_MS = 6000;

/** A second tap within this long is a double tap; the first one waits it out before it counts. */
const DOUBLE_MS = 230;
/** A message's reactions with yours as you last left it (null: taken back), whether or not the server has caught up. */
const withMine = (m: ChatMessage, meId: string | undefined, mine: string | null | undefined) => {
  const there = m.reactions ?? [];
  if (mine === undefined || !meId) return there;
  if (!mine) return there.filter((r) => r.fromId !== meId);
  if (there.some((r) => r.fromId === meId)) return there.map((r) => (r.fromId === meId ? { ...r, emoji: mine } : r));
  return [...there, { fromId: meId, emoji: mine }];
};
const saying = (m: ChatMessage) => m.body ?? m.track?.title ?? '';

/**
 * Makes room under a bubble and takes it back, easing the bubbles below along with it. Not LayoutAnimation: the bubble's
 * own spring (Holdable) runs at the same moment and cuts that short, which made the bubbles jump.
 */
function Unfold({ open, height, children }: { open: boolean; height: number; children?: React.ReactNode }) {
  const at = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    at.set(withTiming(open ? 1 : 0, { duration: 200, easing: Easing.inOut(Easing.ease) }));
  }, [at, open]);
  const room = useAnimatedStyle(() => ({ height: at.get() * height, opacity: at.get() }));
  return (
    <Animated.View aria-hidden={!open} pointerEvents="none" style={room}>
      {children}
    </Animated.View>
  );
}

/** One dot of three, hopping a little after the one before it. */
function Dot({ beat, n }: { beat: SharedValue<number>; n: number }) {
  const hop = useAnimatedStyle(() => {
    const t = (beat.get() - n * 0.15 + 1) % 1; // where this dot is in its own turn
    const up = t < 0.4 ? Math.sin((t / 0.4) * Math.PI) : 0;
    return { opacity: 0.4 + up * 0.6, transform: [{ translateY: up * -5 }] };
  });
  return <Animated.View style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.ink }, hop]} />;
}

/** A message on its way: their bubble, with three dots hopping in it. */
function TypingBubble({ on, name }: { on: boolean; name: string }) {
  const beat = useSharedValue(0);
  useEffect(() => {
    if (!on) return;
    beat.set(0);
    beat.set(withRepeat(withTiming(1, { duration: 1200, easing: Easing.linear }), -1));
    return () => cancelAnimation(beat);
  }, [beat, on]);
  return (
    <Unfold open={on} height={50}>
      <View
        accessible
        accessibilityLabel={`${name} is typing`}
        accessibilityLiveRegion="polite"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'flex-start',
          gap: 5,
          height: 38,
          marginLeft: 16,
          marginTop: 2,
          paddingHorizontal: 14,
          backgroundColor: colors.card,
          borderWidth: 2,
          borderColor: colors.ink,
          borderRadius: 3,
          transform: [{ rotate: '-0.6deg' }],
        }}
      >
        {[0, 1, 2].map((n) => (
          <Dot key={n} beat={beat} n={n} />
        ))}
      </View>
    </Unfold>
  );
}

/** How far a finger moves before it's a swipe and not a tap, then how far the bubble follows before letting go replies. */
const SWIPE_FROM = 14;
const SWIPE_REPLIES = 48;

/** Swipe a message toward the middle (theirs right, yours left) to reply to it. Drag it back before letting go to change your mind. */
function Swipeable({ mine, enabled, onReply, children }: { mine: boolean; enabled: boolean; onReply: () => void; children: React.ReactNode }) {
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
      <View style={{ marginBottom: 4 }}>
        <Animated.View
          aria-hidden
          pointerEvents="none"
          style={[{ position: 'absolute', top: 0, bottom: 0, justifyContent: 'center' }, mine ? { right: 8 } : { left: 8 }, arrow]}
        >
          <Svg width={24} height={20} viewBox="0 0 24 20">
            <Path d="M9 2 L2 8.5 L9 15 M2.5 8.5 H14 C19 8.5 22 12 22 18" stroke={colors.tomato} strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </Animated.View>
        <Animated.View style={[{ alignItems: mine ? 'flex-end' : 'flex-start' }, slide]}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
}

const Bubble = React.memo(function Bubble({
  message,
  mine,
  showTime,
  quoted,
  quotedName,
  meId,
  justReacted,
  seed = message.id,
  onHold,
  onDoubleTap,
  onReply,
  onLink,
  out,
  onRetry,
  onDiscard,
}: {
  message: ChatMessage;
  mine: boolean;
  /** The message this one answers, if it's still in the chat, and whose it was. */
  quoted?: ChatMessage;
  quotedName?: string;
  meId: string;
  /** What you just reacted with, shown before the server answers. */
  justReacted?: string | null;
  /** The last of a run: the next message is someone else's, or a while later. */
  showTime: boolean;
  /** What its tilt is worked out from: the same before and after the server has it, so it doesn't twitch. */
  seed?: string;
  onHold: (message: ChatMessage) => void;
  onDoubleTap: (message: ChatMessage) => void;
  onReply: (message: ChatMessage) => void;
  onLink: (link: Link) => void;
  /** Set while it's on its way, or didn't get through. There's nothing to hold or react to yet. */
  out?: Outgoing;
  onRetry: (out: Outgoing) => void;
  onDiscard: (out: Outgoing) => void;
}) {
  const reactions = withMine(message, meId, justReacted);
  const said = useMemo(() => splitLinks(message.body ?? ''), [message.body]);
  const links = said.flatMap((p) => (p.link ? [p.link] : []));
  const [open, setOpen] = useState(false); // tapped: the exact day and time
  const { fontScale } = useWindowDimensions();
  const firstTap = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (firstTap.current && clearTimeout(firstTap.current)), []);
  const tap = () => {
    if (firstTap.current) {
      clearTimeout(firstTap.current);
      firstTap.current = null;
      onDoubleTap(message);
      return;
    }
    firstTap.current = setTimeout(() => {
      firstTap.current = null;
      setOpen((o) => !o);
    }, DOUBLE_MS);
  };
  return (
    <Swipeable mine={mine} enabled={!out} onReply={() => onReply(message)}>
      <Holdable
        rotate={tilt(seed + 'm', 0.9)}
        disabled={!!out}
        accessibilityState={{ busy: !!out && !out.failed }}
        onPress={tap}
        onLongPress={() => onHold(message)}
        // screen readers can't hold, or tap a link inside, so the same options are offered as actions
        accessibilityHint="Tap for the time it was sent. Hold to react, reply and more."
        accessibilityActions={[
          { name: 'react', label: 'React or reply to this message' },
          mine ? { name: 'unsend', label: 'Unsend this message' } : { name: 'report', label: 'Report this message' },
          ...links.map((l, i) => ({ name: `link${i}`, label: `Open the link to ${l.host}` })),
        ]}
        onAccessibilityAction={(e) => {
          const link = links.find((_, i) => e.nativeEvent.actionName === `link${i}`);
          if (link) onLink(link);
          else onHold(message);
        }}
        style={{
          maxWidth: '84%',
          backgroundColor: mine ? colors.highlighter : colors.card,
          borderWidth: 2,
          borderColor: colors.ink,
          borderRadius: 3,
          paddingHorizontal: 12,
          paddingVertical: 9,
          opacity: out ? 0.6 : 1,
        }}
      >
        {quoted ? (
          <View style={{ borderLeftWidth: 3, borderLeftColor: colors.tomato, paddingLeft: 8, marginBottom: 6 }}>
            <Txt variant="meta" tone="soft" numberOfLines={1}>
              {quotedName}
            </Txt>
            <Txt variant="small" tone="soft" numberOfLines={2}>
              {saying(quoted)}
            </Txt>
          </View>
        ) : null}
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
        {message.body ? (
          <Txt variant="body">
            {said.map(({ text, link }, i) =>
              link ? (
                <Text key={i} accessibilityRole="link" onPress={() => onLink(link)} onLongPress={out ? undefined : () => onHold(message)} style={{ textDecorationLine: 'underline' }}>
                  {text}
                </Text>
              ) : (
                text
              ),
            )}
          </Txt>
        ) : null}
      </Holdable>
      <Unfold open={reactions.length > 0} height={16}>
        {/* stuck over the bubble's bottom edge */}
        {reactions.length ? <View
          accessible
          accessibilityLabel={`Reactions: ${reactions.map((r) => r.emoji).join(' ')}`}
          style={{ flexDirection: 'row', gap: 3, marginTop: -8, marginHorizontal: 8, backgroundColor: colors.paper, borderWidth: 1.5, borderColor: colors.ink, borderRadius: 13, paddingHorizontal: 6 }}
        >
          {reactions.map((r) => (
            <Text key={r.fromId} allowFontScaling={false} style={{ fontSize: 14, lineHeight: 21 }}>
              {r.emoji}
            </Text>
          ))}
        </View> : null}
      </Unfold>
      {out?.failed ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 6, marginBottom: 4 }}>
          <Txt variant="meta" tone="accent" accessibilityLiveRegion="polite">
            didn’t send
          </Txt>
          {[
            { label: 'try again', onPress: () => onRetry(out) },
            { label: 'delete', onPress: () => onDiscard(out) },
          ].map((a) => (
            <Pressable key={a.label} onPress={a.onPress} accessibilityRole="button" accessibilityLabel={`${a.label}: ${out.body}`} hitSlop={12}>
              <Txt variant="small" tone="soft" style={{ textDecorationLine: 'underline' }}>
                {a.label}
              </Txt>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Unfold open={(open || showTime) && !out?.failed} height={11 + 13 * fontScale}>
        {/* when it's folding away it keeps what it said */}
        <Txt variant="meta" tone="faint" numberOfLines={1} style={{ marginTop: 3, fontSize: 10, lineHeight: 13 }}>
          {open || !showTime ? exactly(message.sentAt) : clock(message.sentAt)}
        </Txt>
      </Unfold>
    </Swipeable>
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
  const [menu, setMenu] = useState(false);
  const [sure, setSure] = useState(false);
  const [held, setHeld] = useState<ChatMessage | null>(null);
  const hold = useCallback((m: ChatMessage) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setHeld(m);
  }, []);
  const [leaving, setLeaving] = useState<Link | null>(null); // a link to somewhere we don't know, waiting on "are you sure?"
  const go = useCallback((link: Link) => void Linking.openURL(link.url).catch(() => slip('That link didn’t open.')), [slip]);
  const openLink = useCallback((link: Link) => (link.known ? go(link) : setLeaving(link)), [go]);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const replyTo = useCallback((m: ChatMessage) => {
    setReplyingTo(m);
    input.current?.focus();
  }, []);

  // Seeing it counts as reading it, and clears this chat's notifications (only this chat's) from the tray.
  const count = chat?.messages.length ?? -1;
  useEffect(() => {
    if (count < 0) return;
    api.markChatRead(id).catch(() => {});
    clearNotificationsFor(`/chat/${id}`).catch(() => {});
  }, [api, id, count]);
  useEffect(() => () => stopPreview(), []);

  const toldTyping = useRef(0);
  const type = (text: string) => {
    setDraft(text);
    if (!text.trim() || Date.now() - toldTyping.current < TYPING_EVERY_MS) return;
    toldTyping.current = Date.now();
    api.sayTyping(id);
  };
  const [typing, setTyping] = useState(false);
  const lastFromThem = chat?.messages.findLast((m) => m.fromId === chat.other.id)?.id;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = api.onTyping(id, () => {
      setTyping(true);
      clearTimeout(timer);
      timer = setTimeout(() => setTyping(false), TYPING_SHOWN_MS);
    });
    return () => {
      stop();
      clearTimeout(timer);
      setTyping(false); // another chat, or what they were typing just arrived
    };
  }, [api, id, lastFromThem]);

  const byId = useMemo(() => new Map(chat?.messages.map((m) => [m.id, m])), [chat]);
  const meId = session?.me?.id;

  // What you've just sent shows at once, until the server's copy takes its place.
  const outbox = useMemo(() => outboxFor(api, meId ?? '', id), [api, meId, id]);
  const box = useOutbox(outbox);
  useEffect(() => {
    if (chat) outbox.settle(chat.messages);
  }, [outbox, chat]);
  // settled again here, so the two copies are never on screen together while the effect above catches up
  const waiting = useMemo(() => settle(box, chat?.messages ?? []), [box, chat]);
  const outgoing = useMemo(() => new Map(waiting.map((o) => [o.key, o])), [waiting]);
  // The list is drawn bottom-up, so newest first.
  const newestFirst = useMemo(
    () =>
      [
        ...(chat?.messages ?? []),
        ...waiting.map((o): ChatMessage => ({ id: o.key, fromId: meId ?? '', body: o.body, track: null, sentAt: o.sentAt, replyTo: o.replyTo })),
      ].reverse(),
    [chat, waiting, meId],
  );
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  const notSent = useCallback(
    (e: unknown) => {
      if (hitLimit(e)) slip('That’s a lot of messages very fast. Give it a minute, then try again.');
      else if (e instanceof Error && e.message === 'too-many-links') slip('That’s a lot of links. Give it a while before you send another.');
      // in the chat, the bubble itself says so
      else if (!here.current) slip('A message didn’t send. It’s waiting in the chat.');
    },
    [slip],
  );
  const retry = useCallback((o: Outgoing) => void outbox.retry(o).catch(notSent), [outbox, notSent]);
  const discard = useCallback((o: Outgoing) => outbox.discard(o.key), [outbox]);

  const [justReacted, setJustReacted] = useState<Record<string, string | null>>({});
  const saving = useRef(Promise.resolve()); // one at a time, so quick changes of mind land in order
  const myEmoji = useCallback((m: ChatMessage) => withMine(m, meId, justReacted[m.id]).find((r) => r.fromId === meId)?.emoji, [justReacted, meId]);
  /** Leaves your reaction, or takes it back if it's the one already there. Shows at once and saves behind it. */
  const react = useCallback(
    (m: ChatMessage, emoji: string) => {
      const now = emoji === myEmoji(m) ? null : emoji;
      setJustReacted((j) => ({ ...j, [m.id]: now }));
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      saving.current = saving.current
        .then(() => api.reactToMessage(m.id, now))
        .catch(() => {
          setJustReacted(({ [m.id]: _, ...rest }) => rest); // back to what the server has
          slip('That reaction didn’t go through. Try again.');
        });
    },
    [api, myEmoji, slip],
  );
  const doubleTap = useCallback((m: ChatMessage) => react(m, myReactions()[0]), [react]);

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
  const emojis = held
    ? { picked: myEmoji(held), onPick: (e: string) => react(held, e) }
    : undefined;
  const reply = {
    label: 'reply',
    onPress: () => {
      setReplyingTo(held);
      setTimeout(() => input.current?.focus(), 350); // once the sheet has gone: the keyboard won't open under it
    },
  };

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    toldTyping.current = 0; // the next message is news straight away
    setReplyingTo(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    outbox.send(text, replyingTo?.id).catch(notSent);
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
                Deleting clears it on your side only; {first} isn’t told. Double tap a message to react, or swipe it to reply. Hold one to pick an emoji or report it, or to unsend one of yours.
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
              keyExtractor={(m) => m.clientId ?? m.id}
              renderItem={({ item, index }) => {
                const newer = newestFirst[index - 1]; // drawn bottom-up, so the next message in time is the one before
                const showTime = !newer || newer.fromId !== item.fromId || newer.sentAt - item.sentAt > GROUP_MS;
                const quoted = item.replyTo ? byId.get(item.replyTo) : undefined;
                return (
                  <Bubble
                    message={item}
                    mine={item.fromId === meId}
                    showTime={showTime}
                    quoted={quoted}
                    quotedName={quoted && (quoted.fromId === meId ? 'you' : first)}
                    meId={meId}
                    justReacted={justReacted[item.id]}
                    seed={item.clientId ?? undefined}
                    out={outgoing.get(item.id)}
                    onRetry={retry}
                    onDiscard={discard}
                    onHold={hold}
                    onDoubleTap={doubleTap}
                    onReply={replyTo}
                    onLink={openLink}
                  />
                );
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

          <TypingBubble on={typing} name={first} />

          {replyingTo ? (
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 8, borderTopWidth: 2, borderTopColor: colors.ink, backgroundColor: colors.paper }}
            >
              <View style={{ flex: 1, borderLeftWidth: 3, borderLeftColor: colors.tomato, paddingLeft: 8 }}>
                <Txt variant="meta" tone="soft" numberOfLines={1}>
                  {replyingTo.fromId === meId ? 'replying to yourself' : `replying to ${first}`}
                </Txt>
                <Txt variant="small" numberOfLines={1}>
                  {saying(replyingTo)}
                </Txt>
              </View>
              <Pressable onPress={() => setReplyingTo(null)} accessibilityRole="button" accessibilityLabel="Stop replying" hitSlop={12}>
                <Txt variant="small" tone="soft" style={{ textDecorationLine: 'underline' }}>
                  cancel
                </Txt>
              </Pressable>
            </View>
          ) : null}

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
              ref={input}
              value={draft}
              onChangeText={type}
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
            <PosterButton label="send" small disabled={!draft.trim()} onPress={send} />
          </View>
        </View>
      </KeyboardAvoidingView>
      <Sheet
        spec={
          leaving && {
            title: `Open ${leaving.host}?`,
            note: 'This goes outside earshot, to a site we don’t know. Don’t type a password there unless you trust it.',
            actions: [{ label: 'open it', onPress: () => go(leaving) }],
          }
        }
        onClose={() => setLeaving(null)}
      />
      <Sheet
        spec={
          !held
            ? null
            : held.fromId === meId
              ? {
                  emojis,
                  title: 'Your message',
                  note: `Unsending removes it for you and for ${first}. If they’ve already read it, well, they’ve read it.`,
                  actions: [
                    reply,
                    {
                      label: 'unsend',
                      loud: true,
                      onPress: () => api.unsendMessage(held.id).catch(() => slip('That didn’t unsend. Try again.')),
                    },
                  ],
                }
              : {
                  emojis,
                  title: `${first} said…`,
                  note: `If this one crossed a line, report it. ${first} isn’t told who reported it, or that anyone did.`,
                  actions: [
                    reply,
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
