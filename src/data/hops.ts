/** Which rooms to hop to next. Kept while the app is open, so coming back carries on from where you were. */
import type { EarshotApi } from './api';

let looked: string[] = [];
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
  if (!looked.includes(id)) looked = [...looked, id].slice(-500);
};
export const forgetLooked = () => {
  looked = [];
};

async function ask(api: EarshotApi, queued: string[]): Promise<string[]> {
  const next = await api.getRoomHops([...looked, ...queued]);
  if (next.length || queued.length || !looked.length) return next;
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
