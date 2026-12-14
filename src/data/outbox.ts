/**
 * Messages on their way out. One shows in the chat the moment it's sent, and stays there until the server's copy turns
 * up in its place, or marked as not sent if it didn't get through.
 * They're kept on the phone, so closing the app doesn't lose one: it's there next time as not sent, to try again or delete.
 */
import { useSyncExternalStore } from 'react';
import type { EarshotApi } from './api';
import type { ChatMessage } from './types';

/** `key` is the id the server keeps with it (`clientId`), so its own copy is the only one that can take its place. */
export type Outgoing = { key: string; body: string; replyTo?: string; sentAt: number; failed: boolean };

const EMPTY: Outgoing[] = [];
const STORE = 'earshot.outbox';
let boxes: Map<string, Outgoing[]> | null = null;
/** Every box, read off the phone the first time. Nothing from before is still on its way, so all of it is marked as not sent. */
const all = () => {
  if (boxes) return boxes;
  boxes = new Map();
  try {
    const kept = JSON.parse(globalThis.localStorage?.getItem(STORE) ?? '[]') as [string, Outgoing[]][];
    for (const [id, box] of kept) boxes.set(id, box.map((o) => ({ ...o, failed: true })));
  } catch {
    // unreadable: start empty
  }
  return boxes;
};
const keep = () => {
  try {
    const full = [...all()].filter(([, box]) => box.length);
    if (full.length) globalThis.localStorage?.setItem(STORE, JSON.stringify(full));
    else globalThis.localStorage?.removeItem(STORE);
  } catch {
    // storage is full, say: it still works until the app closes
  }
};
const queues = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
const change = (id: string, next: (box: Outgoing[]) => Outgoing[]) => {
  const before = all().get(id) ?? EMPTY;
  const after = next(before);
  if (after === before) return;
  all().set(id, after);
  keep();
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** What's still waiting once the server's copies are in. */
export function settle(box: Outgoing[], messages: ChatMessage[]): Outgoing[] {
  if (!box.length) return box;
  const there = new Set(messages.map((m) => m.clientId));
  return box.some((o) => there.has(o.key)) ? box.filter((o) => !there.has(o.key)) : box;
}

/** Forget what's waiting in a chat that's been deleted, or (logging out) in all of them. */
export function dropOutbox(chatId?: string) {
  for (const id of [...all().keys()]) if (!chatId || id.endsWith(` ${chatId}`)) all().delete(id);
  keep();
  listeners.forEach((l) => l());
}

/** Only has to differ from this person's other messages. */
const newKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/** One person's outbox for one chat. */
export function outboxFor(api: EarshotApi, meId: string, chatId: string) {
  const id = `${meId} ${chatId}`;
  const mark = (key: string, failed: boolean) => change(id, (box) => box.map((o) => (o.key === key ? { ...o, failed } : o)));
  /** One at a time, so they arrive in the order they were written. Rejects if it didn't get through. */
  const deliver = (out: Outgoing) => {
    const done = (queues.get(id) ?? Promise.resolve())
      .then(() => api.sendMessage(chatId, out.body, out.replyTo, out.key))
      .catch((e) => {
        mark(out.key, true);
        throw e;
      });
    queues.set(id, done.catch(() => {}));
    return done;
  };
  return {
    get: () => all().get(id) ?? EMPTY,
    settle: (messages: ChatMessage[]) => change(id, (box) => settle(box, messages)),
    send(body: string, replyTo?: string) {
      const out: Outgoing = { key: newKey(), body, replyTo, sentAt: Date.now(), failed: false };
      change(id, (box) => [...box, out]);
      return deliver(out);
    },
    /** Safe even if it did get there and only the answer was lost: the server keeps one copy per key. */
    retry(out: Outgoing) {
      mark(out.key, false);
      return deliver(out);
    },
    discard: (key: string) => change(id, (box) => box.filter((o) => o.key !== key)),
  };
}

export const useOutbox = (outbox: { get: () => Outgoing[] }) => useSyncExternalStore(subscribe, outbox.get, outbox.get);
