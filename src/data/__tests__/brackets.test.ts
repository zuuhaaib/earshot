import { roundName, timeLeft } from '../brackets';

describe('bracket words', () => {
  it('names rounds from the end', () => {
    expect([1, 2, 3, 4].map((r) => roundName(r, 4))).toEqual(['round of 16', 'the quarterfinals', 'the semifinals', 'the final']);
    expect(roundName(1, 5)).toBe('round of 32');
    expect(roundName(1, 2)).toBe('the semifinals');
  });

  it('says how long is left, roughly', () => {
    expect(timeLeft(30_000, 0)).toBe('a minute');
    expect(timeLeft(40 * 60_000, 0)).toBe('40 min');
    expect(timeLeft(5 * 3_600_000, 0)).toBe('5 hr');
    expect(timeLeft(3 * 86_400_000, 0)).toBe('3 days');
    expect(timeLeft(-5, 0)).toBe('a minute');
  });
});
