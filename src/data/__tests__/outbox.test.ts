import type { EarshotApi } from '../api';
import type { ChatMessage } from '../types';
import { outboxFor } from '../outbox';

const said = (id: string, body: string, clientId?: string, replyTo?: string) => ({ id, fromId: 'me', body, clientId, replyTo, track: null, sentAt: 0 }) as ChatMessage;
let chats = 0;

/** A server that can lose the message, or just its answer. Like the real one, it keeps one copy per client id. */
function setUp() {
  const server: ChatMessage[] = [said('1', 'ha')];
  const line = { down: false, loseAnswer: false };
  const api = {
    sendMessage: async (_: string, body: string, replyTo?: string, key?: string) => {
      if (line.down) throw new Error('offline');
      if (!server.some((m) => m.clientId === key)) server.push(said(String(server.length + 1), body, key, replyTo));
      if (line.loseAnswer) throw new Error('timed out');
    },
  } as unknown as EarshotApi;
  return { server, line, box: outboxFor(api, 'me', `c${++chats}`) };
}
const waiting = (box: ReturnType<typeof outboxFor>) => box.get().map((o) => o.body + (o.failed ? ' (failed)' : ''));

test('shows at once, in order, and gives way to the server’s copies one to one', async () => {
  const { server, box } = setUp(); // an older "ha" is already there
  const all = [box.send('ha'), box.send('ha'), box.send('ok')];
  box.settle(server);
  expect(waiting(box)).toEqual(['ha', 'ha', 'ok']);
  await Promise.all(all);
  expect(server.map((m) => m.body)).toEqual(['ha', 'ha', 'ha', 'ok']);
  box.settle(server.slice(0, 2));
  expect(waiting(box)).toEqual(['ha', 'ok']);
  box.settle(server);
  box.settle(server.slice(0, 1)); // unsent straight away: it doesn't come back as waiting
  expect(waiting(box)).toEqual([]);
});

test('a message that didn’t get through stays, and can be tried again or deleted', async () => {
  const { server, line, box } = setUp();
  line.down = true;
  await expect(box.send('hello')).rejects.toThrow();
  await expect(box.send('bye')).rejects.toThrow();
  expect(waiting(box)).toEqual(['hello (failed)', 'bye (failed)']);
  await expect(box.retry(box.get()[0])).rejects.toThrow();
  box.discard(box.get()[1].key);
  line.down = false;
  await box.retry(box.get()[0]);
  box.settle(server);
  expect(waiting(box)).toEqual([]);
  expect(server.map((m) => m.body)).toEqual(['ha', 'hello']);
});

test('trying again never sends twice when only the answer was lost', async () => {
  const { server, line, box } = setUp();
  line.loseAnswer = true;
  await expect(box.send('hello')).rejects.toThrow();
  line.loseAnswer = false;
  await box.retry(box.get()[0]);
  box.settle(server);
  expect(server.map((m) => m.body)).toEqual(['ha', 'hello']);
  expect(waiting(box)).toEqual([]);
});

test('closing the app keeps what didn’t send, until it’s sent, its chat is deleted or you log out', async () => {
  const kept = new Map<string, string>();
  const was = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) },
  });
  /** The app, opened afresh: nothing in memory, the phone's storage as it was. */
  const open = () => {
    let fresh!: typeof import('../outbox');
    jest.isolateModules(() => {
      fresh = jest.requireActual('../outbox');
    });
    return fresh;
  };
  const arrived: (string | undefined)[] = [];
  const offline = { sendMessage: () => new Promise(() => {}) } as unknown as EarshotApi; // closed before any answer came
  const online = { sendMessage: async (_: string, __: string, ___?: string, key?: string) => void arrived.push(key) } as unknown as EarshotApi;

  const first = open();
  for (const chat of ['1', '2', '3']) void first.outboxFor(offline, 'me', chat).send(`hi ${chat}`, '9');
  const [{ key }] = first.outboxFor(offline, 'me', '1').get();

  const second = open();
  const box = second.outboxFor(online, 'me', '1');
  expect(box.get()).toMatchObject([{ key, body: 'hi 1', replyTo: '9', failed: true }]);
  expect(second.outboxFor(online, 'someone-else', '1').get()).toEqual([]);
  await box.retry(box.get()[0]);
  expect(arrived).toEqual([key]); // the same id, so the server can tell if it already has it
  box.settle([said('5', 'hi 1', key)]);
  second.dropOutbox('2');

  const third = open();
  expect(['1', '2', '3'].map((c) => third.outboxFor(online, 'me', c).get().length)).toEqual([0, 0, 1]);
  third.dropOutbox();
  expect(kept.size).toBe(0);

  kept.set('earshot.outbox', '{nonsense');
  expect(open().outboxFor(online, 'me', '3').get()).toEqual([]);
  if (was) Object.defineProperty(globalThis, 'localStorage', was);
  else delete (globalThis as { localStorage?: unknown }).localStorage;
});

test('the same words sent from your other phone don’t stand in for one that failed here', async () => {
  const { server, line, box } = setUp();
  line.down = true;
  await expect(box.send('yeah', '1')).rejects.toThrow();
  server.push(said('2', 'yeah', 'other-phone', '7'));
  box.settle(server);
  expect(waiting(box)).toEqual(['yeah (failed)']);
  line.down = false;
  await box.retry(box.get()[0]);
  expect(server.map((m) => [m.body, m.replyTo])).toEqual([['ha', undefined], ['yeah', '7'], ['yeah', '1']]);
});
