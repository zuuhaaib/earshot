/** Post a tape (a playlist link; its name and cover fill themselves in), or with `ask`, ask people for one. */
import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi } from '@/data';
import { hitLimit } from '@/data/api';
import { linkPlace, lookUp, tapeLink } from '@/data/tapes';
import { Cover } from '@/ui/Cover';
import { BackLink, Field } from '@/ui/Field';
import { Heading, Paper, PosterButton, Txt } from '@/ui/print';

const PROBLEM: Record<string, string> = {
  'bad-link': 'That isn’t a playlist link. Open the playlist, tap Share, then copy the link.',
  'invite-only': 'Tapes open up once you’re in.',
  'server-only': 'Tapes need an earshot account.',
};

export default function NewTape() {
  const ask = !!useLocalSearchParams<{ ask?: string }>().ask;
  const insets = useSafeAreaInsets();
  const api = useApi();
  const [typed, setTyped] = useState<string | null>(null); // null until they touch it: the playlist's own name
  const [note, setNote] = useState('');
  const [pasted, setPasted] = useState('');
  const [looked, setLooked] = useState<{ link: string; found: Awaited<ReturnType<typeof lookUp>> } | null>(null);
  const [error, setError] = useState<{ at: 'title' | 'link' | 'post'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const link = ask ? null : tapeLink(pasted);
  const found = looked && looked.link === link ? looked.found : undefined; // undefined: still looking
  const list = found && found !== 'private' ? found : null;
  const title = typed ?? list?.title.slice(0, 60) ?? '';
  useEffect(() => {
    if (!link) return;
    let stale = false;
    lookUp(link).then((f) => !stale && setLooked({ link, found: f }));
    return () => void (stale = true);
  }, [link]);
  const wrong = (at: NonNullable<typeof error>['at']) => (error?.at === at ? error.text : null);

  const post = async () => {
    if (!ask && !link) return setError({ at: 'link', text: PROBLEM['bad-link'] });
    if (!title.trim()) return setError({ at: 'title', text: ask ? 'Say what you need.' : 'Give it a name.' });
    setBusy(true);
    setError(null);
    try {
      const id = await api.postTape(title.trim(), note.trim(), link, list?.cover ?? null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.replace({ pathname: '/tape/[id]', params: { id } });
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      setError({ at: 'post', text: hitLimit(e) ? 'That’s three today, which is the most a day. Try again tomorrow.' : (PROBLEM[code] ?? 'That didn’t post. Nothing’s lost; try again.') });
      setBusy(false);
    }
  };

  return (
    <Paper>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: insets.bottom + 36, paddingHorizontal: 20, width: '100%', maxWidth: 560, alignSelf: 'center' }}
        >
          <BackLink label="close" />
          <Heading style={{ marginTop: 18 }}>{ask ? 'ask for a tape' : 'post a tape'}</Heading>
          <Txt variant="body" tone="soft">
            {ask ? 'Say what it’s for and people will send you playlists and songs.' : 'Share one of your playlists. Paste the link and the rest fills itself in.'}
          </Txt>
          {ask ? null : (
            <Field
              label="the playlist link"
              value={pasted}
              onChangeText={(t) => {
                setPasted(t);
                setError(null);
              }}
              placeholder="Spotify or Apple Music"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              error={wrong('link')}
              hint={
                !link
                  ? 'Open the playlist, tap Share, then copy the link.'
                  : found === undefined
                    ? 'having a look…'
                    : found === 'private'
                      ? `${linkPlace(link)} won’t show us that one. If it’s private, make it public so people can open it.`
                      : `That’s a playlist on ${linkPlace(link)}.`
              }
              containerStyle={{ marginTop: 16 }}
            />
          )}
          {list?.cover ? (
            <View style={{ alignItems: 'center', marginTop: 18 }}>
              <Cover url={list.cover} size={150} />
            </View>
          ) : null}
          <Field
            label={ask ? 'what do you need?' : 'what’s it called?'}
            value={title}
            onChangeText={(t) => {
              setTyped(t);
              setError(null);
            }}
            placeholder={ask ? 'something for a breakup' : 'walking home at 2am'}
            maxLength={60}
            error={wrong('title')}
            containerStyle={{ marginTop: 16 }}
          />
          <Field
            label={ask ? 'anything else? (optional)' : 'what’s it for? (optional)'}
            value={note}
            onChangeText={setNote}
            placeholder={ask ? 'sad but not too sad' : 'headphones on, hood up'}
            multiline
            maxLength={160}
            containerStyle={{ marginTop: 16 }}
          />
          <Txt variant="small" tone="soft" style={{ marginTop: 18 }}>
            Anyone on earshot can see this, with your name on it. You can take it down whenever.
          </Txt>
          {wrong('post') ? (
            <Txt variant="small" tone="accent" accessibilityLiveRegion="polite" style={{ marginTop: 10 }}>
              {wrong('post')}
            </Txt>
          ) : null}
          <PosterButton label={busy ? 'posting…' : ask ? 'ask' : 'post it'} disabled={busy || (!!link && found === undefined)} onPress={post} style={{ marginTop: 14 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Paper>
  );
}
