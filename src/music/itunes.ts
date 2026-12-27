import type { ArtistHit, MusicSource, Track } from './types';

type ItunesSong = {
  trackId: number;
  trackName: string;
  artistName: string;
  collectionId?: number;
  collectionName?: string;
  /** The album's artist, when it isn't the song's (features, compilations). */
  collectionArtistName?: string;
  trackExplicitness?: string;
  collectionExplicitness?: string;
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
  collectionExplicitness?: string;
  releaseDate?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
};

/** The words of a title that matter: no "(Deluxe Edition)", "- Single", or "the". Empty for a title that's all of those. Keeps the stars in "F**k". */
const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]| - (single|ep)$/g, ' ')
    .split(/[^\p{L}\p{N}*]+/u)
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

const albumSongs = new Map<string, Promise<Track | null>>();
/**
 * A song to play for an album, which has no preview of its own: the top song from it in a search for the artist and
 * album (Apple ranks by popularity), or failing that its first song with a preview. Asked once per album; null if none.
 */
export function albumPreview(album: Pick<Track, 'sourceId' | 'title' | 'artist'>): Promise<Track | null> {
  const known = albumSongs.get(album.sourceId);
  if (known) return known;
  const id = Number(album.sourceId);
  const songs = async (url: string) => {
    const res = await fetch(url);
    return res.ok ? (((await res.json()) as { results?: ItunesSong[] }).results ?? []) : [];
  };
  const pick = (list: ItunesSong[]) => list.find((r) => r.collectionId === id && r.trackId && r.trackName && r.previewUrl);
  const found = (async () => {
    const top = pick(await songs(`https://itunes.apple.com/search?media=music&entity=song&country=${COUNTRY}&limit=50&term=${encodeURIComponent(`${album.artist} ${album.title}`)}`));
    const hit = top ?? pick(await songs(`https://itunes.apple.com/lookup?id=${id}&entity=song&country=${COUNTRY}&limit=50`));
    return hit ? toTrack(hit) : null;
  })().catch(() => {
    albumSongs.delete(album.sourceId); // offline, say: ask again next tap
    return null;
  });
  albumSongs.set(album.sourceId, found);
  return found;
}

type Artist = { artistId: number; artistName: string };

/** The last few artists' song and album lists, by address (artist, store and order), so another search for the same artist doesn't fetch them again. */
const lists = new Map<string, unknown[]>();
const LISTS = 6;
async function listOf<T>(artist: Artist, what: 'song' | 'album', sort: string, signal?: AbortSignal): Promise<T[]> {
  const url = `https://itunes.apple.com/lookup?id=${artist.artistId}&entity=${what}&country=${COUNTRY}&limit=200${sort}`;
  let list = lists.get(url);
  if (!list) {
    const res = await fetch(url, { signal });
    list = res.ok ? (((await res.json()) as { results?: T[] }).results ?? []) : [];
  }
  lists.delete(url); // back in at the end: the one unused longest is first out
  if (list.length) lists.set(url, list);
  if (lists.size > LISTS) lists.delete(lists.keys().next().value!);
  return list as T[];
}

/** One of each: an id, or a title by an artist on an album, only once (stores list some editions twice). */
export const sameTrack = (t: Track) => `${t.artist}\n${t.title}\n${t.album}`.toLowerCase();
const once = (tracks: Track[], limit: number) => {
  const seen = new Set<string>();
  return tracks
    .filter((t) => {
      const same = sameTrack(t);
      if (seen.has(t.id) || seen.has(same)) return false;
      seen.add(t.id).add(same);
      return true;
    })
    .slice(0, limit);
};

