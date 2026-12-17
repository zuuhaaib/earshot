import type { ChatSummary } from './types';

/** "1 msg" up to "4+ msgs". A chat they've only just said yes to, with nothing from them yet, is still "New". */
export function newLabel(chat: Pick<ChatSummary, 'unread' | 'last'>): string {
  if (!chat.last || chat.last.mine) return 'New';
  return chat.unread > 4 ? '4+ msgs' : chat.unread === 1 ? '1 msg' : `${chat.unread} msgs`;
}
