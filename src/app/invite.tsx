/**
 * While earshot is invite-only, a new account lands here until an invite code works.
 * Without a code: ask a friend, everyone gets three.
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { logOut as logOutOfBackend } from '@/backend/accounts';
import { useApi, useSession } from '@/data';
import { colors } from '@/theme';
import { Field } from '@/ui/Field';
import { Card, Heading, InkLink, Paper, PosterButton, Txt } from '@/ui/print';
import { useSlip } from '@/ui/Slip';

const WORDS = {
  'bad-code': 'That code didn’t work. It may be mistyped, or already used.',
  'too-many': 'That’s a lot of codes for one hour. Try again in a bit.',
} as const;

export default function InviteScreen() {
  const insets = useSafeAreaInsets();
  const api = useApi();
  const slip = useSlip();
  const { code: fromLink } = useLocalSearchParams<{ code?: string }>();
  const { data: session } = useSession();
  const [code, setCode] = useState(fromLink ?? '');
  // A link tapped while this screen is already open (app in the background) brings a new code: fill it in too.
  const [linked, setLinked] = useState(fromLink);
  if (fromLink !== linked) {
    setLinked(fromLink);
    if (fromLink) setCode(fromLink);
  }
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const redeem = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const result = await api.redeemInvite(code);
      if (result === 'ok') {
        slip('You’re in. Welcome to earshot.');
        router.replace('/');
      } else setProblem(WORDS[result]);
    } catch {
      setProblem('That didn’t go through. Try again.');
    } finally {
      setBusy(false);
    }
  };

  // An invite link opens this screen for anyone. Only someone logged in and still waiting to get in needs a code; the
  // front door sorts out the rest (sign up, finish the profile, or straight in).
  if (!session) return null;
  if (!session.me || session.needsProfile || session.member) return <Redirect href="/" />;

  return (
    <Paper>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingTop: insets.top + 40, paddingBottom: insets.bottom + 32, paddingHorizontal: 20, width: '100%', maxWidth: 560, alignSelf: 'center' }}
        >
          <Heading kicker="first pressing">invite only, for now</Heading>
          <Txt variant="body">
            earshot is opening a neighbourhood at a time, so there are always people near you. Got a code from a friend? Pop it in.
          </Txt>

          <Field
            label="Invite code"
            value={code}
            onChangeText={(t) => {
              setCode(t);
              setProblem(null);
            }}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="K7Q2M9AB"
            containerStyle={{ marginTop: 22 }}
          />
          {problem ? (
            <Txt variant="small" tone="accent" style={{ marginTop: 8 }}>
              {problem}
            </Txt>
          ) : null}
          <PosterButton label={busy ? 'checking…' : 'let me in'} disabled={busy || code.trim().length < 4} onPress={redeem} style={{ marginTop: 14 }} />

          <Card rotate={-0.6} style={{ marginTop: 28 }} innerStyle={{ padding: 16 }}>
            <Txt variant="title">No code?</Txt>
            <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
              Ask a friend who’s on earshot: everyone gets three.
            </Txt>
          </Card>

          <View style={{ marginTop: 24 }}>
            <InkLink
              label="log out"
              onPress={() =>
                logOutOfBackend()
                  .then(() => api.signOut())
                  .then(() => router.replace('/welcome'))
              }
            />
          </View>
          <Txt variant="small" color={colors.inkSoft} style={{ marginTop: 6 }}>
            {`Logged in as @${session.me.handle}.`}
          </Txt>
        </ScrollView>
      </KeyboardAvoidingView>
    </Paper>
  );
}
