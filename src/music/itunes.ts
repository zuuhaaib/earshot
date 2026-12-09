import type { ArtistHit, MusicSource, Track } from './types';

type ItunesSong = {
  trackId: number;
  trackName: string;
  artistName: string;
  collectionId?: number;
  collectionName?: string;
  /** The album's artist, when it isn't the song's (features, compilations). */
  collectionArtistName?: string;
  releaseDate?: string;
  primaryGenreName?: string;
  artworkUrl100: string;
  previewUrl?: string;
};

const toTrack = (r: ItunesSong): Track => ({
  id: `itunes:${r.trackId}`,
  sourceId: String(r.trackId),
  title: r.trackName,
  artist: r.artistName,
  album: r.collectionName ?? '',
  year: r.releaseDate ? Number(r.releaseDate.slice(0, 4)) : null,
  genre: r.primaryGenreName ?? '',
  artworkUrl: r.artworkUrl100.replace('100x100bb', '600x600bb'),
  previewUrl: r.previewUrl ?? null,
});

type ItunesAlbum = {
  collectionId: number;
  collectionName: string;
  artistName: string;
  releaseDate?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
};

/** The words of a title that matter: no "(Deluxe Edition)", "- Single", or "the". Empty for a title that's all of those. */
const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]| - (single|ep)$/g, ' ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !['the', 'a', 'an', 'and'].includes(w));

/** An album as a record: its own id space, the album's name as the title, no preview clip. */
export const albumToTrack = (r: ItunesAlbum): Track => ({
  id: `itunes-album:${r.collectionId}`,
  sourceId: String(r.collectionId),
  title: r.collectionName,
  artist: r.artistName,
  album: r.collectionName,
  year: r.releaseDate ? Number(r.releaseDate.slice(0, 4)) : null,
  genre: r.primaryGenreName ?? '',
  artworkUrl: (r.artworkUrl100 ?? '').replace('100x100bb', '600x600bb'),
  previewUrl: null,
});

/** The phone's store country from its region setting ("en-US" → US), so search finds what that store sells. Canada if unsure. */
export const storeCountry = (locale = Intl.DateTimeFormat().resolvedOptions().locale) => /[-_]([A-Z]{2})(?![A-Za-z])/.exec(locale)?.[1] ?? 'CA';
const COUNTRY = storeCountry();

/** iTunes Search API: no key, no account. Search, artwork and 30-second previews. */
export const itunes: MusicSource = {
  name: 'iTunes',
  async search(query, opts) {
    const q = query.trim();
    if (!q) return [];
    const limit = opts?.limit ?? 20;
    const url = `https://itunes.apple.com/search?media=music&entity=song&country=${COUNTRY}&limit=${limit}&term=${encodeURIComponent(q)}`;
    const [found, named] = await Promise.all([
      (async () => {
        const res = await fetch(url, { signal: opts?.signal });
        if (!res.ok) throw new Error(`music search failed (${res.status})`);
        return ((await res.json()) as { results: ItunesSong[] }).results;
      })(),
      fromArtistCatalogue(q, opts?.signal).catch(() => []),
    ]);
    const seen = new Set<string>();
    return [...named, ...found]
      .filter((r) => r.trackId && r.trackName)
      .map(toTrack)
      .filter((t) => {
        const same = `${t.artist}
${t.title}
${t.album}`.toLowerCase(); // one song can have two ids (store editions)
        if (seen.has(t.id) || seen.has(same)) return false;
        seen.add(t.id).add(same);
        return true;
      })
      .slice(0, limit);
  },
  async searchAlbums(query, opts) {
    const q = query.trim();
    if (!q) return [];
    const limit = opts?.limit ?? 20;
    const get = async <T>(url: string) => {
      const res = await fetch(url, { signal: opts?.signal });
      if (!res.ok) throw new Error(`album search failed (${res.status})`);
      return ((await res.json()) as { results: T[] }).results;
    };
    const search = <T>(entity: string, n = limit) =>
      get<T>(`https://itunes.apple.com/search?media=music&entity=${entity}&country=${COUNTRY}&limit=${n}&term=${encodeURIComponent(q)}`);
    // Some albums never come up in iTunes' search at all (Death Grips' The Money Store), but they're on the
    // artist's page. Artist search finds the artist even with the album's name in the query, so: their albums
    // whose whole title is in the query, or all of them (singles and EPs last) when the query is just their name.
    const byArtist = async () => {
      const [artist] = await search<{ artistId: number; artistName: string }>('musicArtist', 1);
      if (!artist) return [];
      const all = (await get<ItunesAlbum & { wrapperType: string }>(`https://itunes.apple.com/lookup?id=${artist.artistId}&entity=album&country=${COUNTRY}&limit=200`)).filter(
        (r) => r.wrapperType === 'collection' && r.collectionName,
      );
      const asked = words(q);
      const name = words(artist.artistName);
      if (asked.length && asked.every((w) => name.includes(w))) {
        const small = (r: ItunesAlbum) => / - (single|ep)$/i.test(r.collectionName);
        return [...all.filter((r) => !small(r)), ...all.filter(small)];
      }
      return all.filter((r) => {
        const title = words(r.collectionName);
        return title.length > 0 && title.every((w) => asked.includes(w));
      });
    };
    // iTunes' album search matches loosely ("heavy metal" finds the genre, not Cameron Winter's album),
    // while its song search is sharp: so the albums of the songs it finds come before it.
    const [named, songs, albums] = await Promise.all([byArtist().catch(() => []), search<ItunesSong>('song'), search<ItunesAlbum>('album')]);
    const fromSongs = songs.map((r) => ({ ...r, artistName: r.collectionArtistName ?? r.artistName }) as ItunesAlbum);
    const seen = new Set<string>();
    return [...named, ...fromSongs, ...albums]
      .filter((r) => r.collectionId && r.collectionName && r.artworkUrl100)
      .map(albumToTrack)
      .filter((t) => {
        const same = `${t.artist}\n${t.title}`.toLowerCase(); // one edition can have two ids
        if (seen.has(t.id) || seen.has(same)) return false;
        seen.add(t.id).add(same);
        return true;
      })
      .slice(0, limit);
  },
  async lookup(sourceId) {
    const res = await fetch(`https://itunes.apple.com/lookup?country=${COUNTRY}&id=${encodeURIComponent(sourceId)}`);
    if (!res.ok) return null;
    const json = (await res.json()) as { results: ItunesSong[] };
    return json.results[0]?.trackName ? toTrack(json.results[0]) : null;
  },
  async searchArtists(query, opts) {
    const q = query.trim();
    if (!q) return [];
    // Songs matched on the artist's name, not the artist entity: that has no pictures, and a song's cover does.
    const url =
      `https://itunes.apple.com/search?media=music&entity=song&attribute=artistTerm&country=${COUNTRY}` +
      `&limit=50&term=${encodeURIComponent(q)}`;
    const res = await fetch(url, { signal: opts?.signal });
    if (!res.ok) throw new Error(`artist search failed (${res.status})`);
    return artistsOf(((await res.json()) as { results: ItunesSong[] }).results, opts?.limit ?? 8);
  },
};

