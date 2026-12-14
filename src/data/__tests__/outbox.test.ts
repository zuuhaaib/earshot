import type { EarshotApi } from '../api';
import type { ChatMessage } from '../types';
import { outboxFor } from '../outbox';

const said = (id: string, body: string, fromId = 'me'): ChatMessage => ({ id, fromId, body, track: null, sentAt: 0 }) as ChatMessage;
let chats = 0;

/** A server that can lose the message, or just its answer. */
function setUp() {
  const server: ChatMessage[] = [said('1', 'ha')];
  const line = { down: false, loseAnswer: false };
  const api = {
    getChat: async () => {
      if (line.down) throw new Error('offline');
      return { messages: [...server] };
    },
    sendMessage: async (_: string, body: string) => {
      if (line.down) throw new Error('offline');
      server.push(said(String(server.length + 1), body));
      if (line.loseAnswer) throw new Error('timed out');
    },
  } as unknown as EarshotApi;
  return { server, line, box: outboxFor(api, 'me', `c${++chats}`) };
}
const waiting = (box: ReturnType<typeof outboxFor>) => box.get().waiting.map((o) => o.body + (o.failed ? ' (failed)' : ''));

test('shows at once, in order, and gives way to the server’s copies one to one', async () => {
  const { server, box } = setUp();
  const seen = [...server]; // an older "ha" is already there
  const all = [box.send('ha', undefined, seen), box.send('ha', undefined, seen), box.send('ok', undefined, seen)];
  expect(waiting(box)).toEqual(['ha', 'ha', 'ok']);
  box.settle(seen);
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
  await expect(box.send('hello', undefined, server)).rejects.toThrow();
  await expect(box.send('bye', undefined, server)).rejects.toThrow();
  expect(waiting(box)).toEqual(['hello (failed)', 'bye (failed)']);
  await expect(box.retry(box.get().waiting[0])).rejects.toThrow();
  box.discard(box.get().waiting[1].key);
  line.down = false;
  await box.retry(box.get().waiting[0]);
  box.settle(server);
  expect(waiting(box)).toEqual([]);
  expect(server.map((m) => m.body)).toEqual(['ha', 'hello']);
});

test('trying again never sends twice when only the answer was lost', async () => {
  const { server, line, box } = setUp();
  line.loseAnswer = true;
  await expect(box.send('hello', undefined, server.slice())).rejects.toThrow();
  line.loseAnswer = false;
  await box.retry(box.get().waiting[0]);
  expect(server.map((m) => m.body)).toEqual(['ha', 'hello']);
  expect(waiting(box)).toEqual([]);
});
