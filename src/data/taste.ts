/**
 * Taste match, the same sum as the server's get_taste_match: shared artists over the smaller list,
 * square-rooted so a handful in common already reads as something, then lifted
 * (app.match_percent). Used for phone-only earshot.
 */
import type { TasteMatch } from './types';

export function scoreTaste(mine: string[], theirs: string[], basis: TasteMatch['basis'], sameSong: string | null): TasteMatch {
  const lower = (xs: string[]) => new Set(xs.map((x) => x.toLowerCase()));
  const a = lower(mine);
  const seen = new Set<string>();
  const shared = theirs.filter((t) => a.has(t.toLowerCase()) && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()));
  const small = Math.min(a.size, lower(theirs).size);
  const s = Math.sqrt(shared.length / small);
  return {
    score: small >= 3 ? Math.min(99, Math.round(100 * (s + 0.6 * s * (1 - s)))) : null,
    basis,
    confidence: small < 3 ? 'none' : small < 20 ? 'thin' : 'solid',
    shared: shared.slice(0, 3),
    roots: [], // long-time favourites need Last.fm, which phone-only earshot doesn't have
    sameSong,
  };
}
