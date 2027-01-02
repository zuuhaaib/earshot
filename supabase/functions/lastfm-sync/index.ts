// earshot: keeps people's song in step with Last.fm while their app is closed.
//
// A phone can only follow Last.fm while earshot is open. This function runs every
// minute on a schedule: it asks the database who is sharing with Last.fm linked,
// asks Last.fm what each of them has on, and puts the song on (or takes it off)
// in the database, the same way the phone would.
//
// It also checks new songs' details against Apple (checkSongs, below).
//
// Setting it up (Supabase dashboard):
//   1. Run supabase/schema.sql again (it adds what this needs).
//   2. Edge Functions → Secrets: add CRON_SECRET, any long random string. LASTFM_API_KEY is already there.
//   3. Deploy this file as a function named exactly "lastfm-sync", with "Verify JWT" OFF
//      (the schedule calls it with CRON_SECRET instead of a login).
//   4. Integrations → Cron → Create job: every minute (* * * * *), type "Supabase Edge Function",
//      POST to lastfm-sync, with a header  x-earshot-cron: <the same CRON_SECRET>.
//
// The matching below mirrors src/lastfm/match.ts and src/spotify/match.ts in the app;
// change both together. (A single file, so it can be pasted into the dashboard.)

const LASTFM = 'https://ws.audioscrobbler.com/2.0/';
// shortcut: 4 Last.fm calls a second (it publishes no limit; about 5 is the usual advice), and no new people after 45 seconds,
// so a run ends before the next one starts. That's about 200 checks a minute; past that everyone waits a little longer.
const AT_ONCE = 4;
const PER_CHUNK = 20;
const RUN_MS = 45_000;
const PLACEHOLDER = '2a96cbd8b46e442fc41c2b86b821562f'; // Last.fm's grey star when it has no cover

export type Playing = { key: string; title: string; artist: string; album: string; artworkUrl: string };
export type Track = {
  id: string;
  sourceId: string;
  title: string;
  artist: string;
  album: string;
  year: number | null;
  genre: string;
  artworkUrl: string;
  previewUrl: string | null;
};
type Text = { '#text'?: string } | string | undefined;
const text = (v: Text) => (typeof v === 'string' ? v : (v?.['#text'] ?? '')).trim();

/** What a user.getRecentTracks answer says is on right now, or null. */
export function readNowPlaying(json: unknown): Playing | null {
  const list = (json as { recenttracks?: { track?: unknown } } | null)?.recenttracks?.track;
  const first = (Array.isArray(list) ? list[0] : list) as
    | { name?: string; artist?: Text | { name?: string }; album?: Text; image?: { '#text'?: string }[]; '@attr'?: { nowplaying?: string } }
    | undefined;
  if (!first || first['@attr']?.nowplaying !== 'true') return null;
  const title = (first.name ?? '').trim();
  const artist = text(first.artist as Text) || ((first.artist as { name?: string } | undefined)?.name ?? '').trim();
  if (!title || !artist) return null;
  const covers = (first.image ?? []).map((i) => (i['#text'] ?? '').trim()).filter((u) => u && !u.includes(PLACEHOLDER));
  return { key: `${artist.toLowerCase()}|${title.toLowerCase()}`, title, artist, album: text(first.album), artworkUrl: covers[covers.length - 1] ?? '' };
}

// A song scrobbled as finished carries the time it started, so this allows for most of it plus the one on now.
const JUST_MS = 15 * 60_000;

/** The song that finished in the last few minutes, for someone whose app never tells Last.fm what's on right now. */
export function readJustPlayed(json: unknown, now = Date.now()): Playing | null {
  const list = (json as { recenttracks?: { track?: unknown } } | null)?.recenttracks?.track;
  const last = (Array.isArray(list) ? list[0] : list) as { date?: { uts?: string } } | undefined;
  const started = Number(last?.date?.uts) * 1000;
  if (!(started > now - JUST_MS && started <= now + 60_000)) return null; // old, or a phone sending a day's songs at once
  return readNowPlaying({ recenttracks: { track: { ...last, '@attr': { nowplaying: 'true' } } } });
}

/** When each finished play of this song started, newest first, back to the last different song. */
export function startsOf(json: unknown, key: string): number[] {
  const list = (json as { recenttracks?: { track?: unknown } } | null)?.recenttracks?.track;
  const starts: number[] = [];
  for (const t of (Array.isArray(list) ? list : list ? [list] : []) as { date?: { uts?: string }; '@attr'?: { nowplaying?: string } }[]) {
    if (t['@attr']?.nowplaying === 'true') continue; // on now: it has no start time yet
    if (readNowPlaying({ recenttracks: { track: { ...t, '@attr': { nowplaying: 'true' } } } })?.key !== key) break;
    const started = Number(t.date?.uts) * 1000;
    if (started > 0) starts.push(started);
  }
  return starts;
}

