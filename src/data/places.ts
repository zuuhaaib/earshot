/**
 * Home cities: a country, a state or province, a city.
 *
 * A home is stored as one string. The seven GTA cities keep their bare names ("Toronto"), as they always have;
 * everywhere else is "City, Region" ("Austin, Texas"), so two Portlands never share a board.
 * The server reads the region off the end the same way (app.city_region in supabase/schema.sql),
 * and its list of regions must match REGIONS here.
 */
import { cities as GTA, REGION } from './areas';
import { latin } from './greek';
import { CITY_ALSO, WORLD } from './world';

export type Country = 'CA' | 'US' | 'GB' | 'IE' | 'AU' | 'NZ' | 'SG' | 'AE' | 'DE' | 'FR' | 'ES' | 'PT' | 'AT' | 'NO' | 'PL' | 'IN' | 'PK' | 'PH' | 'NL' | 'SE' | 'DK' | 'FI' | 'MY' | 'BR' | 'CO' | 'MX' | 'IT' | 'BE' | 'CH' | 'CZ' | 'RO' | 'AR' | 'CL' | 'PE' | 'GR';
export type Region = { name: string; abbr: string; country: Country };

export const COUNTRIES: { code: Country; name: string }[] = [
  { code: 'CA', name: 'Canada' },
  { code: 'US', name: 'United States' },
  ...WORLD.map((c) => ({ code: c.code as Country, name: c.name })),
];

/** What a country calls the step between country and city, for the home picker. */
export const regionWord = (country: Country) =>
  country === 'CA' ? 'Province or territory' : country === 'US' ? 'State' : (WORLD.find((c) => c.code === country)?.word ?? 'Region');

/**
 * Cities you can pick by hand, by region: the bigger ones (roughly 50,000 people and up), so the list stays short.
 * Location isn't limited to these: it names whatever town you're in.
 * shortcut: hand-made from census rankings, add a city when someone asks for theirs.
 */
