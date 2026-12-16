import { citiesIn, homeKey, placeNames, REGIONS } from '../places';
import { BIG, placeNamesAt } from '../placeNamesAt';

const at = (isoCountryCode: string, region: string | null, city: string | null, lat: number, lng: number) => {
  const n = placeNamesAt({ isoCountryCode, region, city }, lat, lng);
  return n.city && n.region ? homeKey(n.city, n.region.name) : n.city;
};

test('a phone in another alphabet gets the same home as everyone else there', () => {
  expect(at('CA', 'ON', '多伦多', 43.651, -79.383)).toBe('Toronto');
  expect(at('CA', '安大略省', '多伦多', 43.651, -79.383)).toBe('Toronto');
  expect(at('CA', 'ON', '渥太华', 45.42, -75.69)).toBe('Ottawa, Ontario');
  expect(at('GB', '英格兰', '伦敦', 51.507, -0.128)).toBe('London, England');
  expect(at('CA', 'ON', '伦敦', 42.98, -81.25)).toBe('London, Ontario');
  expect(at('SG', null, '新加坡', 1.35, 103.82)).toBe('Singapore, Singapore');
  expect(at('US', 'MI', '底特律', 42.33, -83.05)).toBe('Detroit, Michigan'); // Windsor is across the river
});

test('with nothing known nearby it has no name, and never the foreign one', () => {
  expect(at('US', 'MT', '比灵斯', 45.78, -108.5)).toBeNull();
});

test('every big city is spelled as the lists have it', () => {
  for (const [name] of BIG) expect(REGIONS.some((r) => citiesIn(r.name).includes(name))).toBe(true);
});

test('names it can read are left as they were', () => {
  expect(at('CA', 'QC', 'Montréal', 45.5, -73.57)).toBe('Montreal, Quebec');
  expect(at('US', 'TX', 'Marfa', 30.31, -104.02)).toBe('Marfa, Texas');
  expect(at('US', 'HI', 'Kāneʻohe', 21.4, -157.8)).toBe('Kāneʻohe, Hawaii');
  expect(at('US', 'NY', 'Nueva York', 40.71, -74.0)).toBe('New York, New York');
  expect(placeNames({ isoCountryCode: 'DE', region: 'Berlin', city: 'Berlin' }).city).toBe('Berlin');
});