const norm = (s: string) => {
  const bare = s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // accents
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, ' ') // "(Remastered 2011)", "[Live]"
    .replace(/\s-\s.*$/, ' ') // " - 2011 Remaster"
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ') // letters of any alphabet stay
    .trim();
  return bare || s.trim().toLowerCase(); // an artist called "!!!" is still somebody
};

/** The same song from iTunes if it's a confident match, else Last.fm's own details, else null (no cover anywhere). */
export function pickTrack(playing: Playing, candidates: Track[]): Track | null {
  const title = norm(playing.title);
  const artist = norm(playing.artist);
  const sameArtist = (t: Track) => norm(t.artist).includes(artist) || artist.includes(norm(t.artist));
  const match =
    candidates.find((t) => sameArtist(t) && norm(t.title) === title) ??
    candidates.find((t) => sameArtist(t) && (norm(t.title).startsWith(title) || title.startsWith(norm(t.title))));
  if (match) return match;
  if (!playing.artworkUrl) return null;
  const id = `lastfm:${playing.key.replace(/[^\p{L}\p{M}\p{N}|]+/gu, '-')}`;
  return { id, sourceId: id, title: playing.title, artist: playing.artist, album: playing.album, year: null, genre: '', artworkUrl: playing.artworkUrl, previewUrl: null };
}

type ItunesSong = { trackId: number; trackName: string; artistName: string; collectionName?: string; releaseDate?: string; primaryGenreName?: string; artworkUrl100: string; previewUrl?: string };

/** `country`: the person's own store ('US', 'GB'…), so a release only out there still matches. Null: Apple said no. */
async function itunes(term: string, country: string): Promise<Track[] | null> {
  try {
    const res = await fetch(`https://itunes.apple.com/search?media=music&entity=song&country=${country}&limit=8&term=${encodeURIComponent(term)}`);
    if (!res.ok) return null;
    const json = (await res.json()) as { results: ItunesSong[] };
    return json.results
      .filter((r) => r.trackId && r.trackName && r.artworkUrl100)
      .map((r) => ({
        id: `itunes:${r.trackId}`,
        sourceId: String(r.trackId),
        title: r.trackName,
        artist: r.artistName,
        album: r.collectionName ?? '',
        year: r.releaseDate ? Number(r.releaseDate.slice(0, 4)) : null,
        genre: r.primaryGenreName ?? '',
        artworkUrl: r.artworkUrl100.replace('100x100bb', '600x600bb'),
        previewUrl: r.previewUrl ?? null,
      }));
  } catch {
    return null;
  }
}