const CITIES: Record<string, string[]> = {
  // Canada
  Ontario: [...GTA, 'Hamilton', 'Ottawa', 'London', 'Kitchener', 'Waterloo', 'Cambridge', 'Guelph', 'Windsor', 'Burlington', 'Milton', 'Oshawa', 'Whitby', 'Ajax', 'Pickering', 'Newmarket', 'Barrie', 'St. Catharines', 'Niagara Falls', 'Kingston', 'Sudbury', 'Thunder Bay', 'Peterborough', 'Brantford', 'Sarnia', 'Sault Ste. Marie', 'Belleville', 'North Bay'],
  Quebec: ['Montreal', 'Quebec City', 'Laval', 'Gatineau', 'Longueuil', 'Sherbrooke', 'Saguenay', 'Lévis', 'Trois-Rivières', 'Terrebonne'],
  'British Columbia': ['Vancouver', 'Surrey', 'Burnaby', 'Richmond', 'Coquitlam', 'Langley', 'Abbotsford', 'Delta', 'North Vancouver', 'Victoria', 'Saanich', 'Nanaimo', 'Kelowna', 'Kamloops', 'Chilliwack', 'Prince George'],
  Alberta: ['Calgary', 'Edmonton', 'Red Deer', 'Lethbridge', 'St. Albert', 'Medicine Hat', 'Airdrie', 'Grande Prairie'],
  Manitoba: ['Winnipeg', 'Brandon'],
  Saskatchewan: ['Saskatoon', 'Regina', 'Prince Albert', 'Moose Jaw'],
  'Nova Scotia': ['Halifax', 'Sydney', 'Truro'],
  'New Brunswick': ['Moncton', 'Saint John', 'Fredericton'],
  'Newfoundland and Labrador': ["St. John's", 'Mount Pearl', 'Corner Brook'],
  'Prince Edward Island': ['Charlottetown', 'Summerside'],
  Yukon: ['Whitehorse'],
  'Northwest Territories': ['Yellowknife'],
  Nunavut: ['Iqaluit'],
  // United States
  Alabama: ['Birmingham', 'Huntsville', 'Montgomery', 'Mobile', 'Tuscaloosa', 'Auburn'],
  Alaska: ['Anchorage', 'Fairbanks', 'Juneau'],
  Arizona: ['Phoenix', 'Tucson', 'Mesa', 'Chandler', 'Scottsdale', 'Gilbert', 'Glendale', 'Tempe', 'Peoria', 'Flagstaff'],
  Arkansas: ['Little Rock', 'Fayetteville', 'Fort Smith', 'Springdale', 'Jonesboro'],
  California: ['Los Angeles', 'San Diego', 'San Jose', 'San Francisco', 'Fresno', 'Sacramento', 'Long Beach', 'Oakland', 'Bakersfield', 'Anaheim', 'Santa Ana', 'Riverside', 'Irvine', 'Berkeley', 'Pasadena', 'Santa Barbara', 'Santa Cruz', 'Santa Monica', 'Glendale', 'Burbank', 'Stockton', 'Modesto', 'San Bernardino', 'Palo Alto', 'Davis'],
  Colorado: ['Denver', 'Colorado Springs', 'Aurora', 'Fort Collins', 'Boulder', 'Lakewood', 'Pueblo'],
  Connecticut: ['Bridgeport', 'New Haven', 'Hartford', 'Stamford', 'Waterbury', 'Norwalk'],
  Delaware: ['Wilmington', 'Dover', 'Newark'],
  'District of Columbia': ['Washington'],
  Florida: ['Jacksonville', 'Miami', 'Tampa', 'Orlando', 'St. Petersburg', 'Tallahassee', 'Gainesville', 'Fort Lauderdale', 'Hialeah', 'Cape Coral', 'Pensacola', 'West Palm Beach', 'Sarasota', 'Boca Raton'],
  Georgia: ['Atlanta', 'Savannah', 'Athens', 'Augusta', 'Columbus', 'Macon', 'Decatur'],
  Hawaii: ['Honolulu', 'Hilo', 'Kailua'],
  Idaho: ['Boise', 'Meridian', 'Nampa', 'Idaho Falls', 'Pocatello'],
  Illinois: ['Chicago', 'Aurora', 'Naperville', 'Joliet', 'Rockford', 'Springfield', 'Peoria', 'Evanston', 'Champaign', 'Urbana'],
  Indiana: ['Indianapolis', 'Fort Wayne', 'Evansville', 'South Bend', 'Bloomington', 'Carmel', 'Lafayette'],
  Iowa: ['Des Moines', 'Cedar Rapids', 'Davenport', 'Iowa City', 'Ames', 'Sioux City'],
  Kansas: ['Wichita', 'Overland Park', 'Kansas City', 'Topeka', 'Lawrence', 'Manhattan'],
  Kentucky: ['Louisville', 'Lexington', 'Bowling Green', 'Owensboro', 'Covington'],
  Louisiana: ['New Orleans', 'Baton Rouge', 'Shreveport', 'Lafayette', 'Lake Charles'],
  Maine: ['Portland', 'Lewiston', 'Bangor'],
  Maryland: ['Baltimore', 'Columbia', 'Germantown', 'Silver Spring', 'Frederick', 'Annapolis', 'College Park'],
  Massachusetts: ['Boston', 'Worcester', 'Springfield', 'Cambridge', 'Lowell', 'Somerville', 'Quincy', 'New Bedford', 'Amherst'],
  Michigan: ['Detroit', 'Grand Rapids', 'Ann Arbor', 'Lansing', 'Warren', 'Sterling Heights', 'Dearborn', 'Flint', 'Kalamazoo'],
  Minnesota: ['Minneapolis', 'St. Paul', 'Rochester', 'Duluth', 'Bloomington'],
  Mississippi: ['Jackson', 'Gulfport', 'Hattiesburg', 'Oxford'],
  Missouri: ['Kansas City', 'St. Louis', 'Springfield', 'Columbia', 'Independence'],
  Montana: ['Billings', 'Missoula', 'Bozeman', 'Great Falls', 'Helena'],
  Nebraska: ['Omaha', 'Lincoln'],
  Nevada: ['Las Vegas', 'Henderson', 'Reno', 'North Las Vegas'],
  'New Hampshire': ['Manchester', 'Nashua', 'Concord', 'Portsmouth'],
  'New Jersey': ['Newark', 'Jersey City', 'Paterson', 'Hoboken', 'Trenton', 'Camden', 'New Brunswick', 'Princeton', 'Elizabeth'],
  'New Mexico': ['Albuquerque', 'Las Cruces', 'Santa Fe', 'Rio Rancho'],
  'New York': ['New York', 'Brooklyn', 'Queens', 'The Bronx', 'Staten Island', 'Buffalo', 'Rochester', 'Syracuse', 'Albany', 'Yonkers', 'Ithaca', 'White Plains'],
  'North Carolina': ['Charlotte', 'Raleigh', 'Durham', 'Greensboro', 'Winston-Salem', 'Chapel Hill', 'Asheville', 'Wilmington', 'Fayetteville'],
  'North Dakota': ['Fargo', 'Bismarck', 'Grand Forks'],
  Ohio: ['Columbus', 'Cleveland', 'Cincinnati', 'Toledo', 'Akron', 'Dayton', 'Athens'],
  Oklahoma: ['Oklahoma City', 'Tulsa', 'Norman', 'Broken Arrow', 'Stillwater'],
  Oregon: ['Portland', 'Eugene', 'Salem', 'Bend', 'Gresham', 'Hillsboro', 'Corvallis'],
  Pennsylvania: ['Philadelphia', 'Pittsburgh', 'Allentown', 'Erie', 'Reading', 'Scranton', 'Lancaster', 'Harrisburg', 'State College'],
  'Rhode Island': ['Providence', 'Warwick', 'Cranston', 'Newport'],
  'South Carolina': ['Charleston', 'Columbia', 'Greenville', 'Myrtle Beach', 'Rock Hill'],
  'South Dakota': ['Sioux Falls', 'Rapid City'],
  Tennessee: ['Nashville', 'Memphis', 'Knoxville', 'Chattanooga', 'Clarksville', 'Murfreesboro'],
  Texas: ['Houston', 'San Antonio', 'Dallas', 'Austin', 'Fort Worth', 'El Paso', 'Arlington', 'Corpus Christi', 'Plano', 'Lubbock', 'Laredo', 'Irving', 'Frisco', 'McKinney', 'Denton', 'Waco', 'College Station'],
  Utah: ['Salt Lake City', 'West Valley City', 'Provo', 'Ogden', 'St. George', 'Orem'],
  Vermont: ['Burlington', 'Montpelier'],
  Virginia: ['Virginia Beach', 'Norfolk', 'Richmond', 'Arlington', 'Alexandria', 'Chesapeake', 'Charlottesville', 'Roanoke', 'Blacksburg'],
  Washington: ['Seattle', 'Spokane', 'Tacoma', 'Vancouver', 'Bellevue', 'Everett', 'Olympia', 'Bellingham'],
  'West Virginia': ['Charleston', 'Huntington', 'Morgantown'],
  Wisconsin: ['Milwaukee', 'Madison', 'Green Bay', 'Kenosha', 'Eau Claire'],
  Wyoming: ['Cheyenne', 'Casper', 'Laramie'],
};

