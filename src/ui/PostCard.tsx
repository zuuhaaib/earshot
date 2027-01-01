/**
 * A song someone posted, with why. The City tab's notice boards are made of these, and a quiet Nearby borrows a few.
 */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useApi, type CityPost } from '@/data';
import { cityOf } from '@/data/places';
import { colors, tilt } from '@/theme';
import { Card, InkLink, PinBadge, PosterButton, Tape, Txt } from '@/ui/print';
import { Sleeve } from '@/ui/Sleeve';
import { useSlip } from '@/ui/Slip';
import { SEND_LABEL } from '@/ui/SongCard';
import { useSave } from '@/ui/useSave';

/** The heart on a post or a tape: tap to like. On your own it opens who liked it, if there's a page for that, and stays away until somebody has. */
export function LikeHeart({ post, like, onWho }: { post: Pick<CityPost, 'mine' | 'liked' | 'likes' | 'person'>; like: (on: boolean) => Promise<void>; onWho?: () => void }) {
  const slip = useSlip();
  // what you just tapped, shown before the server has answered
  const [tapped, setTapped] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const size = useSharedValue(1);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: size.get() }] }));
  const liked = tapped ?? post.liked;
  const count = post.likes + Number(liked) - Number(post.liked);
  if (post.mine && !count) return null;

  const tap = () => {
    if (busy) return;
    const on = !liked;
    setTapped(on);
    setBusy(true);
    if (on) size.set(withSequence(withTiming(1.35, { duration: 90 }), withSpring(1, { damping: 9, stiffness: 320 })));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    like(on)
      .catch(() => {
        setTapped(null);
        slip('That like didn’t go through. Try again.');
      })
      .finally(() => setBusy(false));
  };
  const likes = `${count} ${count === 1 ? 'like' : 'likes'}`;

  return (
    <Pressable
      onPress={post.mine ? onWho : tap}
      disabled={post.mine && !onWho}
      accessibilityRole="button"
      accessibilityLabel={post.mine ? (onWho ? `${likes}. See who` : likes) : `Like ${post.person.name}’s post. ${likes}`}
      accessibilityState={post.mine ? undefined : { selected: liked }}
      hitSlop={10}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 38, paddingLeft: 6 }}
    >
      <Animated.View style={pop}>
        <Svg width={26} height={24} viewBox="0 0 26 24">
          <Path
            d="M13 21.5 C6 16 2 12.2 2 7.8 C2 4.4 4.5 2 7.6 2 C10 2 12 3.3 13 5.4 C14 3.3 16 2 18.4 2 C21.5 2 24 4.4 24 7.8 C24 12.2 20 16 13 21.5 Z"
            fill={liked || post.mine ? colors.tomato : 'none'}
            stroke={colors.ink}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>
      {count ? (
        <Txt variant="titleSm" style={post.mine && !!onWho && { textDecorationLine: 'underline' }}>
          {String(count)}
        </Txt>
      ) : null}
    </Pressable>
  );
}

/** The speech bubble on a post: opens the comments. Hidden on a server that doesn't have them yet. */
function CommentBubble({ post }: { post: CityPost }) {
  if (post.comments === undefined) return null;
  const n = post.comments;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/comments/[id]', params: { id: post.id } })}
      accessibilityRole="button"
      accessibilityLabel={n ? `${n} ${n === 1 ? 'comment' : 'comments'}. Open them` : 'Comment on this post'}
      hitSlop={10}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 38, paddingLeft: 6 }}
    >
      <Svg width={26} height={24} viewBox="0 0 26 24">
        <Path
          d="M4 3 H22 C23.1 3 24 3.9 24 5 V15 C24 16.1 23.1 17 22 17 H11 L6 21.5 V17 H4 C2.9 17 2 16.1 2 15 V5 C2 3.9 2.9 3 4 3 Z"
          fill="none"
          stroke={colors.ink}
          strokeWidth={2}
          strokeLinejoin="round"
        />
      </Svg>
      {n ? <Txt variant="titleSm">{String(n)}</Txt> : null}
    </Pressable>
  );
}