async function rpc(fn: string, args: Record<string, unknown>): Promise<unknown> {
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  // a legacy service key is a JWT and goes in Authorization too; a new sb_secret_ key goes in apikey only
  const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args) });
  if (!res.ok) throw new Error(`${fn}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

// The stores of the countries earshot is in (COUNTRIES in src/data/places.ts); anything else looks in Canada's.
const STORES = ['CA', 'US', 'GB', 'IE', 'AU', 'NZ', 'SG', 'AE', 'DE', 'FR', 'ES', 'PT', 'AT', 'NO', 'PL', 'IN', 'PK', 'PH', 'NL', 'SE', 'DK', 'FI', 'MY', 'BR', 'CO', 'MX', 'IT', 'BE', 'CH', 'CZ', 'RO', 'AR', 'CL', 'PE', 'GR'];
/** `finished`: Last.fm hasn't shown a song of theirs as playing in 14 days, so go by the one they just finished.
 * `since`: when the last play of their song that's been counted started. */
type Due = { id: string; user: string; key: string | null; country?: string; finished?: boolean; since?: number };

/** The artist names in a user.getTopArtists answer, most-played first. */
export function readTopArtists(json: unknown): string[] {
  const list = (json as { topartists?: { artist?: unknown } } | null)?.topartists?.artist;
  const artists = (Array.isArray(list) ? list : list ? [list] : []) as { name?: unknown }[];
  return artists.map((a) => (typeof a?.name === 'string' ? a.name.trim() : '')).filter(Boolean).slice(0, 50);
}

/** What one run has used and seen. `refused`: Last.fm said we're asking too much, so the run stops. `held`: songs waiting on Apple's cap. */
type Run = { apple: number; held: number; refused: boolean };

/** Ask Last.fm. Null if it wouldn't say (private, gone, refused, or a hiccup). */
async function lastfm(params: Record<string, string>, run: Run): Promise<unknown> {
  if (run.refused) return null;
  const q = new URLSearchParams({ ...params, format: 'json' });
  const res = await fetch(`${LASTFM}?${q}`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
  const json = (res ? await res.json().catch(() => null) : null) as { error?: number; message?: string } | null;
  if (res?.status === 429 || json?.error === 29 || json?.error === 26) {
    if (!run.refused) console.error(`Last.fm refused: error ${json?.error} (HTTP ${res?.status}): ${json?.message}`); // 29: too many calls, 26: key suspended
    run.refused = true;
  }
  return !json || run.refused || json.error !== undefined ? null : json;
}

/** One period of someone's top artists, or null if Last.fm wouldn't say (private, gone, or a hiccup). */
async function topArtists(user: string, period: '1month' | '12month' | 'overall', apiKey: string, run: Run): Promise<string[] | null> {
  const json = await lastfm({ method: 'user.gettopartists', user, period, limit: '50', api_key: apiKey }, run);
  return json ? readTopArtists(json) : null;
}

/** Refresh one person's top artists, for taste matches: the past year, and all-time for long-time favourites. And the past month, for the twin of the week. */
async function topOne(person: { id: string; user: string }, apiKey: string, run: Run): Promise<void> {
  const year = await topArtists(person.user, '12month', apiKey, run);
  if (!year) return; // try again tomorrow
  const all = await topArtists(person.user, 'overall', apiKey, run);
  const month = await topArtists(person.user, '1month', apiKey, run);
  await rpc('lastfm_set_top', { p_id: person.id, p_artists: year, p_all: all, p_user: person.user, p_month: month });
}

/** Run jobs `size` at a time, one batch a second (size × calls per job ≤ AT_ONCE keeps to Last.fm's limit). Resolves to how many failed. */
async function paced<T>(items: T[], job: (item: T) => Promise<void>, size = AT_ONCE): Promise<number> {
  let failed = 0;
  for (let i = 0; i < items.length; i += size) {
    const started = Date.now();
    const results = await Promise.allSettled(items.slice(i, i + size).map(job));
    failed += results.filter((r) => r.status === 'rejected').length;
    const wait = 1000 - (Date.now() - started);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  }
  return failed;
}

// shortcut: 15 Apple searches a run; with checkSongs' 2 lookups that keeps under Apple's ~20 a minute. A new song over the cap
// waits for the next run. Songs someone already played skip the search (lastfm_known). Raise if songs show up minutes late.
const APPLE_PER_RUN = 15;

async function checkOne(person: Due, apiKey: string, run: Run): Promise<void> {
  const json = await lastfm({ method: 'user.getrecenttracks', user: person.user, api_key: apiKey, limit: '5' }, run);
  if (!json) return; // private, renamed or Last.fm is busy: try next time
  const live = readNowPlaying(json);
  const playing = live ?? (person.finished ? readJustPlayed(json) : null);
  if (!playing) {
    if (person.key) await rpc('lastfm_set', { p_id: person.id, p_key: null, p_track: null, p_user: person.user });
    return;
  }
  const starts = startsOf(json, playing.key);
  if (playing.key === person.key) {
    // same song as last time: on repeat, if it has started again since (30 seconds apart, as two apps can send the same play)
    const again = person.since ? starts.filter((s) => s > person.since! + 30_000) : [];
    if (again.length) await rpc('lastfm_again', { p_id: person.id, p_key: playing.key, p_user: person.user, p_starts: again });
    return;
  }
  // shortcut: a song matched in one person's store is reused for everyone; one not sold in their country may not preview for them
  let track = (await rpc('lastfm_known', { p_key: playing.key })) as Track | null;
  if (!track) {
    if (run.apple <= 0) {
      run.held++;
      return; // Apple's had its share this minute: the song stays new, so next run tries again
    }
    run.apple--;
    const found = await itunes(`${playing.artist} ${playing.title}`, STORES.includes(person.country ?? '') ? person.country! : 'CA');
    if (!found) return; // Apple refused or is down: same, try next run rather than settle for Last.fm's cover
    track = pickTrack(playing, found);
  }
  await rpc('lastfm_set', { p_id: person.id, p_key: playing.key, p_track: track, p_user: person.user, p_live: !!live, p_started: live ? null : (starts[0] ?? null) });
}

// ---------------------------------------------------------------------------
// Checking songs against Apple. A song's title, artist and cover come from whichever phone saves it first, so a
// tampered app could name a popular song anything for everyone. Each run looks the newest unchecked Apple ids up
// and puts Apple's own details in their place (tracks_checked). Mirrors toTrack and albumToTrack in src/music/itunes.ts.
// ---------------------------------------------------------------------------

type LookupItem = {
  wrapperType?: string;
  trackId?: number;
  collectionId?: number;
  trackName?: string;
  collectionName?: string;
  artistName?: string;
  releaseDate?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
};

/** Apple's details for one earshot song id, from an iTunes lookup answer, or null if it isn't there. */
export function fromLookup(id: string, results: LookupItem[]): Track | null {
  const [kind, num] = id.split(':');
  const r =
    kind === 'itunes'
      ? results.find((x) => x.wrapperType === 'track' && String(x.trackId) === num)
      : kind === 'itunes-album'
        ? results.find((x) => x.wrapperType === 'collection' && String(x.collectionId) === num)
        : undefined;
  const title = kind === 'itunes' ? r?.trackName : r?.collectionName;
  if (!r || !title || !r.artistName) return null;
  return {
    id,
    sourceId: num,
    title,
    artist: r.artistName,
    album: r.collectionName ?? '',
    year: r.releaseDate ? Number(r.releaseDate.slice(0, 4)) : null,
    genre: r.primaryGenreName ?? '',
    artworkUrl: (r.artworkUrl100 ?? '').replace('100x100bb', '600x600bb'),
    previewUrl: kind === 'itunes' ? (r.previewUrl ?? null) : null,
  };
}

// shortcut: 150 songs and at most 2 Apple lookups a run (one per store being tried). Apple allows roughly
// 20 calls a minute; raise these if new songs pile up faster than they're checked.
const CHECK_PER_RUN = 150;
const CHECK_CALLS = 2;

/** Check the newest unchecked songs against Apple. Resolves to how many it checked. */
async function checkSongs(): Promise<number> {
  const due = (await rpc('tracks_to_check', { p_limit: CHECK_PER_RUN })) as { id: string; tries: number }[];
  const byStore = new Map<number, string[]>();
  for (const d of due) byStore.set(d.tries, [...(byStore.get(d.tries) ?? []), d.id]);
  let checked = 0;
  for (const [tries, ids] of [...byStore].slice(0, CHECK_CALLS)) {
    const country = STORES[tries] ?? 'CA';
    const nums = ids.map((id) => id.split(':')[1]).filter((n) => /^\d{1,15}$/.test(n));
    const res = nums.length ? await fetch(`https://itunes.apple.com/lookup?country=${country}&id=${nums.join(',')}`).catch(() => null) : null;
    const json = res?.ok ? ((await res.json().catch(() => null)) as { results?: LookupItem[] } | null) : null;
    if (nums.length && !json) continue; // Apple's busy: try these again next run
    const found: Track[] = [];
    const missing: string[] = [];
    for (const id of ids) {
      const t = fromLookup(id, json?.results ?? []);
      if (t) found.push(t);
      else missing.push(id);
    }
    const gone = tries + 1 >= STORES.length ? missing : [];
    await rpc('tracks_checked', { p_found: found, p_missing: missing, p_gone: gone });
    checked += ids.length;
  }
  return checked;
}

