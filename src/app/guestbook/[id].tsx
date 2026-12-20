/** A guestbook note and the talk under it: anyone who can see the room reads it; the room's owner and the signer talk. */
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLive, usePulse } from '@/data';
import { tilt } from '@/theme';
import { BackLink } from '@/ui/Field';
import { Card, Paper, PinBadge, Txt } from '@/ui/print';
import { SkeletonRows } from '@/ui/Skeleton';
import { Sleeve } from '@/ui/Sleeve';
import { ago } from '@/ui/SongPicker';
import { Composer, keyOf, Talk, type ReplyTo, type Where } from '@/ui/Talk';

export default function GuestbookTalk() {
  // id: whose room; from: who signed it
  const { id, from } = useLocalSearchParams<{ id: string; from: string }>();
  const insets = useSafeAreaInsets();
  const { data, error } = useLive((a) => a.getGuestbookTalk(id, from), ['room'], [id, from]);
  usePulse(30_000);
  const [replyTo, setReplyTo] = useState<ReplyTo | null>(null);
  const where: Where = { kind: 'guestbook', id: `${id} ${from}` };
  const entry = data?.entry;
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
            {entry ? (
              <Card rotate={tilt(id + from + 'gb', 2)} shadow={4} style={{ marginTop: 18 }} innerStyle={{ padding: 14 }}>
                <Pressable
                  onPress={() => router.push({ pathname: '/room/[id]', params: { id: entry.person.id } })}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${entry.person.name}'s room`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
                >
                  <PinBadge label={entry.person.badge} color={entry.person.badgeColor} size={34} rotate={tilt(entry.person.id, 9)} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="titleSm" numberOfLines={1}>
                      {entry.person.name}
                    </Txt>
                    <Txt variant="meta" tone="soft" numberOfLines={1}>
                      {`in ${entry.owner.name.split(' ')[0]}’s guestbook · ${ago(entry.at)}`}
                    </Txt>
                  </View>
                </Pressable>
                <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 14 }}>
                  <Sleeve track={entry.track} size={58} record={false} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="titleSm" numberOfLines={2}>
                      {entry.track.title}
                    </Txt>
                    <Txt variant="meta" tone="soft" numberOfLines={1}>
                      {entry.track.artist}
                    </Txt>
                  </View>
                </View>
                <Txt variant="hand" style={{ marginTop: 10 }}>
                  {entry.why}
                </Txt>
              </Card>
            ) : error ? (
              <Card rotate={-0.6} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
                <Txt variant="title">That note’s gone.</Txt>
                <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
                  It was taken back or signed over, and what was said under it went too.
                </Txt>
              </Card>
            ) : (
              <View style={{ marginTop: 18 }}>
                <SkeletonRows />
              </View>
            )}
            {entry ? (
              <Talk
                where={where}
                count={count}
                empty={data.canTalk ? 'nothing said yet. go first.' : 'nothing said under this one yet.'}
                onReply={data.canTalk ? setReplyTo : undefined}
              />
            ) : null}
          </ScrollView>
          {entry && data.canTalk ? (
            <Composer where={where} replyTo={replyTo && replyTo.where === keyOf(where) ? replyTo : null} onDone={() => setReplyTo(null)} />
          ) : (
            <View style={{ height: insets.bottom }} />
          )}
        </View>
      </KeyboardAvoidingView>
    </Paper>
  );
}
