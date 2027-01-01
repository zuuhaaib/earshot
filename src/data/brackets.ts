/** Words for brackets: which round it is, and how long is left. */
import type { Bracket, BracketKind, NextBracket } from './types';
import type { Track } from '@/music/types';

/** "the final", "the semifinals", "the quarterfinals", else "round of 16". */
export function roundName(round: number, rounds: number): string {
  const left = rounds - round; // rounds after this one
  if (left === 0) return 'the final';
  if (left === 1) return 'the semifinals';
  if (left === 2) return 'the quarterfinals';
  return `round of ${2 ** (left + 1)}`;
}

/** "2 days", "5 hr", "40 min", "a minute" until `at`. */
export function timeLeft(at: number, now = Date.now()): string {
  const m = Math.max(1, Math.ceil((at - now) / 60_000));
  if (m < 2) return 'a minute';
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} hr`;
  return `${Math.round(h / 24)} days`;
}

/** An artist bracket's entries are carried by one of their songs: show the artist, not the song. */
export function shown(kind: BracketKind, track: Track): Track {
  return kind === 'artist' ? { ...track, title: track.artist, artist: 'artist', album: '' } : track;
}

/** The matchup open for votes right now, if there is one. */
export const liveMatchup = (b: Bracket) => (b.champion ? undefined : b.matchups.find((m) => m.play === b.playing && !m.closed));
/** Whether you've put one in. Hosts have no count, so look for theirs. */
export const hasNominated = (n: NextBracket) => (n.nomsLeft === null ? n.noms.some((x) => x.mine) : n.nomsLeft < 3);
