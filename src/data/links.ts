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

/** The address that lets a friend in with your invite code, to share. */
export const inviteLink = (code: string) => `https://earshot.lol/invite/${code}`;

/** The code in an incoming invite link (earshot.lol/invite/K7Q2M9AB, earshot://invite/…), or null. */
export function inviteFromLink(path: string): string | null {
  const m = /\/invite\/([A-Za-z0-9-]{4,20})\/?(?:[?#]|$)/.exec(path);
  return m ? m[1].replace(/-/g, '').toUpperCase() : null;
}

/**
 * The way back from logging in with Google or linking Spotify (earshot://auth?code=…). The code that opened the
 * sign-in window is waiting for it; it was never a page.
 */
export const isSignInReturn = (path: string) => /^earshot:\/{2,3}(auth|spotify)\/?(?:[?#]|$)/i.test(path);
