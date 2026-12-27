/** The comments under a city post: the post at the top, comments with replies under each, and a box to say something. */
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLive, usePulse } from '@/data';
import { cityOf } from '@/data/places';
import { colors, tilt } from '@/theme';
import { BackLink } from '@/ui/Field';
import { Card, Paper, PinBadge, Tape, Txt } from '@/ui/print';
import { SkeletonRows } from '@/ui/Skeleton';
import { Sleeve } from '@/ui/Sleeve';
import { ago } from '@/ui/SongPicker';
import { Composer, keyOf, Talk, type ReplyTo, type Where } from '@/ui/Talk';

export default function PostComments() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { data, error } = useLive((a) => a.getPostTalk(id), ['city'], [id]);
  usePulse(30_000, 30_000); // new comments come in while you're reading
  const [replyTo, setReplyTo] = useState<ReplyTo | null>(null);
  const where: Where = { kind: 'post', id };
  const post = data?.post;
  const count = data ? data.comments.reduce((n, c) => n + 1 + c.replies.length, 0) : 0;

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
            {post ? (
              <Card rotate={tilt(post.id + 'post', 1.2)} style={{ marginTop: 18 }} innerStyle={{ padding: 14 }}>
                <Pressable
                  onPress={() => router.push({ pathname: '/room/[id]', params: { id: post.person.id } })}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${post.person.name}'s room`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
                >
                  <PinBadge label={post.person.badge} color={post.person.badgeColor} size={34} rotate={tilt(post.person.id, 9)} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="titleSm" numberOfLines={1}>
                      {post.mine ? 'You' : post.person.name}
                    </Txt>
                    <Txt variant="meta" tone="soft">
                      {`posted to ${cityOf(post.city)} · ${ago(post.postedAt).replace(/ /g, ' ')}`}
                    </Txt>
                  </View>
                </Pressable>
                <View style={{ marginTop: 14, marginHorizontal: 2 }}>
                  <View style={{ backgroundColor: colors.highlighter, paddingHorizontal: 12, paddingTop: 13, paddingBottom: 9, transform: [{ rotate: `${tilt(post.id + 'n', 0.9)}deg` }] }}>
                    <Txt variant="hand">{post.note}</Txt>
                  </View>
                  <Tape rotate={-5} width={56} style={{ top: -9, left: '12%' }} />
                </View>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 14, alignItems: 'center' }}>
                  <Sleeve track={post.track} size={56} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="titleSm" numberOfLines={2}>
                      {post.track.title}
                    </Txt>
                    <Txt variant="bodyItalic" numberOfLines={1}>
                      {post.track.artist}
                    </Txt>
                  </View>
                </View>
              </Card>
            ) : error ? (
              <Card rotate={-0.6} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
                <Txt variant="title">That post’s gone.</Txt>
                <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
                  It was taken down, and the comments went with it.
                </Txt>
              </Card>
            ) : (
              <View style={{ marginTop: 18 }}>
                <SkeletonRows />
              </View>
            )}
            {post ? <Talk where={where} count={count} empty="nobody’s said anything yet. go first." onReply={setReplyTo} /> : null}
          </ScrollView>
          {post ? (
            <Composer where={where} replyTo={replyTo && replyTo.where === keyOf(where) ? replyTo : null} onDone={() => setReplyTo(null)} />
          ) : (
            <View style={{ height: insets.bottom }} />
          )}
        </View>
      </KeyboardAvoidingView>
    </Paper>
  );
}
