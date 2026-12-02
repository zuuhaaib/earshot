/** The city by ear: Toronto, or the GTA around it. Tap a neighbourhood for its count and number one song, then visit or read its chart. */
import React, { useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi, useLive, usePulse, useSession } from '@/data';
import { areaById } from '@/data/areas';
import { MAPS, mapFor, type MapName } from '@/data/mapLayout';
import { CityMap, MapKey } from '@/ui/CityMap';
import { BackLink, TrackRow } from '@/ui/Field';
import { Card, Heading, PosterButton, Stamp, Txt, Paper } from '@/ui/print';
import { useSlip } from '@/ui/Slip';
import { colors } from '@/theme';

export default function MapScreen() {
  const insets = useSafeAreaInsets();
  const { width: screen } = useWindowDimensions();
  const api = useApi();
  const slip = useSlip();
  const { data: session } = useSession();
  const { data } = useLive((a) => a.getCityMap(), ['nearby']);
  usePulse(30_000);
  const [picked, setPicked] = useState<string | null>(null);
  const [chosen, setChosen] = useState<MapName | null>(null);
  // opens on wherever you are now (else your home city's map) until you switch
  const shown = chosen ?? mapFor(session?.area?.id, session?.me?.homeCity);
  const show = (name: MapName) => {
    setChosen(name);
    setPicked(null);
  };
  const width = Math.min(screen, 560) - 40;

  const spot = picked ? (data ?? []).find((a) => a.areaId === picked) : undefined;
  const sharing = !!session?.sharing;

  const visit = async (areaId: string) => {
    try {
      await api.setArea(areaId, 'picked');
      slip(`Visiting ${areaById(areaId).name}.${sharing ? ' You’re off air while you’re visiting.' : ''}`);
      router.navigate('/');
    } catch (e) {
      slip(
        e instanceof Error && e.message === 'moving-too-fast'
          ? 'You’ve moved a lot just now. You can move once every 5 minutes and 12 times a day.'
          : 'Couldn’t get you there. Try again.',
      );
    }
  };

  return (
    <Paper>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: insets.bottom + 32, paddingHorizontal: 20, width: '100%', maxWidth: 560, alignSelf: 'center' }}
      >
        <BackLink />
        <Heading style={{ marginTop: 18 }} kicker="tonight">
          {`${MAPS[shown].title}, by ear`}
        </Heading>
        <Txt variant="body" tone="soft">
          Where the music is tonight. A neighbourhood lights up when two or more people there are on air.
        </Txt>

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
          {(['toronto', 'around'] as const).map((name) => (
            <PosterButton key={name} label={MAPS[name].title.toLowerCase()} kind={shown === name ? 'primary' : 'plain'} small onPress={() => show(name)} />
          ))}
        </View>

        <View style={{ marginTop: 14, borderWidth: 2, borderColor: colors.ink, overflow: 'hidden' }}>
          <CityMap name={shown} data={data ?? []} width={width - 4} selected={picked} onPick={setPicked} onToronto={() => show('toronto')} />
        </View>
        <MapKey />

        {picked ? (
          <Card rotate={-0.4} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
            <Txt variant="label" tone="soft">
              Right now
            </Txt>
            <Txt variant="title" style={{ marginTop: 4 }}>
              {areaById(picked).name}
            </Txt>
            <View style={{ alignSelf: 'flex-start', marginTop: 8 }}>
              <Stamp rotate={-2} color={spot?.onAir ? colors.tomato : colors.inkSoft} filled={!!spot?.onAir}>
                {spot?.onAir ? `${spot.onAir} on air` : 'quiet'}
              </Stamp>
            </View>
            {spot?.top ? (
              <>
                <Txt variant="label" tone="soft" style={{ marginTop: 14 }}>
                  Number one this week
                </Txt>
                <TrackRow track={spot.top.track} size={46} right={<Txt variant="meta" tone="soft">{`${spot.top.people} people`}</Txt>} />
              </>
            ) : (
              <Txt variant="small" tone="soft" style={{ marginTop: 10 }}>
                No number one yet: a song needs two people here to chart.
              </Txt>
            )}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              {session?.area?.id === picked ? (
                <Txt variant="small" tone="soft" style={{ flex: 1, alignSelf: 'center' }}>
                  You’re here.
                </Txt>
              ) : (
                <PosterButton label={sharing ? 'visit (off air)' : 'visit'} small onPress={() => visit(picked)} style={{ flex: 1 }} />
              )}
              <PosterButton
                label="see the chart"
                kind="plain"
                small
                onPress={() => router.push(`/chart?area=${encodeURIComponent(picked)}` as Href)}
                style={{ flex: 1 }}
              />
            </View>
          </Card>
        ) : (
          <Txt variant="hand" tone="soft" style={{ marginTop: 16 }}>
            tap a neighbourhood
          </Txt>
        )}
      </ScrollView>
    </Paper>
  );
}