// prettier-ignore
const ABBR: Record<string, string> = {
  Ontario: 'ON', Quebec: 'QC', 'British Columbia': 'BC', Alberta: 'AB', Manitoba: 'MB', Saskatchewan: 'SK', 'Nova Scotia': 'NS',
  'New Brunswick': 'NB', 'Newfoundland and Labrador': 'NL', 'Prince Edward Island': 'PE', Yukon: 'YT', 'Northwest Territories': 'NT', Nunavut: 'NU',
  Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA', Colorado: 'CO', Connecticut: 'CT', Delaware: 'DE',
  'District of Columbia': 'DC', Florida: 'FL', Georgia: 'GA', Hawaii: 'HI', Idaho: 'ID', Illinois: 'IL', Indiana: 'IN', Iowa: 'IA',
  Kansas: 'KS', Kentucky: 'KY', Louisiana: 'LA', Maine: 'ME', Maryland: 'MD', Massachusetts: 'MA', Michigan: 'MI', Minnesota: 'MN',
  Mississippi: 'MS', Missouri: 'MO', Montana: 'MT', Nebraska: 'NE', Nevada: 'NV', 'New Hampshire': 'NH', 'New Jersey': 'NJ',
  'New Mexico': 'NM', 'New York': 'NY', 'North Carolina': 'NC', 'North Dakota': 'ND', Ohio: 'OH', Oklahoma: 'OK', Oregon: 'OR',
  Pennsylvania: 'PA', 'Rhode Island': 'RI', 'South Carolina': 'SC', 'South Dakota': 'SD', Tennessee: 'TN', Texas: 'TX', Utah: 'UT',
  Vermont: 'VT', Virginia: 'VA', Washington: 'WA', 'West Virginia': 'WV', Wisconsin: 'WI', Wyoming: 'WY',
};

