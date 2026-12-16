import { friendsLine } from '../friendsLine';

it('names two friends and counts the rest', () => {
  const line = (n: number) => friendsLine(['Maya K', 'Tobi A', 'Priya G', 'Dev R'].slice(0, n), 'Big Thief');
  expect([1, 2, 3, 4].map(line)).toEqual([
    'Maya listens to Big Thief',
    'Maya and Tobi listen to Big Thief',
    'Maya, Tobi and Priya listen to Big Thief',
    'Maya, Tobi and 2 others listen to Big Thief',
  ]);
});
