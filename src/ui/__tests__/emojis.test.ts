import { ONE_EMOJI } from '@/data/types';
import { findEmojis, myReactions, placeEmoji } from '../myEmojis';
import { EMOJIS } from '../emojiList';

it('everything in the picker is one emoji, listed once', () => {
  expect(EMOJIS.filter((e) => !ONE_EMOJI.test(e.emoji) || !e.words)).toEqual([]);
  expect(new Set(EMOJIS.map((e) => e.emoji)).size).toBe(EMOJIS.length);
  expect(myReactions().every((e) => EMOJIS.some((x) => x.emoji === e))).toBe(true);
});

it('finds by any words, or hands back an emoji you typed', () => {
  expect(findEmojis('laugh')).toContain('😂');
  expect(findEmojis('flag canada')).toEqual(['🇨🇦']);
  expect(findEmojis(' 🤷🏾‍♀️ ')).toEqual(['🤷🏾‍♀️']);
  expect(findEmojis('')).toHaveLength(EMOJIS.length);
});

it('swaps one of the six, and trades places with one already there', () => {
  expect(placeEmoji(['a', 'b', 'c'], 0, 'z')).toEqual(['z', 'b', 'c']);
  expect(placeEmoji(['a', 'b', 'c'], 0, 'c')).toEqual(['c', 'b', 'a']);
});