// Canada's 13 come first in CITIES, then the US; then the rest of the world, in WORLD's order (the server's too).
for (const c of WORLD) for (const r of c.regions) CITIES[r.name] = r.cities;
const ALSO: Record<string, string[]> = Object.fromEntries(WORLD.flatMap((c) => c.regions.map((r) => [r.name, r.also ?? []])));
export const REGIONS: Region[] = [
  ...Object.keys(CITIES).filter((name) => name in ABBR).map((name, i) => ({ name, abbr: ABBR[name], country: (i < 13 ? 'CA' : 'US') as Country })),
  ...WORLD.flatMap((c) => c.regions.map((r) => ({ name: r.name, abbr: r.abbr, country: c.code as Country }))),
];

export const regionsIn = (country: Country) => REGIONS.filter((r) => r.country === country);
export const citiesIn = (region: string) => CITIES[region] ?? [];

/**
 * A name as phones spell it, for comparing: no accents, case, punctuation, "County" or "Region"
 * ("Co. Dublin", "Manawatu-Wanganui Region", "Møre og Romsdal"). Letters of any script survive, so Arabic names compare too.
 */
const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/^m[eé]xico city$/, 'mexicocity') // before "city" goes: Mexico City isn't the state of México
    .replace(/^(county|co\.|region of|perifereia|województwo|județul|(république et )?canton( of| de| du)?|kanton|cantone|provincia( de| del)?|región( de| del)?)\s+/, '')
    .replace(/\s+(region|emirate|city|city and county|county|voivodeship|kraj|province)$/, '')
    .replace(/ø/g, 'o')
    .replace(/ł/g, 'l')
    .replace(/æ/g, 'ae')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '');

/**
 * A region from what a geocoder says: "NY", "New York", "ON", "Ontario", "Bavaria" or "Bayern". Give the country when
 * you have it: short forms repeat across countries (WA is Washington and Western Australia), and a country with one
 * region (Singapore) is that region even when the phone names none.
 */
export const findRegion = (s: string | null | undefined, country?: string | null) => {
  const here = country ? REGIONS.filter((r) => r.country === country.toUpperCase()) : REGIONS;
  const said = s ? plain(s) : '';
  const found = said
    ? (here.find((r) => plain(r.name) === said || ALSO[r.name]?.some((a) => plain(a) === said)) ??
      here.find((r) => r.abbr === s!.toUpperCase()))
    : undefined;
  return found ?? (country && here.length === 1 ? here[0] : null);
};

