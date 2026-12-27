/**
 * What people everywhere have been posting lately, for when there's hardly anyone nearby: proof that somebody's
 * here, and the way in to the World board. Only in a language the phone's owner reads, since it can be the first thing
 * they see; nothing at all if there's none.
 */
import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useLive } from '@/data';
import { enoughToRead, readable } from '@/data/language';
import { ago } from '@/data/ago';
import { EVERYWHERE } from '@/data/places';
import { PostCard } from '@/ui/PostCard';
import { Heading, PosterButton } from '@/ui/print';

const openArtist = (name: string) => router.push({ pathname: '/artist/[name]', params: { name, scope: EVERYWHERE } });

export function WorldPosts() {
  const { data } = useLive((a) => enoughToRead((newest) => a.getCityFeed(EVERYWHERE, newest)), ['city', 'inbox']);
  const board = data?.posts ?? [];
  const posts = readable(board.filter((p) => !p.mine), 3);
  if (!posts.length) return null;
  // The World board, carrying on from the last one here (from the top if that's all there is). A fresh `world` each
  // time, so City goes there even if it was sent before.
  const next = board[board.indexOf(posts[posts.length - 1]) + 1]?.id ?? '';
  const carryOn = () => router.navigate({ pathname: '/city', params: { world: String(Date.now()), post: next } });

  return (
    <View style={{ marginTop: 30 }}>
      <Heading>meanwhile, on earshot</Heading>
      {posts.map((p) => (
        <PostCard key={p.id} post={p} posted={ago(p.postedAt)} showCity onOpenArtist={openArtist} />
      ))}
      <PosterButton label="see what everyone’s posting" onPress={carryOn} />
    </View>
  );
}