/** iTunes Search API: no key, no account. Search, artwork and 30-second previews. */
export const itunes: MusicSource = {
  name: 'iTunes',
  async search(query, opts) {
    const q = query.trim();
    if (!q) return [];
    const limit = opts?.limit ?? 20;
    const url = `https://itunes.apple.com/search?media=music&entity=song&country=${COUNTRY}&limit=${limit}&term=${encodeURIComponent(q)}`;
    const asked = words(q);
    const artists = asked.length < 2 ? [] : artistsIn(q, asked, opts?.signal).catch(() => []); // asked alongside, needed only if the song isn't there
    const res = await fetch(url, { signal: opts?.signal });
    if (!res.ok) throw new Error(`music search failed (${res.status})`);
    const found = ((await res.json()) as { results: ItunesSong[] }).results.filter((r) => r.trackId && r.trackName);
    const answer = (first: ItunesSong[]) => once([...first, ...found].map(toTrack), limit);

    const asTyped = found.filter((r) => r.trackExplicitness !== 'cleaned' && isAsTyped(asked, r.artistName, r.trackName));
    if (asTyped.length) return answer(asTyped);
    const named = (await artists).slice(0, 2);
    const stuck = found.length < 3;
    if (asked.length < 2 || (!named.length && !stuck)) return answer([]);
    if (found.length) opts?.onFirst?.(answer([]));
    return answer(await fromArtistCatalogue(asked, named, stuck, opts?.signal).catch(() => []));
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
    // iTunes' album search matches loosely ("heavy metal" finds the genre, not Cameron Winter's album),
    // while its song search is sharp: so the albums of the songs it finds come before it.
    const [artist, songs, albums] = await Promise.all([
      search<Artist>('musicArtist', 1).then((r) => r[0]).catch(() => undefined),
      search<ItunesSong>('song'),
      search<ItunesAlbum>('album'),
    ]);
    const asked = words(q);
    const real = (r: ItunesAlbum) => !!(r.collectionId && r.collectionName && r.artworkUrl100);
    const found = [...songs.map((r) => ({ ...r, artistName: r.collectionArtistName ?? r.artistName }) as ItunesAlbum), ...albums].filter(real);
    const answer = (first: ItunesAlbum[]) => once([...first.filter(real), ...found].map(albumToTrack), limit);

    const asTyped = found.filter((r) => r.collectionExplicitness !== 'cleaned' && isAsTyped(asked, r.artistName, r.collectionName));
    if (asTyped.length) return answer(asTyped);
    if (!artist) return answer([]);
    // Some albums never come up in iTunes' search at all (Death Grips' The Money Store), but they're on the
    // artist's page. Artist search finds the artist even with the album's name in the query, so: their albums
    // whose whole title is in the query, or all of them (singles and EPs last) when the query is just their name.
    const name = words(artist.artistName);
    const justName = asked.length > 0 && asked.every((w) => name.includes(w));
    if (found.length && !justName) opts?.onFirst?.(answer([])); // for just a name the whole list is the answer, so wait for it
    const all = (await listOf<ItunesAlbum & { wrapperType: string }>(artist, 'album', '', opts?.signal).catch(() => [])).filter(
      (r) => r.wrapperType === 'collection' && r.collectionName,
    );
    if (justName) {
      const small = (r: ItunesAlbum) => / - (single|ep)$/i.test(r.collectionName);
      return answer([...all.filter((r) => !small(r)), ...all.filter(small)]);
    }
    return answer(
      all.filter((r) => {
        const title = words(r.collectionName);
        return title.length > 0 && title.every((w) => asked.includes(w));
      }),
    );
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

/** Artists whose whole name is in the search, with something else typed besides. */
async function artistsIn(term: string, asked: string[], signal?: AbortSignal): Promise<Artist[]> {
  const res = await fetch(`https://itunes.apple.com/search?media=music&entity=musicArtist&country=${COUNTRY}&limit=10&term=${encodeURIComponent(term)}`, { signal });
  if (!res.ok) return [];
  return (((await res.json()) as { results?: Artist[] }).results ?? []).filter((a) => titleWords(asked, a.artistName));
}

/**
 * Songs Apple's search won't bring up at all (it buries some titles, like the Strokes' "Barely Legal"), found the long
 * way: an artist whose whole name is in the search (`named`), then their songs whose titles are the rest of it.
 * With a swear word in the search Apple often finds nothing, not even the artist. So when it came back nearly empty
 * (`stuck`), the first and last words are tried as the artist's name.
 * shortcut: names of three words or more are only tried after a "by"; try more if people miss songs that way.
 */
async function fromArtistCatalogue(asked: string[], named: Artist[], stuck: boolean, signal?: AbortSignal): Promise<ItunesSong[]> {
  if (!named.length) {
    const by = asked.lastIndexOf('by');
    const guesses = [by > 0 ? asked.slice(by + 1) : [], asked.slice(-1), asked.slice(-2), asked.slice(0, 1), asked.slice(0, 2)].map((g) => g.join(' '));
    const hits = await Promise.all([...new Set(guesses)].filter(Boolean).map(async (g) => (await artistsIn(g, asked, signal))[0]));
    named = [...new Map(hits.filter(Boolean).map((a) => [a.artistId, a])).values()];
  }
  // Apple lists at most 200 songs, the most popular in that store; their newest 200 can hold one that missed the cut
  const songs = await Promise.all(
    named.flatMap((a) =>
      (stuck ? ['', '&sort=recent'] : ['']).map(async (sort) =>
        (await listOf<ItunesSong & { wrapperType?: string }>(a, 'song', sort, signal)).filter(
          (s) => s.wrapperType === 'track' && s.trackName && titleHas(s.trackName, titleWords(asked, a.artistName)!),
        ),
      ),
    ),
  );
  // the song itself has the shortest title; remixes, live versions and DJ mixes add to it
  return [...new Map(songs.flat().map((s) => [s.trackId, s])).values()].sort((a, b) => a.trackName.length - b.trackName.length).slice(0, 5);
}

/** What a title can say in brackets and still be the song itself; "(Live)", "(Remix)" and anything unknown can't. */
const STILL_IT = /^(feat\.?|ft\.?|featuring|with) |\b(remaster(ed)?|explicit|deluxe|expanded|album version)\b/i;
const NOT_IT = /\b(live|(re)?mix(es|ed)?|edit|acoustic|instrumental|karaoke|demos?|cover|sped|slowed)\b/i;

/**
 * Whether a result is surely what was typed: every word is the artist's whole name or the whole title, and it's not
 * another version. A "no" only means looking further, so when in doubt it's no.
 */
export function isAsTyped(asked: string[], artistName: string, title: string): boolean {
  const rest = titleWords(asked, artistName);
  const inTitle = words(title);
  if (!rest || rest.length !== inTitle.length || !rest.every((w) => inTitle.some((t) => t.length === w.length && titleHas(t, [w])))) return false;
  return (title.match(/\(.*?\)|\[.*?\]/g) ?? []).every((b) => STILL_IT.test(b.slice(1, -1)) && !NOT_IT.test(b));
}

/** Whether every word typed starts a word of the title. A star stands for any letter: some stores write "F**k". */
export function titleHas(title: string, typed: string[]): boolean {
  const inTitle = words(title);
  return typed.every((w) => inTitle.some((t) => t.length >= w.length && [...w].every((c, i) => c === t[i] || c === '*' || t[i] === '*')));
}

/** What's left of a search once the artist's name is taken out, or null when the search doesn't name them, or is only their name. */
export function titleWords(asked: string[], artistName: string): string[] | null {
  const name = words(artistName);
  if (!name.length || !name.every((w) => asked.includes(w))) return null;
  const rest = asked.filter((w) => !name.includes(w) && w !== 'by');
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
