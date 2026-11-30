/** Incoming links: earshot.lol/@handle (and earshot://@handle) open that person's room. */
import { handleFromLink } from '@/data/links';

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  const handle = handleFromLink(path);
  return handle ? `/u/${handle}` : path;
}
