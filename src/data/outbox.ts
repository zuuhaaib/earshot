/**
 * Messages on their way out. One shows in the chat the moment it's sent, and stays there until the server's copy turns
 * up in its place, or marked as not sent if it didn't get through.
 *
 * shortcut: kept in memory, so a message still waiting when the app is closed is gone; store it if that bites people.
 */
import { useSyncExternalStore } from 'react';
import type { EarshotApi } from './api';
import type { ChatMessage } from './types';

export type Outgoing = {
  key: string;
  body: string;
  replyTo?: string;
  sentAt: number;
  /** The messages already in the chat when this was sent: none of those can be this one. */
  known: ReadonlySet<string>;
  failed: boolean;
};
/** `arrived`: the server's id for a message, and the key it had while it was on its way, so its bubble stays the same one. */
export type Outbox = { waiting: Outgoing[]; arrived: Record<string, string> };

const EMPTY: Outbox = { waiting: [], arrived: {} };
const boxes = new Map<string, Outbox>();
const queues = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
const change = (id: string, next: (box: Outbox) => Outbox) => {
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

/** Pairs what's waiting with the server's copies. Two messages saying the same thing are paired one to one. */
export function settle(box: Outbox, messages: ChatMessage[], meId: string): Outbox {
  // ones that failed go last: of two the same, the copy that arrived is the one that didn't
  for (const out of [...box.waiting].sort((a, b) => Number(a.failed) - Number(b.failed))) {
    const copy = messages.find((m) => m.fromId === meId && m.body === out.body && !out.known.has(m.id) && !box.arrived[m.id]);
    if (copy) box = { waiting: box.waiting.filter((o) => o !== out), arrived: { ...box.arrived, [copy.id]: out.key } };
  }
  return box;
}

let n = 0;

/** One person's outbox for one chat. */
export function outboxFor(api: EarshotApi, meId: string, chatId: string) {
  const id = `${meId} ${chatId}`;
  const mark = (key: string, failed: boolean) =>
    change(id, (box) => ({ ...box, waiting: box.waiting.map((o) => (o.key === key ? { ...o, failed } : o)) }));
  /** One at a time, so they arrive in the order they were written. Rejects if it didn't get through. */
  const deliver = (out: Outgoing, again: boolean) => {
    const sent = (queues.get(id) ?? Promise.resolve()).then(async () => {
      if (again) {
        // it may have got there and only the answer was lost: look before sending a second one
        const chat = await api.getChat(chatId);
        if (chat) change(id, (box) => settle(box, chat.messages, meId));
        if (!boxes.get(id)?.waiting.some((o) => o.key === out.key)) return;
      }
      await api.sendMessage(chatId, out.body, out.replyTo);
    });
    const done = sent.catch((e) => {
      mark(out.key, true);
      throw e;
    });
    queues.set(id, done.catch(() => {}));
    return done;
  };
  return {
    get: () => boxes.get(id) ?? EMPTY,
    settle: (messages: ChatMessage[]) => change(id, (box) => settle(box, messages, meId)),
    send(body: string, replyTo: string | undefined, messages: ChatMessage[]) {
      const out: Outgoing = { key: `out${++n}`, body, replyTo, sentAt: Date.now(), known: new Set(messages.map((m) => m.id)), failed: false };
      change(id, (box) => ({ ...box, waiting: [...box.waiting, out] }));
      return deliver(out, false);
    },
    retry(out: Outgoing) {
      mark(out.key, false);
      return deliver(out, true);
    },
    discard: (key: string) => change(id, (box) => ({ ...box, waiting: box.waiting.filter((o) => o.key !== key) })),
  };
}

export const useOutbox = (outbox: { get: () => Outbox }) => useSyncExternalStore(subscribe, outbox.get, outbox.get);
