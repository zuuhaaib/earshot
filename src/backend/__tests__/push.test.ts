import type { NotificationHandler } from 'expo-notifications';
import { onScreen } from '../push';

let mockHandler: NotificationHandler;
jest.mock('expo-notifications', () => ({ AndroidImportance: { HIGH: 4 }, setNotificationHandler: (h: NotificationHandler) => void (mockHandler = h) }));
jest.mock('expo-router', () => ({ router: {} }));
jest.mock('../accounts', () => ({ callServer: jest.fn(), onLogOut: jest.fn() }));

const shown = async (url?: string) => {
  const says = await mockHandler.handleNotification({ request: { content: { data: { url } } } } as never);
  expect(says.shouldPlaySound).toBe(says.shouldShowBanner);
  expect(says.shouldShowList).toBe(says.shouldShowBanner);
  return says.shouldShowBanner;
};

test('the chat or jam you are in stays quiet; everything else still shows', async () => {
  expect(await shown('/chat/7')).toBe(true);
  onScreen('/chat/7');
  expect([await shown('/chat/7'), await shown('/chat/77'), await shown('/jam/7'), await shown('/inbox'), await shown()]).toEqual([false, true, true, true, true]);
  onScreen('/jam/3');
  expect([await shown('/jam/3'), await shown('/chat/7')]).toEqual([false, true]);
  onScreen('/inbox');
  expect([await shown('/inbox'), await shown('/chat/7')]).toEqual([true, true]);
});
