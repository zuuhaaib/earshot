/** Room links: earshot.lol/@handle. */

/** The address that opens your room, to share. */
export const roomLink = (handle: string) => `https://earshot.lol/@${handle}`;

/**
 * The handle in an incoming link, or null if it isn't a room link. Accepts
 * https://earshot.lol/@anna, earshot://@anna and /@anna (handles: 2–28 of a-z 0-9 . _).
 */
export function handleFromLink(path: string): string | null {
  const m = /\/@([a-z0-9._]{2,28})\/?(?:[?#]|$)/i.exec(path);
  return m ? m[1].toLowerCase() : null;
}
