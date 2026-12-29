import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cloudConfigured, isCloudId } from '@/backend/config';
import { useApi, useLive, useSession } from '@/data';
import { useLastfm } from '@/lastfm/sync';
import type { Track } from '@/music';
import { colors, tilt } from '@/theme';
import { TrackRow } from '@/ui/Field';
import { HandMeDowns } from '@/ui/HandMeDowns';
import { PhoneImportCard } from '@/ui/PhoneImportCard';
import { Card, Heading, InkLink, Paper, PinBadge, PosterButton, Stamp, Txt } from '@/ui/print';
import { useSlip } from '@/ui/Slip';
import { TwinCard } from '@/ui/TwinCards';
import { DashedRule } from '@/ui/SongCard';

/** Saved songs shown before "see all", so a full crate doesn't bury what's under it. */
const CRATE_SHOWN = 5;

/** You: your room, your crate, and the way in to your settings. */
export default function YouScreen() {
  const insets = useSafeAreaInsets();
  const api = useApi();
  const slip = useSlip();
  const { data: session } = useSession();
  const { data: stored } = useLive((a) => a.getCrate(), ['crate', 'session']);
  const [all, setAll] = useState(false);
  // dropped ones go at once; they're forgotten here when the server's list comes back without them
  const [dropped, setDropped] = useState<string[]>([]);
  const [was, setWas] = useState(stored);
  if (was !== stored) {
    setWas(stored);
    setDropped((d) => d.filter((id) => stored?.some((t) => t.id === id)));
  }
  const crate = stored?.filter((t) => !dropped.includes(t.id));
  const drop = (track: Track) => {
    const { id } = track;
    setDropped((d) => [...d, id]);
    api.setSaved(track, false).catch(() => {
      setDropped((d) => d.filter((x) => x !== id));
      slip('Couldn’t drop that. Try again.');
    });
  };
  const lastfm = useLastfm();

  const me = session?.me;
  if (!me) return <Paper />;
  const cloud = cloudConfigured();
  const onServer = api.kind === 'server'; // all data on the backend, not just the account
  const phoneOnly = cloud && !onServer && !me.seeded && !isCloudId(me.id);

  return (
    <Paper>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: insets.top + 10,
          paddingBottom: 36,
          paddingHorizontal: 16,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
        }}
      >
        <Txt variant="poster" accessibilityRole="header">
          you
        </Txt>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 16 }}>
          <PinBadge label={me.badge} color={me.badgeColor} size={70} rotate={tilt(me.id, 8)} />
          <View style={{ flex: 1 }}>
            <Txt variant="title">{me.name}</Txt>
            <Txt variant="meta" tone="soft">
              @{me.handle}
            </Txt>
            {onServer ? (
              <InkLink
                label="friends"
                onPress={() => router.push('/friends' as Href)} // cast: as for settings, below
                style={{ alignSelf: 'flex-start', marginTop: 6 }}
              />
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              <Stamp rotate={-2}>{`Home: ${me.homeCity}`}</Stamp>
              {me.seeded ? (
                <Stamp rotate={2} color={colors.tomato}>
                  Borrowed
                </Stamp>
              ) : null}
            </View>
          </View>
        </View>

        {me.tagline ? (
          <Txt variant="hand" tone="soft" style={{ marginTop: 12 }}>
            {me.tagline}
          </Txt>
        ) : null}

        <Card rotate={0.7} style={{ marginTop: 20 }} innerStyle={{ padding: 16 }}>
          <Txt variant="titleSm">Your room</Txt>
          <Txt variant="body" tone="soft" style={{ marginTop: 4 }}>
            {me.seeded
              ? `You’re in ${me.name.split(' ')[0]}’s room. Move the furniture if you like; they’ll never know it was you.`
              : 'The page people land on when they tap your name. Paint it, fill the shelves, cover it in stickers.'}
          </Txt>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            <PosterButton label="decorate" small onPress={() => router.push('/room/edit')} style={{ flex: 1 }} />
            <PosterButton
              label="see it"
              kind="plain"
              small
              onPress={() => router.push({ pathname: '/room/[id]', params: { id: me.id } })}
              style={{ flex: 1 }}
            />
          </View>
        </Card>

        <TwinCard />

        {phoneOnly ? (
          <Card rotate={-0.6} style={{ marginTop: 26 }} fill={colors.highlighter} innerStyle={{ padding: 14 }}>
            <Txt variant="titleSm">This account only exists on this phone.</Txt>
            <Txt variant="small" style={{ marginTop: 4 }}>
              It was made before earshot had real accounts. Add an email and verify it, and your room, crate, chats and posts
              move to an account you can log in to from anywhere and reset the password of.
            </Txt>
            <PosterButton label="make it a real account" small onPress={() => router.push('/upgrade')} style={{ alignSelf: 'flex-start', marginTop: 10 }} />
          </Card>
        ) : null}

        {!cloud && session.needsPassword ? (
          <Card rotate={-0.6} style={{ marginTop: 26 }} fill={colors.highlighter} innerStyle={{ padding: 14 }}>
            <Txt variant="titleSm">This account has no password.</Txt>
            <Txt variant="small" style={{ marginTop: 4 }}>
              It was made before earshot had them, so anyone holding this phone can be you. Takes ten seconds to fix.
            </Txt>
            <PosterButton label="set a password" small onPress={() => router.push('/password')} style={{ alignSelf: 'flex-start', marginTop: 10 }} />
          </Card>
        ) : null}

        {onServer ? <PhoneImportCard /> : null}

        {/* only until it's linked and working; the rest of it is in settings */}
        {lastfm.status === 'off' || lastfm.problem ? (
          <Card rotate={-0.5} style={{ marginTop: 26 }} innerStyle={{ padding: 16 }}>
            <Txt variant="titleSm">{lastfm.problem ? 'Last.fm needs a look' : 'Let your songs set themselves'}</Txt>
            <Txt variant="small" tone="soft" style={{ marginTop: 4 }}>
              {lastfm.problem ?? 'Link Last.fm and earshot keeps up with whatever you’re playing. It works with Spotify, Apple Music and most others.'}
            </Txt>
            <PosterButton
              label={lastfm.problem ? 'open settings' : 'link Last.fm'}
              kind="plain"
              small
              onPress={() => router.push(lastfm.problem ? ('/settings' as Href) : '/link-lastfm')}
              style={{ alignSelf: 'flex-start', marginTop: 12 }}
            />
          </Card>
        ) : null}

        <HandMeDowns scope={me.homeCity} />

        <Heading style={{ marginTop: 34 }}>your crate</Heading>
        {crate?.length ? (
          <>
            <Card innerStyle={{ paddingHorizontal: 12, paddingVertical: 4 }}>
              {(all ? crate : crate.slice(0, CRATE_SHOWN)).map((t, i) => (
                <View key={t.id}>
                  {i > 0 ? <DashedRule /> : null}
                  <TrackRow
                    track={t}
                    size={46}
                    right={<InkLink label="drop" onPress={() => drop(t)} />}
                  />
                </View>
              ))}
            </Card>
            {!all && crate.length > CRATE_SHOWN ? (
              <InkLink label={`see all ${crate.length}`} onPress={() => setAll(true)} style={{ alignSelf: 'flex-start', marginTop: 16 }} />
            ) : null}
          </>
        ) : (
          <Txt variant="body" tone="soft">
            Empty. Save a song from Nearby and it lands here, ready for when you need something to send.
          </Txt>
        )}

        <Pressable
          onPress={() => router.push('/settings' as Href)} // cast: the typed route list only learns about new screens when the dev server next runs
          accessibilityRole="button"
          accessibilityLabel="Settings"
          style={{ marginTop: 34 }}
        >
          <Card rotate={-0.5} innerStyle={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Txt variant="title">Settings</Txt>
              <Txt variant="small" tone="soft" style={{ marginTop: 4 }}>
                Last.fm, notifications, your room link, your account, help and privacy.
              </Txt>
            </View>
            <Txt variant="title">→</Txt>
          </Card>
        </Pressable>
      </ScrollView>
    </Paper>
  );
}
