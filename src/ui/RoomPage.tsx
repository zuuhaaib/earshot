import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi, useLive, useSession, type Link } from '@/data';
import { loadRoom } from '@/data/hops';
import { tilt } from '@/theme';
import { BackLink } from '@/ui/Field';
import { FriendButton } from '@/ui/FriendButton';
import { Card, houseInks, InkProvider, Paper, PinBadge, PosterButton, Stamp, Txt, useInks } from '@/ui/print';
import { inksFor, isDark } from '@/ui/roomInks';
import { RoomLookupProvider, RoomSectionView } from '@/ui/RoomSections';
import { Sheet } from '@/ui/Sheet';
import { useSlip } from '@/ui/Slip';
import { SkeletonScreen } from '@/ui/Skeleton';

const sendLabel = (link: Link, first: string) =>
  link.kind === 'chat'
    ? 'open chat'
    : link.kind === 'sent'
      ? 'song sent'
      : link.kind === 'incoming'
        ? `${first} sent you a song`
        : `send ${first} a song`;

const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** "78% taste match · you both play …", in the room's own colours. Honest about how much it's based on. */
function TasteLine({ personId, center }: { personId: string; center: boolean }) {
  const inks = useInks();
  const { data: m } = useLive((a) => a.getTasteMatch(personId), ['room', 'session'], [personId]);
  if (!m) return null;
  if (m.score === null)
    return (
      <Txt variant="small" tone="soft" center={center} style={{ marginTop: 10 }}>
        Not enough music on one side to compare your tastes yet.
      </Txt>
    );
  const thin = m.confidence === 'thin';
  const says = [
    m.shared.length ? `You both play ${list(m.shared)}.` : 'No artists in common yet. Opposites attract?',
    m.roots.length ? `And you’ve both loved ${list(m.roots)} for years.` : '',
    m.sameSong ? `Same song too: ${m.sameSong}.` : '',
    m.basis === 'lastfm' ? 'From your Last.fm listening.' : thin ? 'Based on a few songs so far.' : '',
  ].filter(Boolean);
  return (
    <View style={{ alignItems: center ? 'center' : 'flex-start', marginTop: 12 }}>
      <Stamp rotate={-2} color={inks.accent} filled>
        {thin ? `~${m.score}% match` : `${m.score}% taste match`}
      </Stamp>
      <Txt variant="small" center={center} style={{ marginTop: 8 }}>
        {says.join(' ')}
      </Txt>
    </View>
  );
}

/**
 * Someone's room, top to bottom. `show`: a section to scroll straight to ("guestbook", from its notification).
 * `under`: it's waiting beneath another page (hopping rooms), so it leaves the status bar alone. `foot`: room for a bar on top.
 * `onReady`: called once there's a room to look at.
 */