/** A city as the lists spell it, from what a phone said ("Munich" → "München", "cork city" → "Cork"); otherwise as said. */
export const cityName = (said: string, region: string) => {
  const listed = citiesIn(region);
  // a city named like its region ('Dubai', 'Berlin') goes by the region's other names too
  if (listed.includes(region) && ALSO[region]?.some((a) => plain(a) === plain(said))) return region;
  return listed.find((c) => plain(c) === plain(said)) ?? (listed.includes(CITY_ALSO[said]) ? CITY_ALSO[said] : said);
};

/**
 * The region and city a phone's reverse geocode is in, the way earshot spells them, or nulls. A country with one
 * city (Singapore) is that city even when the phone names none.
 *
 * Android often leaves the city out, or puts a postcode there, and has its name in another slot: Brooklyn is the
 * district, São Paulo the subregion, Buenos Aires the region. In København it's the region that's missing. In Greece
 * it can be a group of regions (Macedonia and Thrace), with the one you're in under it.
 */
export function placeNames(p: { isoCountryCode?: string | null; region?: string | null; subregion?: string | null; city?: string | null; district?: string | null }) {
  const from = p.isoCountryCode?.toUpperCase();
  const greek = from === 'GR';
  const found = findRegion(p.region, p.isoCountryCode) ?? (greek ? findRegion(p.subregion, 'GR') : null) ?? (p.city && (!p.region || greek) ? (REGIONS.find((r) => r.country === from && citiesIn(r.name).includes(cityName(p.city!.trim(), r.name))) ?? null) : null);
  // the capital and the province around it are both "Buenos Aires"; the city by that name is only ever the capital
  const region = found?.name === 'Buenos Aires' && plain(p.city ?? '') === 'buenosaires' ? findRegion('CABA', 'AR') : found;
  const only = region && regionsIn(region.country).length === 1 ? citiesIn(region.name)[0] : null;
  const listed = region ? citiesIn(region.name) : [];
  const known = (s?: string | null) => (s && region && listed.includes(cityName(s.trim(), region.name)) ? s.trim() : null);
  const city = p.city?.trim();
  // in Brazil the subregion is always the city, listed or not
  const elsewhere = () => known(p.district) ?? known(p.subregion) ?? (region?.country === 'BR' ? p.subregion?.trim() : listed.length === 1 ? known(p.region) : null);
  const said = only ?? (city && (!/\d/.test(city) || known(city)) ? city : elsewhere());
  return { region, city: said ? (region ? cityName(said, region.name) : said) : null };
}

export type PlaceHit =
  | { kind: 'country'; country: Country; name: string }
  | { kind: 'region'; country: Country; name: string }
  | { kind: 'city'; country: Country; region: string; name: string };

type Listed = { hit: PlaceHit; names: string[]; after: number };
let listed: Listed[] | null = null;
/** Every place with its spellings ready to compare. Worked out once: doing it on each letter typed was slow. */
export const preparePlaces = (): Listed[] => {
  if (listed) return listed;
  const otherNames = new Map<string, string[]>();
  for (const [from, to] of Object.entries(CITY_ALSO)) otherNames.set(to, [...(otherNames.get(to) ?? []), from]);
  const all: Listed[] = [];
  const add = (hit: PlaceHit, also: string[], after: number) => all.push({ hit, names: [hit.name, ...also].map(plain), after });
  const parted = new Set(COUNTRIES.filter((c) => regionsIn(c.code).length > 1).map((c) => c.code));
  for (const c of COUNTRIES) if (parted.has(c.code)) add({ kind: 'country', country: c.code, name: c.name }, [], 0);
  for (const r of REGIONS) {
    if (parted.has(r.country)) add({ kind: 'region', country: r.country, name: r.name }, ALSO[r.name] ?? [], 0.5);
    for (const city of citiesIn(r.name)) add({ kind: 'city', country: r.country, region: r.name, name: city }, otherNames.get(city) ?? [], 0.2);
  }
  return (listed = all);
};

/**
 * The home picker's search: countries, regions and listed cities whose name (or another spelling: "Bavaria", "Munich")
 * has what was typed in it, the ones starting with it first, up to `max`. `country` keeps it to one country.
 */
