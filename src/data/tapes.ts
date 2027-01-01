/**
 * The playlist link in what somebody pasted, tidied, or null. Everything after the playlist itself is dropped: it says
 * who shared it, and on Spotify can let strangers edit it. What's left must match app.tape_link_ok in supabase/schema.sql.
 */
export function tapeLink(pasted: string): string | null {
  const spotify = /https:\/\/open\.spotify\.com\/(?:intl-[a-z]+\/)?playlist\/([A-Za-z0-9]{10,40})(?![A-Za-z0-9])/.exec(pasted);
  if (spotify) return `https://open.spotify.com/playlist/${spotify[1]}`;
  const short = /https:\/\/spotify\.link\/[A-Za-z0-9]{6,32}(?![A-Za-z0-9])/.exec(pasted);
  if (short) return short[0];
  const apple = /https:\/\/music\.apple\.com\/[a-z]{2}\/playlist\/(?:[A-Za-z0-9%._~-]{1,250}\/)?pl\.[A-Za-z0-9._-]{4,80}/.exec(encodeURI(decode(pasted)));
  if (apple) return apple[0];
  return null;
}

/** Apple puts the playlist's name in its links, sometimes with letters that need escaping and sometimes already escaped. */
function decode(s: string) {
  try {
    return decodeURI(s);
  } catch {
    return s;
  }
}

/** What to call the place a tape's link opens. */
export const linkPlace = (link: string) => (link.includes('spotify') ? 'Spotify' : 'Apple Music');

/** Each service's own player for a playlist: a page listing its songs. Null where there isn't one that works on its own. */
export const songsPage = (link: string) =>
  link.startsWith('https://open.spotify.com/') ? link.replace('.com/', '.com/embed/') : link.startsWith('https://music.apple.com/') ? link.replace('https://', 'https://embed.') : null;

const ASK = { Spotify: 'https://open.spotify.com/oembed?url=', 'Apple Music': 'https://music.apple.com/api/oembed?url=' };
/** A playlist's name and cover, from the public lookup each service has for links. 'private' when it won't say; null when it couldn't be asked. */
export async function lookUp(link: string): Promise<{ title: string; cover: string | null } | 'private' | null> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 6000);
  try {
    const res = await fetch(ASK[linkPlace(link)] + encodeURIComponent(link), { signal: stop.signal });
    if (res.status >= 400 && res.status < 500 && res.status !== 429) return 'private';
    if (!res.ok) return null;
    const { title, thumbnail_url: cover } = await res.json();
    return { title: typeof title === 'string' ? title.trim() : '', cover: typeof cover === 'string' ? cover : null };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
