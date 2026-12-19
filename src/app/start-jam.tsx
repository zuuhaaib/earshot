/** Start a jam: a name, and the invite link from your Spotify Jam. */
import React, { useState } from 'react';
import { ScrollView } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi } from '@/data';
import { hitLimit } from '@/data/api';
import { isJamLink } from '@/data/jams';
import { BackLink, Field } from '@/ui/Field';
import { Heading, Paper, PosterButton, Txt } from '@/ui/print';

const PROBLEM: Record<string, string> = {
  'bad-link': 'That isn’t a Spotify Jam link. In Spotify, start a Jam, tap Invite, then Share link.',
  'no-name': 'Give it a name.',
  'invite-only': 'Jams open up once you’re in.',
  'server-only': 'Jams need an earshot account.',
};

export default function StartJam() {
  const insets = useSafeAreaInsets();
  const api = useApi();
  const [name, setName] = useState('');
  const [link, setLink] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const linkOk = isJamLink(link);

  const start = async () => {
    if (!name.trim()) return setError(PROBLEM['no-name']);
    if (!linkOk) return setError(PROBLEM['bad-link']);
    setBusy(true);
    setError(null);
    try {
      const id = await api.startJam(name.trim(), link.trim());
      router.replace({ pathname: '/jam/[id]', params: { id } });
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      setError(hitLimit(e) ? 'That’s a lot of jams for one day. Try again tomorrow.' : (PROBLEM[code] ?? 'That didn’t start. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Paper>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: 36, paddingHorizontal: 20, width: '100%', maxWidth: 560, alignSelf: 'center' }}
      >
        <BackLink />
        <Heading style={{ marginTop: 18 }}>start a jam</Heading>
        <Txt variant="body" tone="soft">
          {'1. In Spotify, start a Jam.\n2. Tap Invite, then Share link, and copy it.\n3. Paste it here. Anyone on earshot can walk in and talk; people with Spotify Premium can join your Jam and hear it with you.'}
        </Txt>
        <Field label="what’s it called" value={name} onChangeText={setName} placeholder="late night shoegaze" maxLength={60} containerStyle={{ marginTop: 18 }} />
        <Field
          label="your Spotify Jam link"
          value={link}
          onChangeText={(t) => {
            setLink(t);
            setError(null);
          }}
          placeholder="https://spotify.link/…"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          error={error}
          hint={link && linkOk ? 'That’s a Jam link.' : undefined}
          containerStyle={{ marginTop: 14 }}
        />
        <PosterButton label={busy ? 'starting…' : 'start the jam'} disabled={busy} onPress={start} style={{ marginTop: 18 }} />
      </ScrollView>
    </Paper>
  );
}
