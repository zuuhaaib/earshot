import { ago } from '../ago';

test('says how long ago, in the biggest unit that fits', () => {
  const day = 86_400_000;
  const said = (ms: number) => ago(1_000 * day - ms, 1_000 * day);
  expect([0, day / 24, day, 6 * day].map(said)).toEqual(['just now', '1 hr ago', 'yesterday', '6 days ago']);
  expect([7, 13, 14, 29].map((d) => said(d * day))).toEqual(['a week ago', 'a week ago', '2 weeks ago', '4 weeks ago']);
  expect([30, 59, 60, 364].map((d) => said(d * day))).toEqual(['a month ago', 'a month ago', '2 months ago', '12 months ago']);
  expect([365, 730].map((d) => said(d * day))).toEqual(['a year ago', '2 years ago']);
});