export const PostCard = React.memo(function PostCard({
  post,
  posted,
  showCity,
  onOpenArtist,
}: {
  post: CityPost;
  /** How long ago, in words: handed in so it moves on even when nothing else about the post has. */
  posted: string;
  showCity: boolean;
  onOpenArtist: (artist: string) => void;
}) {
  const api = useApi();
  const slip = useSlip();
  const [saved, toggleSave] = useSave(post.track, post.saved);
  const [sure, setSure] = useState(false);
  const first = post.person.name.split(' ')[0];
  const { link } = post;

  return (
    <View style={{ marginBottom: 24 }}>
      <Card rotate={tilt(post.id + 'post', 1.2)} innerStyle={{ padding: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable
            onPress={() => router.push({ pathname: '/room/[id]', params: { id: post.person.id } })}
            accessibilityRole="button"
            accessibilityLabel={`Open ${post.person.name}'s room`}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
          >
            <PinBadge label={post.person.badge} color={post.person.badgeColor} size={38} rotate={tilt(post.person.id, 9)} />
            <View style={{ flex: 1 }}>
              <Txt variant="titleSm" numberOfLines={1}>
                {post.mine ? 'You' : post.person.name}
              </Txt>
              {/* wraps for a long city, with the time kept in one piece */}
              <Txt variant="meta" tone="soft">
                {showCity ? `posted to ${post.city}` : 'posted'}{'\u00a0· '}{posted.replace(/ /g, '\u00a0')}
              </Txt>
            </View>
          </Pressable>
          <CommentBubble post={post} />
          <LikeHeart post={post} like={(on) => api.likePost(post.id, on)} onWho={() => router.push({ pathname: '/likes/[id]', params: { id: post.id } })} />
        </View>

        {/* the reason comes first: that's the post */}
        <View style={{ marginTop: 16, marginHorizontal: 2 }}>
          <View style={{ backgroundColor: colors.highlighter, paddingHorizontal: 12, paddingTop: 13, paddingBottom: 9, transform: [{ rotate: `${tilt(post.id + 'n', 0.9)}deg` }] }}>
            <Txt variant="hand">{post.note}</Txt>
          </View>
          <Tape rotate={-5} width={56} style={{ top: -9, left: '12%' }} />
        </View>

        <View style={{ flexDirection: 'row', gap: 6, marginTop: 16 }}>
          <Sleeve track={post.track} size={84} />
          <View style={{ flex: 1, justifyContent: 'center', paddingLeft: 2 }}>
            <Txt variant="title" numberOfLines={2} style={{ fontSize: 19, lineHeight: 23 }}>
              {post.track.title}
            </Txt>
            <Txt variant="bodyItalic" numberOfLines={1}>
              {post.track.artist}
            </Txt>
            <Txt variant="meta" tone="soft" numberOfLines={1} style={{ marginTop: 2 }}>
              {post.track.album}
            </Txt>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
          {post.mine ? (
            <PosterButton
              label={sure ? 'tap again to take it down' : 'take it down'}
              kind="plain"
              small
              style={{ flex: 1 }}
              onPress={() => {
                if (!sure) {
                  setSure(true);
                  setTimeout(() => setSure(false), 4000);
                  return;
                }
                api.removePost(post.id).then(
                  () => slip('Taken down. The city will cope.'),
                  () => slip('Couldn’t take that down. Try again.'),
                );
              }}
            />
          ) : (
            <PosterButton
              label={link.kind === 'none' ? `send ${first.toLowerCase()} a song` : SEND_LABEL[link.kind]}
              kind={link.kind === 'sent' ? 'plain' : 'primary'}
              small
              style={{ flex: 1 }}
              onPress={() => {
                if (link.kind === 'chat') router.push({ pathname: '/chat/[id]', params: { id: link.id } });
                else if (link.kind === 'none') router.push({ pathname: '/send/[id]', params: { id: post.person.id, artist: post.track.artist } });
                else router.navigate('/inbox');
              }}
            />
          )}
          <PosterButton
            label={saved ? 'saved' : 'save'}
            kind="plain"
            small
            accessibilityState={{ selected: saved }}
            style={{ minWidth: 84 }}
            onPress={toggleSave}
          />
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 14 }}>
          <InkLink label={`${post.track.artist} · ${cityOf(post.city)}`} onPress={() => onOpenArtist(post.track.artist)} style={{ flexShrink: 1 }} />
          {post.mine ? null : (
            <View style={{ flexDirection: 'row', gap: 24 }}>
              {link.kind === 'none' || link.kind === 'chat' ? (
                <Pressable
                  onPress={() => router.push({ pathname: '/send/[id]', params: { id: post.person.id, reply: 'post', track: JSON.stringify(post.track) } })}
                  accessibilityRole="link"
                  accessibilityLabel={`Message ${first} about this post`}
                  hitSlop={12}
                >
                  <Txt variant="meta" style={{ textDecorationLine: 'underline' }}>
                    message
                  </Txt>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => router.push({ pathname: '/safety/[id]', params: { id: post.person.id, kind: 'post', cid: post.id } })}
                accessibilityRole="link"
                accessibilityLabel="Report this post"
                hitSlop={12}
              >
                <Txt variant="meta" tone="faint" style={{ textDecorationLine: 'underline' }}>
                  report
                </Txt>
              </Pressable>
            </View>
          )}
        </View>
      </Card>
    </View>
  );
});
