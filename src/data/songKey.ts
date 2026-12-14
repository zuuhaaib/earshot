/** The same for every copy of a song (single, album, Last.fm's), so a chart lists it once. The server's app.song_key is the same. */
export function songKey(artist: string, title: string): string {
  const bare = (s: string) => s.replace(/[\p{P}\p{S}\s]+/gu, '') || s;
  return `${bare(artist.toLowerCase())}|${bare(title.toLowerCase().replace(/\s*[([](feat|ft|featuring)[.\s][^)\]]*[)\]]/g, ''))}`;
}