export function RoomPage({ id, show, under = false, foot = 0, onReady }: { id: string; show?: string; under?: boolean; foot?: number; onReady?: () => void }) {
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrolled = useRef(false);
  const insets = useSafeAreaInsets();
  const { width: screen } = useWindowDimensions();

  const { data, loading } = useLive(
    (api) => loadRoom(api, id),
    ['room', 'session', 'inbox'],
    [id],
  );
  const view = data?.view ?? null;
  const link: Link = data?.link ?? { kind: 'none' };
  const inks = useMemo(() => (view ? inksFor(view.room.theme) : houseInks), [view]);
  const { data: session } = useSession();
  const meId = session?.me?.id;
  const lookup = useMemo(
    () => ({
      tracks: view?.tracks ?? {},
      people: view?.people ?? {},
      mine: view?.mine ?? false,
      meId,
      openPerson: (who: string) => {
        if (who !== id) router.push({ pathname: '/room/[id]', params: { id: who } });
      },
      ownerId: id,
    }),
    [view, meId, id],
  );
  const api = useApi();
  const slip = useSlip();
  const [unsigning, setUnsigning] = useState(false);

  const width = Math.min(screen, 560) - 32;

  useEffect(() => {
    if (!loading) onReady?.();
  }, [loading, onReady]);

  if (loading) return <Paper><SkeletonScreen kind="room" /></Paper>;

  if (!view) {
    return (
      <Paper>
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16 }}>
          <BackLink />
          <Card style={{ marginTop: 20 }} innerStyle={{ padding: 20 }}>
            <Txt variant="title">Nobody lives here.</Txt>
            <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
              Wrong door, or they moved out. It happens.
            </Txt>
          </Card>
        </View>
      </Paper>
    );
  }

  const { person: who, room, mine } = view;
  const first = who.name.split(' ')[0].toLowerCase();
  const poster = room.theme.layout === 'poster';

  return (
    <InkProvider value={inks}>
      {under ? null : <StatusBar style={isDark(inks.paper) ? 'light' : 'dark'} />}
      <RoomLookupProvider value={lookup}>
        <Paper texture={room.theme.texture}>
          <ScrollView
            ref={scroller}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingTop: insets.top + 8,
              paddingBottom: insets.bottom + 40 + foot,
              paddingHorizontal: 16,
              width: '100%',
              maxWidth: 560,
              alignSelf: 'center',
            }}
          >
            <View style={{ marginBottom: 14 }}>
              <BackLink />
            </View>

            {poster ? (
              // gig-poster header: badge on top, name as big as it'll go
              <View style={{ alignItems: 'center' }}>
                <PinBadge label={who.badge} color={who.badgeColor} size={88} rotate={tilt(who.id, 9)} />
                <Txt variant="wordmark" center accessibilityRole="header" style={{ marginTop: 10, fontSize: 40, lineHeight: 44 }}>
                  {who.name}
                </Txt>
                <Txt variant="meta" tone="soft" center>
                  @{who.handle}
                </Txt>
              </View>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <PinBadge label={who.badge} color={who.badgeColor} size={76} rotate={tilt(who.id, 9)} />
                <View style={{ flex: 1 }}>
                  <Txt variant="poster" accessibilityRole="header">
                    {who.name}
                  </Txt>
                  <Txt variant="meta" tone="soft">
                    @{who.handle}
                  </Txt>
                </View>
              </View>
            )}

            {who.tagline ? (
              <Txt variant="hand" center={poster} style={{ marginTop: 12 }}>
                {who.tagline}
              </Txt>
            ) : null}
            {who.bio ? (
              <Txt variant="body" center={poster} style={{ marginTop: 8 }}>
                {who.bio}
              </Txt>
            ) : mine ? (
              <Txt variant="bodyItalic" tone="soft" center={poster} style={{ marginTop: 8 }}>
                No bio yet. Two lines about you would go nicely here.
              </Txt>
            ) : null}
            <View style={{ alignItems: poster ? 'center' : 'flex-start', marginTop: 12 }}>
              <Stamp rotate={-2}>{`Home: ${who.homeCity}`}</Stamp>
            </View>
            {mine ? null : <TasteLine personId={who.id} center={poster} />}

            <View style={{ marginTop: 18, marginBottom: 36 }}>
              {mine ? (
                <>
                  <PosterButton label="decorate" onPress={() => router.push('/room/edit')} />
                  <Txt variant="hand" tone="soft" center style={{ marginTop: 10 }}>
                    this is what everyone else sees.
                  </Txt>
                </>
              ) : (
                <PosterButton
                  label={sendLabel(link, first)}
                  kind={link.kind === 'sent' ? 'plain' : 'primary'}
                  onPress={() => {
                    if (link.kind === 'chat') router.push({ pathname: '/chat/[id]', params: { id: link.id } });
                    else if (link.kind === 'none') router.push({ pathname: '/send/[id]', params: { id: who.id } });
                    else router.navigate('/inbox');
                  }}
                />
              )}
              {mine ? null : <FriendButton person={who} />}
              {mine ? null : (
                <Pressable
                  onPress={() => router.push({ pathname: '/safety/[id]', params: { id: who.id, kind: 'room' } })}
                  accessibilityRole="link"
                  hitSlop={10}
                  style={{ alignSelf: 'center', marginTop: 14 }}
                >
                  <Txt variant="small" tone="soft" style={{ textDecorationLine: 'underline' }}>
                    block or report {who.name.split(' ')[0]}
                  </Txt>
                </Pressable>
              )}
            </View>

            {room.sections.map((s, i) => (
              <View
                key={s.kind + i}
                onLayout={
                  show === s.kind
                    ? (e) => {
                        if (scrolled.current) return; // only the first time it's laid out
                        scrolled.current = true;
                        scroller.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - 12), animated: true });
                      }
                    : undefined
                }
              >
                <RoomSectionView
                  section={s}
                  room={room}
                  width={width}
                  onSign={mine ? undefined : () => router.push({ pathname: '/sign/[id]', params: { id: who.id } })}
                  onUnsign={mine ? undefined : () => setUnsigning(true)}
                />
              </View>
            ))}
          </ScrollView>
        </Paper>
        <Sheet
          spec={
            unsigning
              ? {
                  title: 'Take your entry back?',
                  note: `It comes out of ${who.name.split(' ')[0]}’s guestbook. You can always sign again.`,
                  actions: [{ label: 'take it back', loud: true, onPress: () => api.unsignGuestbook(who.id).catch(() => slip('That didn’t come out. Try again.')) }],
                }
              : null
          }
          onClose={() => setUnsigning(false)}
        />
      </RoomLookupProvider>
    </InkProvider>
  );
}
