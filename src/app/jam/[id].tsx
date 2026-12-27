/**
 * A jam: the host's Spotify Jam link to join, what they have on (while they're on air) with a way to play it yourself,
 * who's here, and the chat. Being on this screen counts you as here; that's how a jam knows it's still going.
 */
import React, { useCallback, useRef, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi, useLive, type JamMessage } from '@/data';
import { hitLimit } from '@/data/api';
import { splitLinks, type Link } from '@/data/chatLinks';
import { listenLinks } from '@/data/jams';
import { colors, fonts, tilt } from '@/theme';
import { BackLink } from '@/ui/Field';
import { Card, Heading, Paper, PinBadge, PosterButton, Txt } from '@/ui/print';
import { leavingSheet, Sheet, type SheetSpec } from '@/ui/Sheet';
import { SkeletonRows } from '@/ui/Skeleton';
import { Sleeve } from '@/ui/Sleeve';
import { useSlip } from '@/ui/Slip';
import { Swipeable } from '@/ui/Swipeable';
import { ago } from '@/ui/SongPicker';

const GONE: Record<string, [string, string]> = {
  'jam-over': ['This jam’s over.', 'The host ended it, or everyone wandered off.'],
  removed: ['You’re out of this one.', 'The host took you out of this jam.'],
  'jam-full': ['This jam’s full.', '30 people are in already. Keep this open and you’ll get in when a spot frees up, or start a jam of your own.'],
  'no-such-jam': ['This jam’s gone.', 'It may never have existed.'],
};
const open = (url: string) => Linking.openURL(url).catch(() => {});

const firstName = (m: { mine: boolean; person: { name: string } }) => (m.mine ? 'you' : m.person.name.split(' ')[0].toLowerCase());
const openRoom = (personId: string) => router.push({ pathname: '/room/[id]', params: { id: personId } });

