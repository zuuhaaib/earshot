/** Finding web links in what people write to each other. Anything odd stays plain text: these come from strangers. */

export type Link = { url: string; host: string; known: boolean };
export type Piece = { text: string; link?: Link };

/** Places people share music from, opened without asking first. Subdomains count too. */
const KNOWN = [
  'spotify.com', 'spotify.link', 'music.apple.com', 'youtube.com', 'youtu.be', 'soundcloud.com', 'bandcamp.com',
  'last.fm', 'letterboxd.com', 'boxd.it', 'instagram.com', 'tiktok.com', 'earshot.lol',
]; // prettier-ignore

// "https://…", "www.…", or a bare address with something after the slash ("youtu.be/abc"). app.count_links on the server counts the same.
const LINK = /(?:https?:\/\/|www\.|(?:[a-z0-9-]+\.)+[a-z]{2,}\/)[^\s<>"]+/gi;
// The whole host, then a port, path or the end. An "@" or "\" there is how a link pretends to be somewhere it isn't, so those don't match.
const HOST = /^https?:\/\/((?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+)(?::\d+)?(?=[/?#]|$)/i;

/** Without the full stop or bracket that belongs to the sentence, not the link. */
function trimEnd(raw: string) {
  let s = raw;
  for (;;) {
    const next = s.endsWith(')') && !s.includes('(') ? s.slice(0, -1) : s.replace(/[.,!?;:'’”*\]}…]+$/, '');
    if (next === s) return s;
    s = next;
  }
}

export function splitLinks(text: string): Piece[] {
  const pieces: Piece[] = [];
  let from = 0;
  for (const m of text.matchAll(LINK)) {
    if (/[\w@./-]/.test(text[m.index - 1] ?? ' ')) continue; // the middle of something else, like an email address
    const shown = trimEnd(m[0]);
    const url = /^https?:\/\//i.test(shown) ? shown : `https://${shown}`;
    const host = HOST.exec(url)?.[1].toLowerCase().replace(/^www\./, '');
    if (!host) continue;
    if (m.index > from) pieces.push({ text: text.slice(from, m.index) });
    pieces.push({ text: shown, link: { url, host, known: KNOWN.some((k) => host === k || host.endsWith(`.${k}`)) } });
    from = m.index + shown.length;
  }
  if (from < text.length) pieces.push({ text: text.slice(from) });
  return pieces;
}
