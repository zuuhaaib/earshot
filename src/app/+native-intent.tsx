/** Incoming links: earshot.lol/@handle opens that person's room; earshot.lol/invite/CODE fills in an invite code. */
import { handleFromLink, inviteFromLink, isSignInReturn } from '@/data/links';

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  if (isSignInReturn(path)) return initial ? '/' : null; // null: stay put. Android hands these to the router too
  const code = inviteFromLink(path);
  if (code) return `/invite?code=${code}`;
  const handle = handleFromLink(path);
  return handle ? `/u/${handle}` : path;
}
