/** Must match app.jam_link_ok in supabase/schema.sql: the invite link Spotify's Jam "Share link" gives, or the long one it opens. */
export const isJamLink = (l: string) =>
  l.trim().length <= 200 && /^https:\/\/(open\.spotify\.com\/socialsession\/[A-Za-z0-9]{6,64}|spotify\.link\/[A-Za-z0-9]{6,32})\/?(\?[A-Za-z0-9=&_.-]*)?$/.test(l.trim());

/** Where to hear a song yourself: Apple Music by its catalogue id when it came from there, otherwise a search. */
export function listenLinks(t: { id: string; sourceId: string; title: string; artist: string }) {
  const q = encodeURIComponent(`${t.title} ${t.artist}`);
  return {
    spotify: `https://open.spotify.com/search/${q}`,
    apple: t.id.startsWith('itunes:') ? `https://music.apple.com/song/${t.sourceId}` : `https://music.apple.com/search?term=${q}`,
  };
}
