import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { currentAccount, logOut as logOutOfBackend, type CloudProfile } from '@/backend/accounts';
import { cloudConfigured, isCloudId } from '@/backend/config';
import { pushSupported } from '@/backend/push';
import { useApi, useLive, useSession } from '@/data';
import { SPOTIFY_ENABLED } from '@/spotify/config';
import { colors, tilt } from '@/theme';
import { BackLink } from '@/ui/Field';
import { HopCard } from '@/ui/HopCards';
import { TwinSwitch } from '@/ui/TwinCards';
import { InviteCard } from '@/ui/InviteCard';
import { LastfmCard } from '@/ui/LastfmCard';
import { NotificationsCard } from '@/ui/NotificationsCard';
import { Card, Heading, InkLink, Paper, PinBadge, PosterButton, Stamp, Txt } from '@/ui/print';
import { RoomLinkCard } from '@/ui/RoomLinkCard';
import { useSlip } from '@/ui/Slip';
import { SongMatchesCard } from '@/ui/SongMatchesCard';
import { SpotifyCard } from '@/ui/SpotifyCard';

/** Everything you set once and forget, opened from the You tab: what's linked, notifications, your account, help. */
export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const api = useApi();
  const slip = useSlip();
  const { data: session } = useSession();
  const { data: accounts } = useLive((a) => a.listAccounts(), ['session']);
  // Whoever is logged in to the backend on this phone (which can differ from `me` while you've borrowed a resident).
  const { data: cloudAccount } = useLive<CloudProfile | null>(() => currentAccount().catch(() => null), ['session']);

  // Wiping takes two presses, a few seconds apart at most.
  const [armed, setArmed] = useState(false);
  const disarm = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (disarm.current && clearTimeout(disarm.current)), []);

  const me = session?.me;
  if (!me) return <Paper />;
  // Accounts made on this phone need their password; the seeded residents can just be borrowed.
  const cloud = cloudConfigured();
  const onBackend = isCloudId(me.id);
  // With a backend, other accounts are reached by logging in with their email, not from a list on the phone.
  const others = cloud ? [] : (accounts ?? []).filter((p) => !p.seeded && p.id !== me.id);
  const onServer = api.kind === 'server'; // all data on the backend, not just the account
  const phoneOnly = cloud && !onServer && !me.seeded && !onBackend;
  const residentsToBorrow = (accounts ?? []).filter((p) => p.seeded);

  // log out of the backend first, then forget who's signed in on the phone
  const logOut = () =>
    logOutOfBackend()
      .then(() => api.signOut())
      .then(() => {
        if (router.canDismiss()) router.dismissAll(); // nothing of this account left underneath
        router.replace('/welcome');
      })
      .catch(() => slip('Couldn’t log out. Try again.'));

  const wipe = async () => {
    if (!armed) {
      setArmed(true);
      disarm.current = setTimeout(() => setArmed(false), 5000);
      return;
    }
    if (disarm.current) clearTimeout(disarm.current);
    setArmed(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    await api.resetEverything().then(
      () => router.canDismiss() && router.dismissAll(), // the tabs send you to sign up again
      () => slip('The wipe didn’t finish. Try again.'),
    );
  };

  return (
    <Paper>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: insets.top + 14,
          paddingBottom: insets.bottom + 36,
          paddingHorizontal: 16,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
        }}
      >
        <BackLink label="you" />
        <Txt variant="poster" accessibilityRole="header" style={{ marginTop: 14 }}>
          settings
        </Txt>

        <Heading style={{ marginTop: 22 }}>what you’re playing</Heading>
        {SPOTIFY_ENABLED ? <SpotifyCard userId={me.id} /> : null}
        <LastfmCard userId={me.id} />

        {onServer && pushSupported() ? (
          <>
            <Heading style={{ marginTop: 34 }}>notifications</Heading>
            <NotificationsCard />
            <SongMatchesCard />
          </>
        ) : null}

        <RoomLinkCard />
        <HopCard />
        <TwinSwitch />
        <InviteCard />

        <Heading style={{ marginTop: 34 }}>your account</Heading>
        <Txt variant="body" tone="soft">
          {me.seeded
            ? `You’ve borrowed ${me.name.split(' ')[0]}, one of the test residents. Log out or switch to get back to yourself.`
            : onBackend
              ? `Logged in as @${me.handle}${cloudAccount?.email ? ` (${cloudAccount.email}, verified)` : ''}. You stay logged in on this phone until you log out.`
              : `Logged in as @${me.handle}. You stay logged in on this phone until you log out.`}
        </Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
          <PosterButton
            label="log out"
            kind="plain"
            small
            onPress={logOut}
          />
          {me.seeded && cloudAccount ? (
            <PosterButton
              label={`back to @${cloudAccount.handle}`}
              small
              onPress={() => api.adoptAccount(cloudAccount).then(() => slip('You’re you again.'), () => slip('Couldn’t switch back. Try again.'))}
            />
          ) : null}
          {me.seeded || phoneOnly || (!cloud && session.needsPassword) ? null : (
            <PosterButton label="change password" kind="plain" small onPress={() => router.push('/password')} />
          )}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 22, marginTop: 18 }}>
          <InkLink label="blocked people" onPress={() => router.push('/blocked')} />
          {me.seeded || (cloud && !onServer) ? null : <InkLink label="delete account" onPress={() => router.push('/delete-account')} />}
        </View>

        {others.length ? (
          <>
            <Txt variant="label" tone="soft" style={{ marginTop: 22, marginBottom: 10 }}>
              Other accounts on this phone
            </Txt>
            <View style={{ gap: 12 }}>
              {others.map((p) => (
                <Pressable
                  key={p.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Log in as ${p.name}`}
                  onPress={() => router.push({ pathname: '/login', params: { handle: p.handle } })}
                >
                  <Card rotate={tilt(p.id + 'acct', 0.9)} shadow={4} innerStyle={{ padding: 12, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    <PinBadge label={p.badge} color={p.badgeColor} size={40} />
                    <View style={{ flex: 1 }}>
                      <Txt variant="titleSm" numberOfLines={1}>
                        {p.name}
                      </Txt>
                      <Txt variant="meta" tone="soft" numberOfLines={1}>
                        @{p.handle} · needs its password
                      </Txt>
                    </View>
                  </Card>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        {residentsToBorrow.length ? (
          <>
        <Heading style={{ marginTop: 34 }}>test residents</Heading>
        <Txt variant="body" tone="soft" style={{ marginBottom: 14 }}>
          These come with the app and have no password, so you can try both sides of a conversation on one phone. Anyone
          you’ve swapped a song with joins the list. They go away when earshot has real people in it.
        </Txt>
        <View style={{ gap: 12 }}>
          {residentsToBorrow.map((p) => {
            const current = p.id === me.id;
            return (
              <Pressable
                key={p.id}
                disabled={current}
                accessibilityRole="button"
                accessibilityLabel={current ? `${p.name}, borrowed now` : `Borrow ${p.name}`}
                onPress={async () => {
                  Haptics.selectionAsync().catch(() => {});
                  await api.signIn(p.id).then(
                    () => slip(`You’re ${p.name.split(' ')[0]} now. Be nice with their account.`),
                    () => slip('Couldn’t switch. Try again.'),
                  );
                }}
              >
                <Card
                  rotate={tilt(p.id + 'acct', 0.9)}
                  shadow={current ? 2 : 4}
                  fill={current ? colors.highlighter : undefined}
                  innerStyle={{ padding: 12, flexDirection: 'row', gap: 12, alignItems: 'center' }}
                >
                  <PinBadge label={p.badge} color={p.badgeColor} size={40} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="titleSm" numberOfLines={1}>
                      {p.name}
                    </Txt>
                    <Txt variant="meta" tone="soft" numberOfLines={1}>
                      resident · @{p.handle}
                    </Txt>
                  </View>
                  {current ? <Stamp rotate={-3}>You</Stamp> : null}
                </Card>
              </Pressable>
            );
          })}
        </View>
          </>
        ) : null}
        <PosterButton
          label="make another account"
          kind="plain"
          onPress={logOut}
          style={{ alignSelf: 'flex-start', marginTop: 16 }}
        />

        <Heading style={{ marginTop: 34 }}>help and privacy</Heading>
        <Txt variant="body" tone="soft">
          Quick answers and how to reach a person, and exactly what earshot keeps about you.
        </Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 22, marginTop: 14 }}>
          <InkLink label="help and contact" onPress={() => router.push('/support')} />
          <InkLink label="privacy" onPress={() => router.push('/privacy')} />
          <InkLink label="terms" onPress={() => router.push('/terms')} />
        </View>

        <Heading style={{ marginTop: 34 }}>the small print</Heading>
        <Txt variant="body" tone="soft">
          {onServer
            ? 'Your account and everything you make in earshot live on its server.'
            : cloud
            ? 'Your account lives on earshot’s server; everything else is still on this phone.'
            : 'Everything in this version lives on this phone.'} The only location kept is a neighbourhood name
          {session.area ? ` (right now: ${session.area.name})` : ' (none so far)'}.
        </Txt>
        {onServer ? null : (
          <>
        <PosterButton
          label={armed ? 'press again to wipe everything' : 'wipe this phone and start over'}
          kind={armed ? 'primary' : 'plain'}
          onPress={wipe}
          style={{ alignSelf: 'flex-start', marginTop: 16 }}
        />
        <Txt variant="small" tone="soft" style={{ marginTop: 8 }}>
          Deletes every account, song and setting on this device and puts the residents back as they were. It can’t be
          undone.
        </Txt>
          </>
        )}
      </ScrollView>
    </Paper>
  );
}
