/**
 * Where is "nearby"? Opened the first time you turn sharing on (with the plain
 * explanation that has to come before the system prompt) and whenever you want
 * to move. Location is optional: picking a spot by hand works identically.
 */
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi, useLive, useSession, type Area } from '@/data';
import { areaById, areas, cities } from '@/data/areas';
import { locateArea } from '@/data/locate';
import { cityOf, spotPrefix } from '@/data/places';
import { lastfmConfigured } from '@/lastfm/config';
import { useLastfm } from '@/lastfm/sync';
import { colors } from '@/theme';
import { BackLink, goBack } from '@/ui/Field';
import { Card, Heading, Paper, PosterButton, Stamp, Txt } from '@/ui/print';
import { useSlip } from '@/ui/Slip';

const PROMISES = [
  'Only while earshot is open. Never in the background.',
  'Your phone turns it into a neighbourhood name, like “Queen West”, asking its own map service what the spot is called. Earshot never gets or saves your exact location.',
  'People nearby and your friends see what you’re playing, never where you are. Sharing off, and you’re gone from Nearby.',
];

export default function PlaceScreen() {
  const insets = useSafeAreaInsets();
  const api = useApi();
  const slip = useSlip();
  // first=1: the first stop after signing up; Last.fm comes next, placed or not
  const { share, first } = useLocalSearchParams<{ share?: string; first?: string }>();
  const goingOnAir = share === '1';
  const { data: session } = useSession();
  // outside the GTA there's no fixed list: the city itself, plus the neighbourhoods people there have been on air in
  const prefix = session?.me ? spotPrefix(session.me.homeCity) : null;
  const { data: spots } = useLive((a) => (prefix ? a.getSpots(prefix) : Promise.resolve([])), ['session'], [prefix]);
  const here = prefix && session?.area?.id.startsWith(prefix) ? [session.area.id] : [];
  const groups: { city: string; list: Area[] }[] =
    prefix && session?.me
      ? [{ city: cityOf(session.me.homeCity), list: [...new Set([prefix, ...here, ...(spots ?? [])])].map(areaById) }]
      : cities.map((city) => ({ city, list: areas.filter((a) => a.city === city) }));

  const [mode, setMode] = useState<'explain' | 'pick'>('explain');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const lastfm = useLastfm();
  const leave = () => {
    // cast: the typed route list only learns about new screens when the dev server next runs
    if (first === '1' && lastfmConfigured() && lastfm.status !== 'on') router.replace('/link-lastfm' as Href);
    else goBack();
  };

  const settle = async (area: Area, source: 'gps' | 'picked') => {
    try {
      await api.setArea(area.id, source);
      const onAir = goingOnAir && source === 'gps'; // a picked spot is for visiting, never for going on air
      if (onAir) await api.setSharing(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      slip(
        onAir
          ? 'You’re on air. Act natural.'
          : source === 'picked'
            ? `Visiting ${area.name}. Look around all you like; to go on air, use your location.`
            : `Nearby is now around ${area.name}.`,
      );
      leave();
    } catch (e) {
      setNotice(
        e instanceof Error && e.message === 'moving-too-fast'
          ? source === 'gps'
            ? 'You’ve moved a lot just now. Your location can change neighbourhood once a minute, 100 times a day. Try again in a minute.'
            : 'You’ve changed spots a lot just now. So nobody can hop round every neighbourhood looking for someone, you can visit a new spot once every 5 minutes and 12 times a day. Try again in a bit.'
          : 'That didn’t save. Try once more.',
      );
      setBusy(false);
    }
  };

  const findMe = async () => {
    setBusy(true);
    setNotice(null);
    const result = await locateArea();
    if (result.ok) return settle(result.area, 'gps');
    setBusy(false);
    setMode('pick');
    setNotice(
      result.reason === 'denied'
        ? 'No location, no problem. Pick a spot below to look around. Going on air needs your location, so people nearby are really nearby.'
        : result.reason === 'off'
          ? 'Location is switched off in your phone’s settings. Turn it on and try again, or pick a spot below.'
          : 'Your phone couldn’t work out where it is just now. Pick a spot below instead.',
    );
  };

  return (
    <Paper>
      <ScrollView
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
        <BackLink label={first === '1' ? 'skip for now' : 'close'} onPress={leave} />

        {mode === 'explain' ? (
          <>
            <Heading style={{ marginTop: 18 }}>{goingOnAir ? 'before your phone asks' : 'where’s nearby?'}</Heading>
            <Txt variant="body">
              {goingOnAir
                ? 'Sharing needs a rough idea of where you are. Here is exactly what that means.'
                : 'Nearby shows people sharing around one area. Here is exactly how location is used if you choose it.'}
            </Txt>

            <Card rotate={-0.5} style={{ marginTop: 18 }} innerStyle={{ padding: 16, gap: 14 }}>
              {PROMISES.map((p, i) => (
                <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
                  <Txt variant="titleSm" tone="accent">
                    {i + 1}.
                  </Txt>
                  <Txt variant="body" style={{ flex: 1 }}>
                    {p}
                  </Txt>
                </View>
              ))}
            </Card>

            <Txt variant="hand" tone="soft" style={{ marginTop: 16 }}>
              the rest is on the privacy page, in settings.
            </Txt>

            {session?.area ? (
              <Txt variant="meta" tone="soft" style={{ marginTop: 14 }}>
                Currently: roughly {session.area.name}
                {session.areaSource === 'picked' ? ' (you picked it)' : ' (from your location)'}.
              </Txt>
            ) : null}

            <View style={{ gap: 12, marginTop: 22 }}>
              <PosterButton label={busy ? 'finding your neighbourhood…' : 'use my location'} disabled={busy} onPress={findMe} />
              <PosterButton label="I’ll pick a spot myself" kind="plain" disabled={busy} onPress={() => setMode('pick')} />
            </View>
            <Txt variant="small" tone="soft" style={{ marginTop: 12 }}>
              “Use my location” is when your phone will ask for permission. Say no and you can still pick a spot to look around, but only your location
              puts you on air, so everyone on Nearby is really nearby.
            </Txt>
          </>
        ) : (
          <>
            <Heading style={{ marginTop: 18 }}>pick a spot</Heading>
            <Txt variant="body" tone="soft">
              Have a look around anywhere on the list. You’ll be visiting, so you won’t show up on anyone’s Nearby; for that, use your location.
            </Txt>
            {notice ? (
              <View style={{ backgroundColor: colors.highlighter, padding: 12, marginTop: 14, transform: [{ rotate: '-0.6deg' }] }}>
                <Txt variant="body">{notice}</Txt>
              </View>
            ) : null}

            {groups.map(({ city, list }) => {
              return (
                <View key={city} style={{ marginTop: 22 }}>
                  <Txt variant="label" tone="soft" style={{ marginBottom: 8 }}>
                    {city}
                  </Txt>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {list.map((a) => {
                      const current = session?.area?.id === a.id;
                      return (
                        <Pressable
                          key={a.id}
                          disabled={busy}
                          onPress={() => {
                            setBusy(true);
                            settle(a, 'picked');
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`${a.name}, ${city}`}
                          style={{
                            borderWidth: 2,
                            borderColor: colors.ink,
                            backgroundColor: current ? colors.highlighter : colors.card,
                            borderRadius: 3,
                            paddingHorizontal: 12,
                            minHeight: 44,
                            justifyContent: 'center',
                          }}
                        >
                          <Txt variant="titleSm">{a.name}</Txt>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })}

            {prefix && spots && !spots.length ? (
              <Txt variant="small" tone="soft" style={{ marginTop: 12 }}>
                Neighbourhoods show up here once people around {groups[0]?.city} go on air. Use your location to be the first.
              </Txt>
            ) : null}

            <View style={{ marginTop: 26, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Stamp rotate={-2}>Or</Stamp>
              <PosterButton label="use my location instead" kind="plain" small disabled={busy} onPress={findMe} />
            </View>
          </>
        )}
      </ScrollView>
    </Paper>
  );
}
