import { newLabel } from '../newLabel';

const theirs = { text: 'hi', mine: false, at: 1 };
test('counts their messages up to 4+', () => {
  expect([1, 2, 4, 5, 40].map((unread) => newLabel({ unread, last: theirs }))).toEqual(['1 msg', '2 msgs', '4 msgs', '4+ msgs', '4+ msgs']);
});
test('a brand-new chat with nothing from them is still New', () => {
  expect(newLabel({ unread: 1, last: null })).toBe('New');
  expect(newLabel({ unread: 1, last: { ...theirs, mine: true } })).toBe('New');
});
