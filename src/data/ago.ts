const a = (n: number, unit: string) => (n === 1 ? `a ${unit} ago` : `${n} ${unit}s ago`);

/** A relative time, the way you'd say it out loud. */
export function ago(at: number, now = Date.now()) {
  const m = Math.max(0, Math.round((now - at) / 60_000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  if (d < 7) return d === 1 ? 'yesterday' : `${d} days ago`;
  if (d < 30) return a(Math.floor(d / 7), 'week');
  if (d < 365) return a(Math.floor(d / 30), 'month');
  return a(Math.floor(d / 365), 'year');
}
