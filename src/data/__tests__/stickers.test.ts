import { noteMoved, noteUnder } from '../stickers';

const editor = { ana: { x: 0, y: 6 }, ben: { x: 22, y: 180 }, cy: { x: 0, y: 354 } };

test('a sticker belongs to the note under its middle', () => {
  expect([-10, 60, 179, 180, 900].map((y) => noteUnder(y, editor)?.id)).toEqual(['ana', 'ana', 'ana', 'ben', 'cy']);
  expect(noteUnder(50, {})).toBeUndefined();
});

test('and follows it when buttons make the notes taller or a new guest signs above', () => {
  const on = noteUnder(200, editor);
  expect(noteMoved({ on }, editor)).toEqual({ x: 0, y: 0 });
  expect(noteMoved({ on }, { ...editor, ben: { x: 22, y: 250 } })).toEqual({ x: 0, y: 70 });
  expect(noteMoved({ on }, { dee: { x: 0, y: 6 }, ana: { x: 22, y: 250 }, ben: { x: 0, y: 494 } })).toEqual({ x: -22, y: 314 });
  expect([noteMoved({ on }, {}), noteMoved({}, editor)]).toEqual([{ x: 0, y: 0 }, { x: 0, y: 0 }]); // note taken back; stuck on before this
});
