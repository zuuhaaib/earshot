/** The second stop after signing up: link Last.fm, or skip it. It's the same card as on the You tab, and closes itself once linked. */
import React, { useEffect } from 'react';
import { ScrollView } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '@/data';
import { useLastfm } from '@/lastfm/sync';
import { BackLink, goBack } from '@/ui/Field';
import { LastfmCard } from '@/ui/LastfmCard';
import { Heading, Paper } from '@/ui/print';

export default function LinkLastfm() {
  const insets = useSafeAreaInsets();
  const { data: session } = useSession();
  const linked = useLastfm().status === 'on';

  useEffect(() => {
    if (linked) goBack();
  }, [linked]);

  return (
    <Paper>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingTop: insets.top + 14,
            paddingBottom: insets.bottom + 32,
            paddingHorizontal: 20,
            width: '100%',
            maxWidth: 560,
            alignSelf: 'center',
          }}
        >
          <BackLink label="skip for now" />
          <Heading style={{ marginTop: 18 }}>what you’re playing</Heading>
          {session?.me ? <LastfmCard userId={session.me.id} /> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Paper>
  );
}
