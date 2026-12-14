/** The six emojis you react with, and finding others. */
import { ONE_EMOJI } from '@/data/types';
import { EMOJIS } from './emojiList';

const KEY = 'earshot.reactions';
const USUAL = ['❤️', '😂', '🔥', '😮', '😢', '👍'];

/** Your six, in order. shortcut: kept on this phone, not your account; move them to the profile if people ask for that. */
export function myReactions(): string[] {
  try {
    const saved: unknown = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null');
    if (Array.isArray(saved) && saved.length === USUAL.length && saved.every((e) => ONE_EMOJI.test(e))) return saved;
  } catch {}
  return USUAL;
}

export function keepReactions(row: string[]) {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(row));
  } catch {}
}

/** Puts an emoji in one of the six places. If it's already in the row, the two trade places. */
export function placeEmoji(row: string[], place: number, emoji: string): string[] {
  return row.map((e, i) => (i === place ? emoji : e === emoji ? row[place] : e));
}

/** What the picker shows for a search: an emoji typed on the keyboard comes back as itself. */
export function findEmojis(search: string): string[] {
  const asked = search.trim().toLowerCase();
  if (ONE_EMOJI.test(asked)) return [asked];
  const words = asked.split(/\s+/);
  return EMOJIS.filter((e) => words.every((w) => e.words.includes(w))).map((e) => e.emoji);
}
