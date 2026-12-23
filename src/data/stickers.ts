import type { Sticker } from './types';

/** Where each guestbook note is right now, by who signed it. */
export type NoteSpots = Record<string, { x: number; y: number }>;

/** The note a sticker lands on: the lowest one that starts above the sticker's middle, or the first if it's above them all. */
export function noteUnder(middle: number, notes: NoteSpots): Sticker['on'] {
  const down = Object.entries(notes).sort(([, a], [, b]) => a.y - b.y);
  const hit = down.findLast(([, n]) => n.y <= middle) ?? down[0];
  return hit && { id: hit[0], ...hit[1] };
}

/** How far a sticker's note has moved since it was stuck on: new guests sign above it, and buttons make notes taller. */
export function noteMoved(s: Pick<Sticker, 'on'>, notes: NoteSpots) {
  const now = s.on && notes[s.on.id];
  return now && s.on ? { x: now.x - s.on.x, y: now.y - s.on.y } : { x: 0, y: 0 };
}
