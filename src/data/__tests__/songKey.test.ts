import { songKey } from '../songKey';

test('one key per song, whichever copy', () => {
  const key = songKey('The Strokes', 'You Only Live Once');
  expect(songKey('the strokes', 'You only live once!')).toBe(key);
  expect(songKey('The Strokes', 'You Only Live Once (feat. Nobody)')).toBe(key);
  expect(songKey('The Strokes', 'You Only Live Once (Live)')).not.toBe(key);
  expect(songKey('XXXTENTACION', '?')).not.toBe(songKey('XXXTENTACION', '!'));
  expect(songKey('宇多田ヒカル', 'First Love')).not.toBe(songKey('椎名林檎', 'First Love'));
});
