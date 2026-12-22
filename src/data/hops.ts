/** Which rooms to hop to next. The ones you've seen are kept on the phone, so nobody comes round twice until you've been through everyone. */
import type { EarshotApi } from './api';

// localStorage is provided on phones by expo-sqlite (installed by the backend account code) and natively on web
const KEY = 'earshot.hops.looked';
// shortcut: one list per phone, not per account; key it by account if people start sharing phones
let looked: string[] | null = null;
function seenRooms(): string[] {
  if (looked) return looked;
  try {
    const kept: unknown = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]');
    looked = Array.isArray(kept) ? kept.filter((id) => typeof id === 'string') : [];
  } catch {
    looked = [];
  }
  return looked;
}
function keep(ids: string[]) {
  looked = ids;
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(ids));
  } catch {} // still remembered until the app closes
}

let ahead: Promise<string[]> | null = null;

/** A room and where you stand with whoever lives there. Both at once: one round trip of waiting, not two. */
const fetchRoom = async (api: EarshotApi, id: string) => {
  const [view, link] = await Promise.all([api.getRoom(id), api.getLink(id)]);
  return { view, link };
};
let early: { id: string; room: ReturnType<typeof fetchRoom> } | null = null;

/** Load a room, using the one already on its way if the pin started it. */
export async function loadRoom(api: EarshotApi, id: string) {
  const mine = early?.id === id ? early.room : null;
  if (mine) early = null; // only once: after that it's asked for fresh
  return (mine && (await mine.catch(() => null))) ?? fetchRoom(api, id);
}

export const lookedAt = (id: string) => {
  if (!seenRooms().includes(id)) keep([...seenRooms(), id].slice(-500));
};
export const forgetLooked = () => keep([]);

async function ask(api: EarshotApi, queued: string[]): Promise<string[]> {
  const next = await api.getRoomHops([...seenRooms(), ...queued]);
  if (next.length || queued.length || !seenRooms().length) return next;
  forgetLooked(); // been round them all before: start again
  return api.getRoomHops([]);
}

/** Start loading as the pin goes in, so there's a room ready by the time the page is off. */
export function warmHops(api: EarshotApi) {
  early = null;
  ahead = ask(api, []);
  ahead.then(
    ([id]) => {
      if (!id) return;
      early = { id, room: fetchRoom(api, id) };
      early.room.catch(() => {});
    },
    () => {}, // the screen asks again and says so if it still won't load
  );
}

/** The next few, after the ones already `queued`. Empty: that's all of them. */
export async function nextHops(api: EarshotApi, queued: string[]): Promise<string[]> {
  const first = queued.length ? null : ahead;
  ahead = null;
  return (first && (await first.catch(() => null))) ?? ask(api, queued);
}