/** One message. Drawn again only when it changes, or `line` (who, and how long ago) does. */
const Said = React.memo(function Said({
  message: m,
  line,
  onReply,
  onHold,
  onLink,
}: {
  message: JamMessage;
  line: string;
  onReply: (m: JamMessage) => void;
  onHold: (m: JamMessage) => void;
  onLink: (link: Link) => void;
}) {
  const said = splitLinks(m.body);
  const links = said.flatMap((p) => (p.link ? [p.link] : []));
  return (
    <Swipeable mine={false} enabled stretch onReply={() => onReply(m)}>
      <Pressable
        onLongPress={() => onHold(m)}
        accessibilityHint={m.mine ? 'Swipe right or hold to reply' : 'Swipe right or hold to reply or report'}
        // screen readers can't tap a link inside the message
        accessibilityActions={links.map((l, i) => ({ name: `link${i}`, label: `Open the link to ${l.host}` }))}
        onAccessibilityAction={(e) => {
          const link = links.find((_, i) => e.nativeEvent.actionName === `link${i}`);
          if (link) onLink(link);
        }}
        style={{ flexDirection: 'row', gap: 8, paddingVertical: 7 }}
      >
        <Pressable onPress={() => openRoom(m.person.id)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${m.person.name}. Open their room`}>
          <PinBadge label={m.person.badge} color={m.person.badgeColor} size={26} rotate={tilt(m.person.id, 9)} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Txt variant="meta" tone="soft">
            {line}
          </Txt>
          {m.replyTo ? (
            <View style={{ borderLeftWidth: 3, borderLeftColor: colors.tomato, paddingLeft: 8, marginVertical: 3 }}>
              <Txt variant="meta" tone="soft" numberOfLines={1}>
                {firstName(m.replyTo)}
              </Txt>
              <Txt variant="small" tone="soft" numberOfLines={2}>
                {m.replyTo.body}
              </Txt>
            </View>
          ) : null}
          <Txt variant="body">
            {said.map(({ text, link }, i) =>
              link ? (
                <Text key={i} accessibilityRole="link" onPress={() => onLink(link)} onLongPress={() => onHold(m)} style={{ textDecorationLine: 'underline' }}>
                  {text}
                </Text>
              ) : (
                text
              ),
            )}
          </Txt>
        </View>
      </Pressable>
    </Swipeable>
  );
});

/** The box you type in, on its own so a letter typed doesn't redraw the room. `onSay` answers whether it went. */
function SayBox({ onSay }: { onSay: (text: string) => Promise<boolean> }) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    if (await onSay(text)) setDraft('');
    setSending(false);
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
      <TextInput
        value={draft}
        onChangeText={setDraft}
        placeholder="Say something to the room"
        placeholderTextColor={colors.inkFaint}
        selectionColor={colors.tomato}
        multiline
        maxLength={500}
        accessibilityLabel="Your message to the jam"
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
  );
}

export default function JamRoom() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const api = useApi();
  const slip = useSlip();
  const left = useRef(false); // after leaving, don't walk back in while the screen slides away
  const { data: jam, error, reload } = useLive((a) => (left.current ? new Promise<never>(() => {}) : a.getJam(id)), ['jam'], [id]);
  // asking again now and then keeps you counted as here, and catches anything a missed notice didn't
  useFocusEffect(
    useCallback(() => {
      const t = setInterval(reload, 20_000);
      return () => clearInterval(t);
    }, [reload]),
  );
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [showHere, setShowHere] = useState(false);
  const [replyingTo, setReplyingTo] = useState<JamMessage | null>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // once the join card is scrolled out of sight (the chat opens at the bottom), a copy of the button sits over the box
  const linkEnd = useRef(0);
  const viewH = useRef(0);
  const contentH = useRef(0);
  const [linkGone, setLinkGone] = useState(false);
  const atEnd = useRef(true); // new messages only bring the chat down with them if that's where you were

  const openLink = useCallback(
    (link: Link) => {
      const go = (l: Link) => void Linking.openURL(l.url).catch(() => slip('That link didn’t open.'));
      if (link.known) go(link);
      else setSheet(leavingSheet(link, go));
    },
    [slip],
  );

  const say = async (text: string) => {
    try {
      await api.sayInJam(id, text, replyingTo?.id);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      atEnd.current = true; // your own you want to see
      scroll.current?.scrollToEnd({ animated: false });
      setReplyingTo(null);
      return true;
    } catch (e) {
      slip(hitLimit(e) ? 'Slow down a little. It’s still in the box.' : 'That didn’t send. It’s still in the box.');
      return false;
    }
  };
  const mine = jam?.mine;
  const hold = useCallback((m: JamMessage) => {
    Haptics.selectionAsync().catch(() => {});
    const first = m.person.name.split(' ')[0];
    const reply = { label: 'reply', onPress: () => setReplyingTo(m) };
    if (m.mine) return setSheet({ title: 'Your message', actions: [reply] });
    setSheet({
      title: m.person.name,
      actions: [
        reply,
        { label: 'report', onPress: () => router.push({ pathname: '/safety/[id]', params: { id: m.person.id, kind: 'jam', cid: m.id } }) },
        ...(mine
          ? [{ label: `take ${first} out of the jam`, loud: true, onPress: () => api.removeFromJam(id, m.person.id).then(() => slip(`${first}’s out.`), () => slip('That didn’t work. Try again.')) }]
          : []),
      ],
    });
  }, [api, id, mine, slip]);
  const end = () =>
    setSheet({
      title: 'End this jam?',
      note: 'The room closes for everyone. Your Spotify Jam keeps going until you end it there.',
      actions: [{ label: 'end it', loud: true, onPress: () => api.endJam(id).then(() => router.back(), () => slip('That didn’t work. Try again.')) }],
    });

  const leave = () => {
    left.current = true;
    api.leaveJam(id).catch(() => {});
    router.back();
  };

  const gone = !jam && error ? (GONE[error.message] ?? ['Couldn’t open this jam.', 'Pull back and try again.']) : null;
  const playing = jam?.playing;

  return (
    <Paper>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={{ flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          <ScrollView
            ref={scroll}
            onLayout={(e) => {
              viewH.current = e.nativeEvent.layout.height;
              if (atEnd.current) scroll.current?.scrollToEnd({ animated: false }); // the keyboard or the join button took some of the room
            }}
            onContentSizeChange={(_, h) => {
              contentH.current = h;
              if (!atEnd.current) return;
              scroll.current?.scrollToEnd({ animated: false });
              setLinkGone(h - viewH.current > linkEnd.current);
            }}
            onScroll={({ nativeEvent: { contentOffset, layoutMeasurement } }) => {
              atEnd.current = contentOffset.y + layoutMeasurement.height > contentH.current - 60;
              setLinkGone(contentOffset.y > linkEnd.current);
            }}
            scrollEventThrottle={100}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: 24, paddingHorizontal: 20 }}
          >
            <BackLink />
            {gone ? (
              <Card rotate={-0.6} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
                <Txt variant="title">{gone[0]}</Txt>
                <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
                  {gone[1]}
                </Txt>
                {error?.message === 'jam-full' ? <PosterButton label="start a jam" kind="plain" small onPress={() => router.replace('/start-jam')} style={{ marginTop: 12 }} /> : null}
              </Card>
            ) : !jam ? (
              <View style={{ marginTop: 18 }}>
                <SkeletonRows n={4} round />
              </View>
            ) : (
              <>
                <Heading style={{ marginTop: 18 }} kicker={jam.mine ? 'your jam' : `${jam.host.name.split(' ')[0].toLowerCase()}’s jam`}>
                  {jam.name}
                </Heading>

                <View onLayout={(e) => (linkEnd.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height)}>
                  <Card rotate={-0.8} fill={colors.tomato} innerStyle={{ padding: 14 }}>
                    <PosterButton label="join the jam on Spotify" kind="plain" onPress={() => open(jam.link)} />
                    <Txt variant="small" color={colors.card} style={{ marginTop: 8 }}>
                      Spotify Premium lets you hear it in sync with everyone. Anyone can talk here.
                    </Txt>
                  </Card>
                </View>

                {playing ? (
                  <Card rotate={0.6} style={{ marginTop: 16 }} innerStyle={{ padding: 12 }}>
                    <Txt variant="label" tone="accent">
                      on now
                    </Txt>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
                      <Sleeve track={playing} size={56} />
                      <View style={{ flex: 1 }}>
                        <Txt variant="titleSm" numberOfLines={2}>
                          {playing.title}
                        </Txt>
                        <Txt variant="bodyItalic" numberOfLines={1}>
                          {playing.artist}
                        </Txt>
                      </View>
                    </View>
                    <Txt variant="meta" tone="soft" style={{ marginTop: 10 }}>
                      not on Spotify? play it yourself:
                    </Txt>
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                      <PosterButton label="Apple Music" kind="plain" small style={{ flex: 1 }} onPress={() => open(listenLinks(playing).apple)} />
                      <PosterButton label="Spotify" kind="plain" small style={{ flex: 1 }} onPress={() => open(listenLinks(playing).spotify)} />
                    </View>
                  </Card>
                ) : null}

                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 18, gap: 4 }}>
                  <Pressable
                    onPress={() => setShowHere(true)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`${jam.here.length} here. See who`}
                    style={{ flexDirection: 'row', alignItems: 'center' }}
                  >
                    {jam.here.slice(0, 10).map((p, i) => (
                      <View key={p.id} style={{ marginLeft: i ? -8 : 0 }}>
                        <PinBadge label={p.badge} color={p.badgeColor} size={28} rotate={tilt(p.id, 9)} />
                      </View>
                    ))}
                    <Txt variant="meta" tone="soft" style={{ marginLeft: 8, textDecorationLine: 'underline' }}>{`${jam.here.length} here`}</Txt>
                  </Pressable>
                  <View style={{ flex: 1 }} />
                  <Pressable onPress={jam.mine ? end : leave} hitSlop={10} accessibilityRole="button">
                    <Txt variant="meta" style={{ textDecorationLine: 'underline' }}>
                      {jam.mine ? 'end the jam' : 'leave the jam'}
                    </Txt>
                  </Pressable>
                </View>

                <View style={{ marginTop: 14 }}>
                  {jam.messages.length ? (
                    jam.messages.map((m) => (
                      <Said
                        key={m.id}
                        message={m}
                        line={`${firstName(m)}${m.person.id === jam.host.id ? ' · host' : ''} · ${ago(m.at)}`}
                        onReply={setReplyingTo}
                        onHold={hold}
                        onLink={openLink}
                      />
                    ))
                  ) : (
                    <Txt variant="hand" tone="soft" style={{ marginTop: 6 }}>
                      quiet so far. say what you think of this one.
                    </Txt>
                  )}
                </View>
              </>
            )}
          </ScrollView>
          {jam ? (
            <View style={{ borderTopWidth: 2, borderTopColor: colors.ink, backgroundColor: colors.card, paddingHorizontal: 12, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 10) }}>
              {linkGone ? <PosterButton label="join the jam on Spotify" small onPress={() => open(jam.link)} style={{ marginBottom: 10 }} /> : null}
              {replyingTo ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                  <View style={{ flex: 1, borderLeftWidth: 3, borderLeftColor: colors.tomato, paddingLeft: 8 }}>
                    <Txt variant="meta" tone="soft" numberOfLines={1}>
                      {replyingTo.mine ? 'replying to yourself' : `replying to ${firstName(replyingTo)}`}
                    </Txt>
                    <Txt variant="small" numberOfLines={1}>
                      {replyingTo.body}
                    </Txt>
                  </View>
                  <Pressable onPress={() => setReplyingTo(null)} accessibilityRole="button" accessibilityLabel="Stop replying" hitSlop={12}>
                    <Txt variant="small" tone="soft" style={{ textDecorationLine: 'underline' }}>
                      cancel
                    </Txt>
                  </Pressable>
                </View>
              ) : null}
              <SayBox onSay={say} />
            </View>
          ) : (
            <View style={{ height: insets.bottom }} />
          )}
        </View>
      </KeyboardAvoidingView>
      <Sheet spec={sheet} onClose={() => setSheet(null)} />
      <Modal visible={showHere && !!jam} transparent animationType="fade" onRequestClose={() => setShowHere(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.22)' }} onPress={() => setShowHere(false)} accessibilityLabel="Close" accessibilityRole="button" />
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 14, right: 14, bottom: insets.bottom + 14, top: insets.top + 60, justifyContent: 'flex-end' }}>
          <Card rotate={-0.6} style={{ width: '100%', maxWidth: 520, alignSelf: 'center', flexShrink: 1 }} innerStyle={{ padding: 18, paddingTop: 22, flexShrink: 1 }}>
            <Txt variant="title" accessibilityRole="header">{`${jam?.here.length ?? 0} here`}</Txt>
            <ScrollView style={{ marginTop: 10, flexShrink: 1 }}>
              {jam?.here.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => {
                    setShowHere(false);
                    openRoom(p.id);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${p.name}${p.id === jam.host.id ? ', host' : ''}. Open their room`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingRight: 14 }}
                >
                  <PinBadge label={p.badge} color={p.badgeColor} size={32} rotate={tilt(p.id, 9)} />
                  <Txt variant="titleSm" numberOfLines={1} style={{ flex: 1 }}>
                    {p.name}
                  </Txt>
                  {p.id === jam.host.id ? (
                    <Txt variant="label" tone="accent">
                      host
                    </Txt>
                  ) : null}
                </Pressable>
              ))}
            </ScrollView>
            <Pressable onPress={() => setShowHere(false)} hitSlop={10} accessibilityRole="button" style={{ alignSelf: 'center', marginTop: 10 }}>
              <Txt variant="meta" style={{ textDecorationLine: 'underline' }}>
                close
              </Txt>
            </Pressable>
          </Card>
        </View>
      </Modal>
    </Paper>
  );
}
