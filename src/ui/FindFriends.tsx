/** How to add a friend, and a box to look someone up by @handle. On Nearby until you have one (`none`), then on its own page. */
import React, { useState } from 'react';
import { Share } from 'react-native';
import { router } from 'expo-router';
import { useApi, useSession } from '@/data';
import { roomLink } from '@/data/links';
import { Field } from './Field';
import { Card, InkLink, PosterButton, Txt } from './print';
import { useSlip } from './Slip';

export function FindFriends({ none = false }: { none?: boolean }) {
  const api = useApi();
  const slip = useSlip();
  const { data: session } = useSession();
  const [typed, setTyped] = useState('');
  const handle = typed.trim().replace(/^@/, '').toLowerCase();
  const find = () => handle && router.push({ pathname: '/u/[handle]', params: { handle } });
  const turnOn = async () => {
    try {
      await api.setFindable(true);
      slip('On. You can turn it off in settings.');
    } catch {
      slip('That didn’t save. Try again.');
    }
  };
  if (!session?.me) return null;
  const { findable, me } = session;

  return (
    <Card rotate={-0.6} innerStyle={{ padding: 18 }}>
      {none ? (
        <Txt variant="title" style={{ marginBottom: 6 }}>
          Add some friends.
        </Txt>
      ) : null}
      <Txt variant="body" tone="soft">
        {none ? 'You’ll see what they’re playing here, wherever they are. ' : ''}Tap “add friend” in someone’s room, or look them up by their @handle.
      </Txt>
      <Field
        label="Their handle"
        value={typed}
        onChangeText={setTyped}
        onSubmitEditing={find}
        placeholder="@handle"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        containerStyle={{ marginTop: 14 }}
      />
      <PosterButton label="find them" small disabled={!handle} onPress={find} style={{ alignSelf: 'flex-start', marginTop: 12 }} />
      <Txt variant="small" tone="soft" style={{ marginTop: 16, marginBottom: 8 }}>
        {findable
          ? 'Your room link is on, so people can find you by your handle too.'
          : 'This only finds people who’ve turned their room link on. Yours is off, so nobody can find you this way yet.'}
      </Txt>
      {findable ? (
        <InkLink label="send a friend your link" onPress={() => Share.share({ message: roomLink(me.handle) }).catch(() => {})} style={{ alignSelf: 'flex-start' }} />
      ) : (
        <InkLink label="turn mine on" onPress={turnOn} style={{ alignSelf: 'flex-start' }} />
      )}
    </Card>
  );
}
