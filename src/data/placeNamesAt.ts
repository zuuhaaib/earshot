/**
 * The region and city you're in, in earshot's spelling, whatever language the phone is in.
 *
 * Phones name places in their own language, so one set to Chinese calls Toronto 多伦多. Kept as it came, that would be a
 * separate city with a board of its own. A name in another alphabet is swapped for the nearest city earshot knows.
 */
import { gtaArea, km } from './areas';
import { citiesIn, placeNames, REGIONS } from './places';
import { TOWNS } from './towns';

/** How near a known city has to be to stand in. */
const NEAR_KM = 25;

/** Big cities TOWNS hasn't got. Kept apart from it because a town's id there is its name alone, and Ontario has a London too. */
export const BIG: typeof TOWNS = [
  ['London', 51.5072, -0.1276],
  ['Birmingham', 52.4862, -1.8904],
  ['Manchester', 53.4808, -2.2426],
  ['Edinburgh', 55.9533, -3.1883],
  ['Glasgow', 55.8642, -4.2518],
  ['Dublin', 53.3498, -6.2603],
  ['Paris', 48.8566, 2.3522],
  ['Berlin', 52.52, 13.405],
  ['Sydney', -33.8688, 151.2093],
  ['Melbourne', -37.8136, 144.9631],
  ['Brisbane', -27.4698, 153.0251],
  ['Perth', -31.9523, 115.8613],
  ['Adelaide', -34.9285, 138.6007],
  ['Auckland', -36.8509, 174.7645],
  ['San Jose', 37.3382, -121.8863],
  ['Irvine', 33.6846, -117.8265],
];

/** Whether a name has letters from outside the Latin alphabet (accents and typographic punctuation are fine). */
export const otherAlphabet = (s: string) => /[^\u0000-\u036F\u1E00-\u1EFF\u2000-\u206F]/.test(s);

/** `city` is null when the phone's name can't be used and nothing earshot knows is near. */
export function placeNamesAt(p: Parameters<typeof placeNames>[0], lat: number, lng: number): ReturnType<typeof placeNames> {
  const said = placeNames(p);
  if (!said.city || !otherAlphabet(said.city)) return said;
  const gta = gtaArea(lat, lng)?.city;
  if (gta) return { region: REGIONS.find((r) => r.name === 'Ontario')!, city: gta };
  // Only cities on the region's own list, so someone in Detroit doesn't land in Windsor.
  // shortcut: only the bigger cities, so people elsewhere are asked to pick from the list. Add theirs when someone turns up.
  const here = said.region ? [said.region] : REGIONS.filter((r) => r.country === p.isoCountryCode?.toUpperCase());
  const near = [...TOWNS, ...BIG].map(([name, tLat, tLng]) => ({ city: name, region: here.find((r) => citiesIn(r.name).includes(name)), away: km(lat, lng, tLat, tLng) }))
    .filter((t) => t.region && t.away <= NEAR_KM)
    .sort((a, b) => a.away - b.away)[0];
  return near ? { region: near.region!, city: near.city } : { region: said.region, city: null };
}
