/** Tapes: playlists people made, from everywhere, and people asking for one. */
import React, { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi, useLive } from '@/data';
import { linkPlace } from '@/data/tapes';
import type { Tape } from '@/data/types';
import { colors, tilt } from '@/theme';
import { BackLink } from '@/ui/Field';
import { LikeHeart } from '@/ui/PostCard';
import { Card, Heading, Holdable, Paper, PinBadge, PosterButton, Stamp, Txt } from '@/ui/print';
import { Sheet } from '@/ui/Sheet';
import { SkeletonRows } from '@/ui/Skeleton';
import { useSlip } from '@/ui/Slip';
import { Cover } from '@/ui/Cover';
import { ago } from '@/ui/SongPicker';
import { usePull } from '@/ui/usePull';

const SHOWS = [
  { label: 'all', asking: null },
  { label: 'tapes', asking: false },
  { label: 'asks', asking: true },
] as const;
const many = (n: number, one: string, more: string) => `${n}\u00a0${n === 1 ? one : more}`;

function TapeCard({ tape, onHold }: { tape: Tape; onHold: (tape: Tape) => void }) {
  const api = useApi();
  const by = tape.mine ? 'you' : tape.person.name;
  const replies = tape.replies ? many(tape.replies, 'reply', 'replies') : 'no replies yet';
  return (
    <View style={{ marginTop: 18 }}>
      <Holdable
        pop={1.02}
        onPress={() => router.push({ pathname: '/tape/[id]', params: { id: tape.id } })}
        onLongPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          onHold(tape);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${tape.asking ? 'Asking: ' : ''}${tape.title}, from ${by}. ${replies}`}
        accessibilityHint={tape.mine ? 'Hold to delete it' : 'Hold to report it'}
      >
        <Card rotate={tilt(tape.id + 'tape', 0.9)} innerStyle={{ padding: 14 }}>
          {tape.asking ? (
            <Stamp filled color={colors.teal} rotate={-3} style={{ alignSelf: 'flex-start', marginBottom: 8 }}>
              asking
            </Stamp>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 14 }}>
            {tape.link ? <Cover url={tape.cover} size={88} /> : null}
            <View style={{ flex: 1 }}>
              <Txt variant="title">{tape.title}</Txt>
              {tape.note ? (
                <Txt variant="body" numberOfLines={3} style={{ marginTop: 4 }}>
                  {tape.note}
                </Txt>
              ) : null}
              {tape.link ? (
                <Txt variant="meta" tone="soft" style={{ marginTop: 4 }}>
                  {`on ${linkPlace(tape.link)}`}
                </Txt>
              ) : null}
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, minHeight: 38, paddingRight: 62 }}>
            <PinBadge label={tape.person.badge} color={tape.person.badgeColor} size={26} rotate={tilt(tape.person.id, 9)} />
            <Txt variant="meta" tone="soft" style={{ flex: 1 }}>
              {`${by} · ${ago(tape.postedAt).replace(/ /g, '\u00a0')} · ${replies}`}
            </Txt>
          </View>
        </Card>
      </Holdable>
      {/* beside the card's own button, not inside it, so a screen reader can reach it */}
      <View style={{ position: 'absolute', right: 20, bottom: 19 }}>
        <LikeHeart post={tape} like={(on) => api.likeTape(tape.id, on)} />
      </View>
    </View>
  );
}

export default function Tapes() {
  const insets = useSafeAreaInsets();
  const [asking, setAsking] = useState<boolean | null>(null);
  const { data: tapes, error, reload } = useLive((a) => a.getTapes(asking), ['city'], [asking]);
  const refreshControl = usePull(reload);
  const api = useApi();
  const slip = useSlip();
  const [held, setHeld] = useState<Tape | null>(null);

  return (
    <Paper>
      <FlatList
        data={tapes ?? []}
        keyExtractor={(t) => t.id}
        renderItem={({ item }) => <TapeCard tape={item} onHold={setHeld} />}
        refreshControl={refreshControl}
        initialNumToRender={6}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: insets.bottom + 36, paddingHorizontal: 20, width: '100%', maxWidth: 560, alignSelf: 'center' }}
        ListHeaderComponent={
          <View>
            <BackLink />
            <Heading style={{ marginTop: 18 }} kicker="playlists, from everyone">
              tapes
            </Heading>
            <Txt variant="body" tone="soft" style={{ marginBottom: 10 }}>
              Share your playlists and find new ones. Need one for something? Ask, and people will send you theirs.
            </Txt>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
              <PosterButton label="post a tape" small onPress={() => router.push('/new-tape')} style={{ flex: 1 }} />
              <PosterButton label="ask for one" kind="plain" small onPress={() => router.push({ pathname: '/new-tape', params: { ask: '1' } })} style={{ flex: 1 }} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              {SHOWS.map((s) => (
                <Pressable
                  key={s.label}
                  onPress={() => setAsking(s.asking)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: s.asking === asking }}
                  style={{
                    borderWidth: 2,
                    borderColor: colors.ink,
                    backgroundColor: s.asking === asking ? colors.highlighter : colors.card,
                    borderRadius: 3,
                    paddingHorizontal: 14,
                    minHeight: 40,
                    justifyContent: 'center',
                  }}
                >
                  <Txt variant="titleSm">{s.label}</Txt>
                </Pressable>
              ))}
            </View>
          </View>
        }
        ListEmptyComponent={
          tapes ? (
            <Card rotate={-0.8} style={{ marginTop: 22 }} innerStyle={{ padding: 16 }}>
              <Txt variant="title">{asking ? 'Nobody’s asking.' : 'No tapes yet.'}</Txt>
              <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
                {asking ? 'Need a playlist for something? Ask, and see what people come back with.' : 'You’ve got a playlist you’re a bit too proud of. Go first.'}
              </Txt>
            </Card>
          ) : error ? (
            <Txt variant="body" tone="soft" style={{ marginTop: 22 }}>
              The tapes didn’t load. Pull down to try again.
            </Txt>
          ) : (
            <SkeletonRows n={3} round />
          )
        }
      />
      <Sheet
        spec={
          held && {
            title: held.title,
            note: held.mine ? 'If you delete it, the replies go with it. There’s no undo.' : undefined,
            actions: [
              held.mine
                ? { label: 'delete it', loud: true, onPress: () => void api.removeTape(held.id).then(() => slip('Deleted.'), () => slip('Couldn’t delete that. Try again.')) }
                : { label: 'report', onPress: () => router.push({ pathname: '/safety/[id]', params: { id: held.person.id, kind: 'tape', cid: held.id } }) },
            ],
          }
        }
        onClose={() => setHeld(null)}
      />
    </Paper>
  );
}
