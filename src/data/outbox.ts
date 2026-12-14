/**
 * Messages on their way out. One shows in the chat the moment it's sent, and stays there until the server's copy turns
 * up in its place, or marked as not sent if it didn't get through.
 *
 * shortcut: kept in memory, so a message still waiting when the app is closed is gone; store it if that bites people.
 */
import { useSyncExternalStore } from 'react';
import type { EarshotApi } from './api';
import type { ChatMessage } from './types';

/** `key` is the id the server keeps with it (`clientId`), so its own copy is the only one that can take its place. */
export type Outgoing = { key: string; body: string; replyTo?: string; sentAt: number; failed: boolean };

const EMPTY: Outgoing[] = [];
const boxes = new Map<string, Outgoing[]>();
const queues = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
const change = (id: string, next: (box: Outgoing[]) => Outgoing[]) => {
  const before = boxes.get(id) ?? EMPTY;
  const after = next(before);
  if (after === before) return;
  boxes.set(id, after);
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
    get: () => boxes.get(id) ?? EMPTY,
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