export async function handle(req: Request): Promise<Response> {
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('x-earshot-cron') !== secret) return new Response('no', { status: 401 });
  const apiKey = Deno.env.get('LASTFM_API_KEY');
  if (!apiKey) return new Response('no LASTFM_API_KEY', { status: 503 });

  const started = Date.now();
  const run: Run = { apple: APPLE_PER_RUN, held: 0, refused: false };
  // shortcut: 20 taste refreshes a run (28,800 a day) come out of the same minute as the checks; raise it if people wait over a day
  const tops = (await rpc('lastfm_top_due', { p_limit: 10 })) as { id: string; user: string }[];
  let failed = await paced(tops, (p) => topOne(p, apiKey, run), 1); // three Last.fm calls each
  // a few people at a time: asking for them marks them checked, so nobody is marked and then not reached
  let checked = 0;
  while (!run.refused && Date.now() - started < RUN_MS) {
    const due = (await rpc('lastfm_due', { p_limit: PER_CHUNK })) as Due[];
    if (!due.length) break;
    failed += await paced(due, (p) => checkOne(p, apiKey, run));
    checked += due.length;
  }
  const songs = await checkSongs().catch((e) => {
    console.log(`checking songs: ${e}`);
    return 0;
  });
  // one line a run in the function's logs. `seconds` near 45: at the cap. `held`: songs that waited on Apple's
  const report = JSON.stringify({ checked, tastes: tops.length, songs, failed, held: run.held, refused: run.refused, seconds: Math.round((Date.now() - started) / 1000) });
  console.log(report);
  return new Response(report, { headers: { 'Content-Type': 'application/json' } });
}

// Guarded so the tests can import the matching under Node.
if (typeof Deno !== 'undefined') Deno.serve(handle);
