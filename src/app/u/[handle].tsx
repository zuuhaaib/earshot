/** Where a room link (earshot.lol/@handle) lands: finds the person, then opens their room. */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useApi, useSession } from '@/data';
import { colors } from '@/theme';
import { BackLink } from '@/ui/Field';
import { Card, Paper, PosterButton, Txt } from '@/ui/print';

export default function RoomLink() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const api = useApi();
  const { data: session, loading } = useSession();
  const [missing, setMissing] = useState(false);
  const signedIn = !!session?.me;

  useEffect(() => {
    if (!signedIn || !handle) return;
    api.findByHandle(handle).then(
      (id) => (id ? router.replace({ pathname: '/room/[id]', params: { id } }) : setMissing(true)),
      () => setMissing(true),
    );
  }, [api, handle, signedIn]);

  const out = loading ? null : !signedIn ? 'in' : missing ? 'gone' : null;
  return (
    <Paper>
      <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        {out === null ? (
          <Txt variant="hand" color={colors.inkSoft} center>
            knocking on @{handle}’s door…
          </Txt>
        ) : (
          <Card rotate={-0.8} innerStyle={{ padding: 18 }}>
            <Txt variant="title">{out === 'in' ? `Log in to visit @${handle}` : `No room at @${handle}`}</Txt>
            <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
              {out === 'in'
                ? 'Rooms are for people on earshot. Log in or make an account, then open the link again.'
                : 'Either nobody has that handle, or they haven’t switched their room link on. Handles can change, so check it with them.'}
            </Txt>
            {out === 'in' ? (
              <PosterButton label="log in or sign up" onPress={() => router.replace('/welcome')} style={{ marginTop: 16, alignSelf: 'flex-start' }} />
            ) : (
              <BackLink label="back" />
            )}
          </Card>
        )}
      </View>
    </Paper>
  );
}
