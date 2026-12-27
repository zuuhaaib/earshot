/** The talk about next week's nominations, on its own page: comments with replies under each, and a box to say something. */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLive, usePulse } from '@/data';
import { timeLeft } from '@/data/brackets';
import { BackLink } from '@/ui/Field';
import { Heading, Paper } from '@/ui/print';
import { Composer, keyOf, Talk, type ReplyTo, type Where } from '@/ui/Talk';

export default function NominationTalk() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const insets = useSafeAreaInsets();
  const { data } = useLive((a) => a.getBrackets(), ['city'], []);
  usePulse(30_000, 30_000); // new comments come in while you're reading
  const [replyTo, setReplyTo] = useState<ReplyTo | null>(null);
  const where: Where = { kind: 'noms', id };
  const next = data?.next?.id === id ? data.next : null; // gone once nominations close and the bracket starts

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
            <Heading style={{ marginTop: 18 }} kicker={next ? `the nominations · close in ${timeLeft(next.startsAt)}` : 'the nominations'}>
              {next?.title ?? title ?? 'next week’s bracket'}
            </Heading>
            <Talk where={where} count={next?.talk ?? 0} empty="nobody’s said anything yet. make the case for yours." onReply={setReplyTo} />
          </ScrollView>
          <Composer where={where} replyTo={replyTo && replyTo.where === keyOf(where) ? replyTo : null} onDone={() => setReplyTo(null)} />
        </View>
      </KeyboardAvoidingView>
    </Paper>
  );
}
