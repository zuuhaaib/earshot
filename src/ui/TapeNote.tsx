/** The heads-up on Nearby that tapes are here. Stays until it's answered, then never comes back. */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { markSeen, seen } from '@/data/once';
import { colors } from '@/theme';
import { HangoutArt } from './HangoutCard';
import { Card, PosterButton, Txt } from './print';

/** `hopFirst`: the room hopping one is due too, so wait until that's answered: one at a time. */
export function TapeNote({ meId, hopFirst }: { meId: string; hopFirst: boolean }) {
  const [show, setShow] = useState(false);
  const key = `tape-note.${meId}`;
  useEffect(() => {
    let left = false;
    (async () => {
      const due = !(await seen(key)) && (!hopFirst || (await seen(`hop-note.${meId}`)));
      if (!left) setShow(due);
    })();
    return () => {
      left = true;
    };
  }, [key, meId, hopFirst]);
  if (!show) return null;

  const done = () => {
    setShow(false);
    markSeen(key);
  };
  return (
    <Card rotate={-0.7} fill={colors.highlighter} style={{ marginTop: 24 }} innerStyle={{ padding: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <HangoutArt of="tapes" width={52} />
        <View style={{ flex: 1 }}>
          <Txt variant="title">New: playlists</Txt>
          <Txt variant="body" style={{ marginTop: 4 }}>
            Share yours, find new ones, or ask for one.
          </Txt>
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
        <PosterButton
          label="see the playlists"
          small
          onPress={() => {
            done();
            router.push('/tapes');
          }}
        />
        <PosterButton label="dismiss" kind="plain" small onPress={done} />
      </View>
    </Card>
  );
}