export function searchPlaces(typed: string, country?: Country | null, max = 8): PlaceHit[] {
  const q = plain(latin(typed));
  if (q.length < 2) return [];
  const hits: { hit: PlaceHit; s: number }[] = [];
  for (const { hit, names, after } of preparePlaces()) {
    if (country && hit.country !== country) continue;
    if (names.some((n) => n.startsWith(q))) hits.push({ hit, s: after });
    else if (names.some((n) => n.includes(q))) hits.push({ hit, s: after + 1 });
  }
  // stable sort keeps the lists' own order (biggest places first) within a score
  return hits.sort((a, b) => a.s - b.s).slice(0, max).map((h) => h.hit);
}

const isGta = (s: string) => (GTA as readonly string[]).includes(s);

/** The one string a home is stored as. */
export const homeKey = (city: string, region: string) => (region === 'Ontario' && isGta(city) ? city : `${city}, ${region}`);

/** "Austin" from "Austin, Texas"; GTA names as they are. */
export const cityOf = (home: string) => home.split(', ')[0];

/** "Texas" from "Austin, Texas"; the GTA is in Ontario. */
export const regionOf = (home: string) => (isGta(home) ? 'Ontario' : (home.split(', ')[1] ?? null));

/** The wider board above a home: the GTA for GTA cities, otherwise the whole state or province. */
export const widerOf = (home: string) => (isGta(home) ? REGION : (regionOf(home) ?? REGION));

/**
 * The whole-country board above a home ("Canada", "United States"), or null where the country is a single region
 * (Singapore, whose region board is already all of it). Same list as app.country_code on the server.
 */
export const countryOf = (home: string) => {
  const r = findRegion(regionOf(home));
  return r && regionsIn(r.country).length > 1 ? (COUNTRIES.find((c) => c.code === r.country)?.name ?? null) : null;
};
const isCountry = (scope: string) => COUNTRIES.some((c) => c.name === scope && regionsIn(c.code).length > 1);

/** The boards to offer from a home: your own, the wider one, the whole country, the world, and in the GTA its other cities. */
export const scopesFor = (home: string) => [
  home,
  widerOf(home),
  ...(countryOf(home) ? [countryOf(home)!] : []),
  EVERYWHERE,
  ...(isGta(home) ? GTA.filter((c) => c !== home) : []),
];

/** The board with every city on it. Same word as app.in_scope on the server. */
export const EVERYWHERE = 'World';

const THE = ['United States', 'United Kingdom', 'United Arab Emirates'];
/** A board's name in a sentence: "the GTA", "Texas", "Austin", "Canada", "the United States". */
export const scopeName = (scope: string) => (scope === REGION ? 'the GTA' : scope === EVERYWHERE ? 'the world' : THE.includes(scope) ? `the ${scope}` : cityOf(scope));

/** Whether a city's posts belong on a board (the same rule as app.in_scope on the server). */
export const inScope = (city: string, scope: string) =>
  scope === EVERYWHERE
    ? true
    : scope === REGION
      ? isGta(city)
      : REGIONS.some((r) => r.name === scope)
        ? regionOf(city) === scope
        : isCountry(scope)
          ? countryOf(city) === scope
          : city === scope;

/** A home someone may pick (the same rule as app.good_home on the server). */
export const goodHome = (home: string) => isGta(home) || (/^[^,]+, [^,]+$/.test(home) && home.length <= 80 && REGIONS.some((r) => r.name === regionOf(home)));

/** Outside the GTA, the start every phone-named neighbourhood id in a home city shares ('nb:US|TX|Austin|'); null in the GTA. */
export const spotPrefix = (home: string) => {
  const r = isGta(home) ? null : findRegion(regionOf(home));
  return r ? `nb:${r.country}|${r.abbr}|${cityOf(home)}|` : null;
};

/** Whether a board is a wide one (the GTA, a whole state or province, a country, or the world), where posts show their city. */
export const isWide = (scope: string) => scope === REGION || scope === EVERYWHERE || REGIONS.some((r) => r.name === scope) || isCountry(scope);
