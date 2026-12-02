/** Incoming links: earshot.lol/@handle opens that person's room; earshot.lol/invite/CODE fills in an invite code. */
import { handleFromLink, inviteFromLink } from '@/data/links';

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  const code = inviteFromLink(path);
  if (code) return `/invite?code=${code}`;
  const handle = handleFromLink(path);
  return handle ? `/u/${handle}` : path;
}
