const plain = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype;

/**
 * A fresh answer, reusing every part of the last one that's the same, down to the whole thing. What hasn't changed is
 * then the very same object, which is how React knows not to draw it again. List items are matched by id, wherever they moved to.
 */
export function keep<T>(last: unknown, next: T): T;
export function keep(last: unknown, next: unknown): unknown {
  if (Object.is(last, next)) return last;
  if (Array.isArray(last) && Array.isArray(next)) {
    const byId = new Map(last.filter((x) => plain(x) && x.id !== undefined).map((x) => [x.id, x]));
    const out = next.map((x, i) => keep(plain(x) && x.id !== undefined ? byId.get(x.id) : last[i], x));
    return out.length === last.length && out.every((x, i) => Object.is(x, last[i])) ? last : out;
  }
  if (plain(last) && plain(next)) {
    const keys = Object.keys(next);
    const out = Object.fromEntries(keys.map((k) => [k, keep(last[k], next[k])]));
    return keys.length === Object.keys(last).length && keys.every((k) => k in last && Object.is(out[k], last[k])) ? last : out;
  }
  return next;
}