/**
 * Songs Apple's search won't bring up at all (it buries some titles, like the Strokes' "Barely Legal"), found the long
 * way: an artist whose whole name is in the search, then their songs whose titles are the rest of it.
 * shortcut: Apple's artist search has to rank that artist in its top 10 for the whole search, which works for
 * "barely legal strokes" but not "strokes barely legal"; try the search's leading and trailing words as names if that matters.
 */
async function fromArtistCatalogue(q: string, signal?: AbortSignal): Promise<ItunesSong[]> {
  const asked = words(q);
  if (asked.length < 2) return [];
  const get = async <T>(url: string) => {
    const res = await fetch(url, { signal });
    return res.ok ? (((await res.json()) as { results?: T[] }).results ?? []) : [];
  };
  const artists = await get<{ artistId: number; artistName: string }>(
    `https://itunes.apple.com/search?media=music&entity=musicArtist&country=${COUNTRY}&limit=10&term=${encodeURIComponent(q)}`,
  );
  const named = artists.filter((a) => titleWords(asked, a.artistName)).slice(0, 2);
  const songs = await Promise.all(
    named.map(async (a) =>
      (await get<ItunesSong & { wrapperType?: string }>(`https://itunes.apple.com/lookup?id=${a.artistId}&entity=song&country=${COUNTRY}&limit=200`)).filter(
        (s) => s.wrapperType === 'track' && s.trackName && titleWords(asked, a.artistName)!.every((w) => words(s.trackName).includes(w)),
      ),
    ),
  );
  return songs.flat().slice(0, 5);
}

/** What's left of a search once the artist's name is taken out, or null when the search doesn't name them, or is only their name. */
export function titleWords(asked: string[], artistName: string): string[] | null {
  const name = words(artistName);
  if (!name.length || !name.every((w) => asked.includes(w))) return null;
  const rest = asked.filter((w) => !name.includes(w));
  return rest.length ? rest : null;
}

/** One entry per artist, in the order iTunes ranked their songs, with the first cover as their picture. */
export function artistsOf(songs: Pick<ItunesSong, 'artistName' | 'artworkUrl100'>[], limit: number): ArtistHit[] {
  const seen = new Map<string, ArtistHit>();
  for (const r of songs) {
    const name = r.artistName?.trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.set(name.toLowerCase(), { name, artworkUrl: r.artworkUrl100 ? r.artworkUrl100.replace('100x100bb', '600x600bb') : null });
  }
  return [...seen.values()].slice(0, limit);
}
