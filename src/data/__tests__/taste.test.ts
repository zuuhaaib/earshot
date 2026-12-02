import { scoreTaste } from '../taste';

describe('taste match', () => {
  it('scores shared artists over the smaller list, any case, and keeps their order', () => {
    const m = scoreTaste(['Big Thief', 'Alvvays', 'Mitski', 'Sade'], ['alvvays', 'Big Thief', 'Drake', 'SZA'], 'earshot', 'Not');
    expect(m).toEqual({ score: Math.round(100 * Math.sqrt(2 / 4)), basis: 'earshot', confidence: 'thin', shared: ['alvvays', 'Big Thief'], roots: [], sameSong: 'Not' });
  });

  it('says nothing when there is too little, and is solid with plenty', () => {
    expect(scoreTaste(['A', 'B'], ['A', 'B', 'C'], 'earshot', null)).toMatchObject({ score: null, confidence: 'none' });
    const lots = Array.from({ length: 25 }, (_, i) => `Artist ${i}`);
    expect(scoreTaste(lots, lots, 'lastfm', null)).toMatchObject({ score: 100, confidence: 'solid' });
    expect(scoreTaste(lots, lots.map((x) => `${x}!`), 'lastfm', null).score).toBe(0);
  });
});
