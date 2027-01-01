/** One tape: the playlist, a way to see what's on it, and what people said back. Or somebody asking for one, and the answers. */
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi, useLive, usePulse } from '@/data';
import { linkPlace, songsPage } from '@/data/tapes';
import { stopPreview } from '@/music';
import { colors, tilt } from '@/theme';
import { Cover } from '@/ui/Cover';
import { BackLink, goBack } from '@/ui/Field';
import { LikeHeart } from '@/ui/PostCard';
import { Card, Paper, PinBadge, PosterButton, Stamp, Txt } from '@/ui/print';
import { Sheet } from '@/ui/Sheet';
import { SkeletonRows } from '@/ui/Skeleton';
import { useSlip } from '@/ui/Slip';
import { ago } from '@/ui/SongPicker';
import { Composer, keyOf, Talk, type ReplyTo, type Where } from '@/ui/Talk';

export default function TapeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const api = useApi();
  const slip = useSlip();
  const { data, error } = useLive((a) => a.getTape(id), ['city'], [id]);
  usePulse(30_000, 30_000); // replies come in while you're reading
  const [replyTo, setReplyTo] = useState<ReplyTo | null>(null);
  const [doomed, setDoomed] = useState(false);
  useEffect(() => () => stopPreview(), []);
  const where: Where = { kind: 'tape', id };
  const tape = data?.tape;
  const songs = tape?.link ? songsPage(tape.link) : null;
  const gone = error instanceof Error && error.message === 'no-such-tape';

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
            {tape ? (
              <Card rotate={tilt(tape.id + 'tape', 0.8)} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Pressable
                    onPress={() => router.push({ pathname: '/room/[id]', params: { id: tape.person.id } })}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${tape.person.name}'s room`}
                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                  >
                    <PinBadge label={tape.person.badge} color={tape.person.badgeColor} size={34} rotate={tilt(tape.person.id, 9)} />
                    <View style={{ flex: 1 }}>
                      <Txt variant="titleSm" numberOfLines={1}>
                        {tape.mine ? 'You' : tape.person.name}
                      </Txt>
                      <Txt variant="meta" tone="soft">
                        {ago(tape.postedAt)}
                      </Txt>
                    </View>
                  </Pressable>
                  <LikeHeart post={tape} like={(on) => api.likeTape(tape.id, on)} />
                </View>
                {tape.asking ? (
                  <Stamp filled color={colors.teal} rotate={-3} style={{ alignSelf: 'flex-start', marginTop: 14 }}>
                    asking
                  </Stamp>
                ) : null}
                <Txt variant="title" accessibilityRole="header" style={{ fontSize: 23, lineHeight: 28, marginTop: 12 }}>
                  {tape.title}
                </Txt>
                {tape.note ? (
                  <Txt variant="body" style={{ marginTop: 6 }}>
                    {tape.note}
                  </Txt>
                ) : null}
                {tape.link ? (
                  <>
                    <Cover url={tape.cover} size={200} style={{ alignSelf: 'center', marginTop: 16 }} />
                    {songs ? (
                      <PosterButton
                        label="see the songs"
                        onPress={() => {
                          stopPreview();
                          WebBrowser.openBrowserAsync(songs).catch(() => slip('That didn’t open.'));
                        }}
                        style={{ marginTop: 18 }}
                      />
                    ) : null}
                    <PosterButton
                      label={`open in ${linkPlace(tape.link)}`}
                      kind={songs ? 'plain' : 'primary'}
                      onPress={() => void Linking.openURL(tape.link!).catch(() => slip('That link didn’t open.'))}
                      style={{ marginTop: songs ? 10 : 18 }}
                    />
                  </>
                ) : null}
                <Pressable
                  onPress={() => (tape.mine ? setDoomed(true) : router.push({ pathname: '/safety/[id]', params: { id: tape.person.id, kind: 'tape', cid: tape.id } }))}
                  accessibilityRole={tape.mine ? 'button' : 'link'}
                  accessibilityLabel={tape.mine ? 'Take this down' : 'Report this'}
                  hitSlop={12}
                  style={{ alignSelf: 'flex-start', marginTop: 14 }}
                >
                  <Txt variant="meta" tone="faint" style={{ textDecorationLine: 'underline' }}>
                    {tape.mine ? 'take it down' : 'report'}
                  </Txt>
                </Pressable>
              </Card>
            ) : error ? (
              <Card rotate={-0.6} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
                <Txt variant="title">{gone ? 'That one’s gone.' : 'That didn’t load.'}</Txt>
                <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
                  {gone ? 'It was taken down, and the replies went with it.' : 'Go back and try it again.'}
                </Txt>
              </Card>
            ) : (
              <SkeletonRows />
            )}
            {tape ? (
              <Talk where={where} count={tape.replies} empty={tape.asking ? 'nobody’s answered yet. got something for them?' : 'nobody’s said anything yet. go first.'} onReply={setReplyTo} />
            ) : null}
          </ScrollView>
          {tape ? (
            <Composer where={where} replyTo={replyTo && replyTo.where === keyOf(where) ? replyTo : null} onDone={() => setReplyTo(null)} />
          ) : (
            <View style={{ height: insets.bottom }} />
          )}
        </View>
      </KeyboardAvoidingView>
      <Sheet
        spec={
          doomed
            ? {
                title: 'Take it down?',
                note: 'The replies go with it. There’s no undo.',
                actions: [{ label: 'take it down', loud: true, onPress: () => api.removeTape(id).then(goBack, () => slip('Couldn’t take that down. Try again.')) }],
              }
            : null
        }
        onClose={() => setDoomed(false)}
      />
    </Paper>
  );
}
