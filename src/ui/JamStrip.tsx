/**
 * The way into jams. On City it's always there: how many are on, and the way to start one. On Nearby it's a small
 * note that only turns up while some are on, and goes away for the rest of the visit once closed.
 */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useLive } from '@/data';
import { colors } from '@/theme';
import { Card, Tape, Txt } from './print';

const open = () => router.push('/jams');
let closedNote = false; // for this run of the app

export function JamStrip({ note = false }: { note?: boolean }) {
  const { data: jams } = useLive((a) => a.getJams(), ['jam', 'city']);
  const [closed, setClosed] = useState(closedNote);
  const n = jams?.length ?? 0;
  if (note && (closed || !n)) return null;
  const busiest = jams?.[0];

  if (note)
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

  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={n ? `Jams: ${n} on now. See them` : 'Jams: none on now. Start one'}>
      <Card rotate={0.6} innerStyle={{ paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ backgroundColor: colors.tomato, borderWidth: 2, borderColor: colors.ink, paddingHorizontal: 8, paddingVertical: 3, transform: [{ rotate: '-4deg' }] }}>
          <Txt variant="posterSm" color={colors.card} style={{ fontSize: 15, lineHeight: 19 }}>
            JAMS
          </Txt>
        </View>
        <View style={{ flex: 1 }}>
          <Txt variant="titleSm" numberOfLines={1}>
            {n ? `${n} on now` : 'none on right now'}
          </Txt>
          <Txt variant="meta" tone="soft" numberOfLines={1}>
            {busiest ? `${busiest.name} · ${busiest.here} here` : 'start one around your Spotify Jam'}
          </Txt>
        </View>
        <Txt variant="titleSm" color={colors.tomato}>
          →
        </Txt>
      </Card>
      <Tape rotate={5} width={44} style={{ top: -9, right: '18%' }} />
    </Pressable>
  );
}
