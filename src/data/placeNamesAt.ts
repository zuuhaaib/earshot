/**
 * The region and city you're in, in earshot's spelling, whatever language the phone is in.
 *
 * Phones name places in their own language, so one set to Chinese calls Toronto 多伦多. Kept as it came, that would be a
 * separate city with a board of its own. A name in another alphabet, or none at all, becomes the nearest city earshot knows.
 */
import { gtaArea, km } from './areas';
import { latin } from './greek';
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
  // Android has no city at all for most of the UK, and some of Sweden and Czechia
  ['Leeds', 53.8008, -1.5491],
  ['Liverpool', 53.4084, -2.9916],
  ['Sheffield', 53.3811, -1.4701],
  ['Bristol', 51.4545, -2.5879],
  ['Newcastle upon Tyne', 54.9783, -1.6178],
  ['Nottingham', 52.9548, -1.1581],
  ['Leicester', 52.6369, -1.1398],
  ['Brighton', 50.8225, -0.1372],
  ['Southampton', 50.9097, -1.4044],
  ['Portsmouth', 50.8198, -1.088],
  ['Plymouth', 50.3755, -4.1427],
  ['Coventry', 52.4068, -1.5197],
  ['Bradford', 53.796, -1.7594],
  ['Hull', 53.7676, -0.3274],
  ['Stoke-on-Trent', 53.0027, -2.1794],
  ['Reading', 51.4543, -0.9781],
  ['Oxford', 51.752, -1.2577],
  ['Cambridge', 52.2053, 0.1218],
  ['Norwich', 52.6309, 1.2974],
  ['York', 53.96, -1.0873],
  ['Bath', 51.3811, -2.359],
  ['Exeter', 50.7184, -3.5339],
  ['Derby', 52.9225, -1.4746],
  ['Milton Keynes', 52.0406, -0.7594],
  ['Hartlepool', 54.6917, -1.2129],
  ['Aberdeen', 57.1497, -2.0943],
  ['Dundee', 56.462, -2.9707],
  ['Inverness', 57.4778, -4.2247],
  ['Stirling', 56.1165, -3.9369],
  ['Cardiff', 51.4816, -3.1791],
  ['Swansea', 51.6214, -3.9436],
  ['Newport', 51.5842, -2.9977],
  ['Wrexham', 53.043, -2.9925],
  ['Bangor', 53.2274, -4.1293],
  ['Rhyl', 53.3191, -3.4916],
  ['Belfast', 54.5973, -5.9301],
  ['Derry', 54.9966, -7.3086],
  ['Lisburn', 54.5162, -6.058],
  ['Newry', 54.1751, -6.3402],
  ['Stockholm', 59.3293, 18.0686],
  ['Göteborg', 57.7089, 11.9746],
  ['Malmö', 55.605, 13.0038],
  ['Brno', 49.1951, 16.6068],
  ['Ostrava', 49.8209, 18.2625],
  ['Athens', 37.9838, 23.7275],
  ['Thessaloniki', 40.6401, 22.9444],
  ['Patras', 38.2466, 21.7346],
  ['Heraklion', 35.3387, 25.1442],
  ['Larissa', 39.639, 22.4191],
  ['Volos', 39.3622, 22.9422],
  ['Ioannina', 39.665, 20.8537],
  ['Chania', 35.5138, 24.018],
  ['Rhodes', 36.4349, 28.2176],
  ['Kalamata', 37.0389, 22.1142],
  ['Kavala', 40.9376, 24.4129],
  ['Corfu', 39.6243, 19.9217],
];

/** Whether a name has letters from outside the Latin alphabet (accents and typographic punctuation are fine). */
export const otherAlphabet = (s: string) => /[^\u0000-\u036F\u1E00-\u1EFF\u2000-\u206F]/.test(s);

type Named = Parameters<typeof placeNames>[0];

/** In Greece, a place's names in English letters, so a phone set to Greek and one set to English agree on where they are. */
export const inLatin = <T extends Named>(p: T): T => {
  if (p.isoCountryCode?.toUpperCase() !== 'GR') return p;
  const said = (s?: string | null) => (s ? latin(s) : s);
  return { ...p, region: said(p.region), subregion: said(p.subregion), city: said(p.city), district: said(p.district) };
};

/** `city` is null when the phone's name can't be used and nothing earshot knows is near. */
export function placeNamesAt(p: Named, lat: number, lng: number): ReturnType<typeof placeNames> {
  const said = placeNames(p);
  if (said.city && !otherAlphabet(said.city)) return said;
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
