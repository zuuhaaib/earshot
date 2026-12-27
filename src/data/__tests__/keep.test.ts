import { keep } from '../keep';

const last = { posts: [{ id: 'a', likes: 1, by: { id: 'p', name: 'P' } }, { id: 'b', likes: 0, by: { id: 'p', name: 'P' } }], more: false };
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

test('the same answer again is the very same object', () => {
  expect(keep(last, copy(last))).toBe(last);
});

test('one change leaves everything around it alone, wherever things have moved to', () => {
  const next = copy(last);
  next.posts.unshift({ id: 'new', likes: 0, by: { id: 'q', name: 'Q' } });
  next.posts[2].likes = 5;
  const got = keep(last, next);
  expect(got).toEqual(next);
  expect(got.posts[1]).toBe(last.posts[0]);
  expect(got.posts[2]).not.toBe(last.posts[1]);
  expect(got.posts[2].by).toBe(last.posts[1].by);
});

test('things taken away, emptied or reordered come through', () => {
  for (const next of [
    { ...copy(last), posts: [] },
    { ...copy(last), posts: copy(last).posts.slice(1) },
    { ...copy(last), posts: copy(last).posts.reverse() },
    { posts: copy(last).posts },
    { ...copy(last), more: undefined },
    null,
    [1, 2],
  ])
    expect(keep(last, next as unknown)).toStrictEqual(next);
  expect(keep([1, 2, 3], [1, 2])).toEqual([1, 2]);
  expect(keep({ a: undefined }, { b: undefined })).toStrictEqual({ b: undefined });
  expect(keep(null, last)).toBe(last);
});
