/** The way into jams from Nearby: a small note that only turns up while some are on, and goes away for the rest of the visit once closed. */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useLive } from '@/data';
import { colors } from '@/theme';
import { Txt } from './print';

const open = () => router.push('/jams');
let closedNote = false; // for this run of the app

export function JamStrip() {
  const { data: jams } = useLive((a) => a.getJams(), ['jam', 'city']);
  const [closed, setClosed] = useState(closedNote);
  const n = jams?.length ?? 0;
  if (closed || !n) return null;

  return (
    <View style={{ marginTop: 12, marginBottom: 4 }}>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${n} ${n === 1 ? 'jam' : 'jams'} on now. See them`}>
        <View style={{ backgroundColor: colors.highlighter, borderWidth: 2, borderColor: colors.ink, paddingLeft: 12, paddingRight: 36, paddingVertical: 9, transform: [{ rotate: '-0.8deg' }] }}>
          <Txt variant="hand" style={{ fontSize: 21, lineHeight: 23 }}>
            {`${n} ${n === 1 ? 'jam' : 'jams'} on right now. come listen →`}
          </Txt>
        </View>
      </Pressable>
      <Pressable
        onPress={() => {
          closedNote = true;
          setClosed(true);
        }}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Hide this"
        style={{ position: 'absolute', right: 10, top: 9 }}
      >
        <Txt variant="titleSm">×</Txt>
      </Pressable>
    </View>
  );
}
