import { areaById, namedArea } from '../areas';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cityName, cityOf, COUNTRIES, countryOf, findRegion, goodHome, homeKey, inScope, isWide, placeNames, regionOf, REGIONS, regionsIn, scopeName, scopesFor, searchPlaces, spotPrefix, widerOf } from '../places';
import { storeCountry } from '../../music/itunes';

describe('home cities', () => {
  test('GTA cities keep their bare names; everywhere else is "City, Region"', () => {
    expect(homeKey('Toronto', 'Ontario')).toBe('Toronto');
    expect(homeKey('Ottawa', 'Ontario')).toBe('Ottawa, Ontario');
    expect(homeKey('Austin', 'Texas')).toBe('Austin, Texas');
    expect([cityOf('Austin, Texas'), regionOf('Austin, Texas'), regionOf('Vaughan')]).toEqual(['Austin', 'Texas', 'Ontario']);
  });

  test('boards: your city, the wider one, the whole country, and the GTA’s other cities in the GTA', () => {
    expect(scopesFor('Austin, Texas')).toEqual(['Austin, Texas', 'Texas', 'United States', 'World']);
    expect(scopesFor('Toronto').slice(0, 5)).toEqual(['Toronto', 'GTA', 'Canada', 'World', 'Vaughan']);
    expect(scopesFor('Singapore, Singapore')).toEqual(['Singapore, Singapore', 'Singapore', 'World']); // one region is already all of it
    expect([scopeName('Canada'), scopeName('United States'), scopeName('United Kingdom')]).toEqual(['Canada', 'the United States', 'the United Kingdom']);
    expect([inScope('Vaughan', 'Canada'), inScope('Ottawa, Ontario', 'Canada'), inScope('Austin, Texas', 'Canada'), inScope('Leeds, England', 'United Kingdom')]).toEqual([true, true, false, true]);
    expect([isWide('Canada'), isWide('Norway'), isWide('Oslo, Oslo')]).toEqual([true, true, false]);
    expect([inScope('Toronto', 'World'), inScope('Oslo, Oslo', 'World'), isWide('World'), scopeName('World')]).toEqual([true, true, true, 'the world']);
    expect(widerOf('Ottawa, Ontario')).toBe('Ontario');
    expect([scopeName('GTA'), scopeName('Texas'), scopeName('Austin, Texas')]).toEqual(['the GTA', 'Texas', 'Austin']);
    expect([inScope('Dallas, Texas', 'Texas'), inScope('Portland, Maine', 'Portland, Oregon'), inScope('Toronto', 'Ontario')]).toEqual([true, false, true]);
  });

  test('the regions: 13 in Canada, 50 states and DC; geocoders say "NY" or "New York"', () => {
    expect([regionsIn('CA').length, regionsIn('US').length]).toEqual([13, 51]);
    expect(REGIONS.every((r) => r.abbr)).toBe(true);
    expect(findRegion('NY')?.name).toBe('New York');
    expect(findRegion('ontario')?.abbr).toBe('ON');
    expect(findRegion('Narnia')).toBeNull();
    expect([goodHome('Toronto'), goodHome('Austin, Texas'), goodHome('Ottawa'), goodHome('Gotham, Nowhere')]).toEqual([true, true, false, false]);
  });
});

describe('the rest of the world', () => {
  test('every country and its regions, with names unique across all of them (a name is the key on both sides)', () => {
    const counts = ['GB', 'IE', 'AU', 'NZ', 'SG', 'AE', 'DE', 'FR', 'ES', 'PT', 'AT', 'NO', 'PL', 'IN', 'PK', 'PH', 'NL', 'SE', 'DK', 'FI', 'MY', 'BR', 'CO', 'MX', 'IT', 'BE', 'CH', 'CZ', 'RO', 'AR', 'CL', 'PE', 'GR'].map((c) => regionsIn(c as never).length);
    expect(counts).toEqual([4, 26, 8, 16, 1, 7, 16, 13, 19, 20, 9, 15, 16, 36, 7, 18, 12, 21, 5, 19, 16, 27, 33, 32, 20, 3, 26, 14, 42, 24, 16, 25, 13]);
    expect(new Set(REGIONS.map((r) => r.name)).size).toBe(REGIONS.length);
    for (const c of ['GB', 'IE', 'AU', 'NZ', 'SG', 'AE', 'DE', 'FR', 'ES', 'PT', 'AT', 'NO', 'PL', 'IN', 'PK', 'PH', 'NL', 'SE', 'DK', 'FI', 'MY', 'BR', 'CO', 'MX', 'IT', 'BE', 'CH', 'CZ', 'RO', 'AR', 'CL', 'PE', 'GR'])
      expect(new Set(regionsIn(c as never).map((r) => r.abbr)).size).toBe(regionsIn(c as never).length);
  });

  test('the server lists the same regions, in the same order, in the same countries', () => {
    const sql = readFileSync(join(__dirname, '../../../supabase/schema.sql'), 'utf8');
    const list = /function app\.regions\(\)[\s\S]*?array\[([\s\S]*?)\]\s*\$\$/.exec(sql)![1];
    const names = [...list.matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'"));
    expect(names).toEqual(REGIONS.map((r) => r.name));
    const fills = /function app\.region_countries\(\)[\s\S]*?\$\$([\s\S]*?)\$\$/.exec(sql)![1];
    const countries = [...fills.matchAll(/array_fill\('(\w\w)'::text, array\[(\d+)\]\)/g)].flatMap((m) => Array(Number(m[2])).fill(m[1]));
    expect(countries).toEqual(REGIONS.map((r) => r.country));
    // and the same whole-country boards, none of them sharing a name with a region or a city
    const boards = /function app\.country_code\(scope text\)[\s\S]*?\$\$([\s\S]*?)\$\$/.exec(sql)![1];
    const server = [...boards.matchAll(/when '([^']+)' then '(\w\w)'/g)].map((m) => [m[1], m[2]]);
    const app = COUNTRIES.filter((c) => regionsIn(c.code).length > 1).map((c) => [c.name, c.code]);
    expect(server).toEqual(app);
    expect(app.every(([name]) => !REGIONS.some((r) => r.name === name))).toBe(true);
    expect(REGIONS.map((r) => countryOf(`X, ${r.name}`))).toEqual(REGIONS.map((r) => (r.country === 'SG' ? null : COUNTRIES.find((c) => c.code === r.country)!.name)));
  });

  test('regions however phones spell them, and short forms by the phone’s country', () => {
    const at = (s: string, c: string) => findRegion(s, c)?.name;
    expect([at('WA', 'US'), at('WA', 'AU'), at('TAS', 'NZ'), at('NSW', 'AU')]).toEqual(['Washington', 'Western Australia', 'Tasman', 'New South Wales']);
    expect([at('Bavaria', 'DE'), at('Bayern', 'DE'), at('North Rhine-Westphalia', 'DE'), at('Vienna', 'AT'), at('Styria', 'AT')]).toEqual(['Bayern', 'Bayern', 'Nordrhein-Westfalen', 'Wien', 'Steiermark']);
    expect([at('County Dublin', 'IE'), at('Co. Cork', 'IE'), at('Fingal', 'IE'), at('Limerick City and County', 'IE')]).toEqual(['Dublin', 'Cork', 'Dublin', 'Limerick']);
    expect([at('Catalunya', 'ES'), at('Catalonia', 'ES'), at('Comunitat Valenciana', 'ES'), at('Euskadi', 'ES')]).toEqual(['Cataluña', 'Cataluña', 'Comunidad Valenciana', 'País Vasco']);
    expect([at('Lisbon', 'PT'), at('Azores', 'PT'), at('Brittany', 'FR'), at("Provence-Alpes-Cote d'Azur", 'FR')]).toEqual(['Lisboa', 'Açores', 'Bretagne', "Provence-Alpes-Côte d'Azur"]);
    expect([at('More og Romsdal', 'NO'), at('Møre og Romsdal', 'NO'), at('Manawatu-Wanganui Region', 'NZ'), at('Hawkes Bay', 'NZ')]).toEqual(['Møre og Romsdal', 'Møre og Romsdal', 'Manawatū-Whanganui', "Hawke's Bay"]);
    expect([at('NCT of Delhi', 'IN'), at('Orissa', 'IN'), at('TG', 'IN'), at('Jammu & Kashmir', 'IN'), at('MH', 'IN'), at('Pondicherry', 'IN')]).toEqual([
      'Delhi', 'Odisha', 'Telangana', 'Jammu and Kashmir', 'Maharashtra', 'Puducherry',
    ]);
    expect([at('Mazowieckie', 'PL'), at('Masovian Voivodeship', 'PL'), at('województwo łódzkie', 'PL'), at('Lodz Voivodeship', 'PL'), at('Lesser Poland', 'PL')]).toEqual([
      'Mazowieckie', 'Mazowieckie', 'Łódzkie', 'Łódzkie', 'Małopolskie',
    ]);
    expect([at('Punjab', 'PK'), at('Punjab', 'IN'), at('پنجاب', 'PK'), at('KPK', 'PK'), at('Islamabad', 'PK'), at('Azad Kashmir', 'PK')]).toEqual([
      'Punjab (Pakistan)', 'Punjab', 'Punjab (Pakistan)', 'Khyber Pakhtunkhwa', 'Islamabad Capital Territory', 'Azad Jammu and Kashmir',
    ]);
    expect([at('Cebu', 'PH'), at('NCR', 'PH'), at('Calabarzon', 'PH'), at('North Holland', 'NL'), at('Stockholms län', 'SE'), at('Skåne County', 'SE')]).toEqual([
      'Central Visayas', 'Metro Manila', 'Calabarzon', 'Noord-Holland', 'Stockholm', 'Skåne',
    ]);
    expect([at('Capital Region of Denmark', 'DK'), at('Region Midtjylland', 'DK'), at('Nyland', 'FI'), at('Lapland', 'FI'), at('Pulau Pinang', 'MY'), at('Federal Territory of Kuala Lumpur', 'MY')]).toEqual([
      'Hovedstaden', 'Midtjylland', 'Uusimaa', 'Lappi', 'Penang', 'Kuala Lumpur',
    ]);
    expect([at('SP', 'BR'), at('Sao Paulo', 'BR'), at('Federal District', 'BR'), at('MS', 'BR'), at('MS', 'US'), at('Parana', 'BR')]).toEqual([
      'São Paulo', 'São Paulo', 'Distrito Federal', 'Mato Grosso do Sul', 'Mississippi', 'Paraná',
    ]);
    expect([at('Amazonas', 'CO'), at('Amazonas', 'BR'), at('Bogotá D.C.', 'CO'), at('DC', 'CO'), at('DC', 'US'), at('Atlantico', 'CO')]).toEqual([
      'Amazonas (Colombia)', 'Amazonas', 'Bogotá', 'Bogotá', 'District of Columbia', 'Atlántico',
    ]);
    expect([at('Mexico City', 'MX'), at('CDMX', 'MX'), at('México', 'MX'), at('Estado de México', 'MX'), at('State of Mexico', 'MX'), at('N.L.', 'MX'), at('B.C.', 'MX'), at('BC', 'CA'), at('NL', 'CA'), at('Michoacan', 'MX')]).toEqual([
      'Ciudad de México', 'Ciudad de México', 'Estado de México', 'Estado de México', 'Estado de México', 'Nuevo León', 'Baja California', 'British Columbia', 'Newfoundland and Labrador', 'Michoacán',
    ]);
    expect([at('Lombardy', 'IT'), at('Lombardia', 'IT'), at('RM', 'IT'), at('CO', 'IT'), at('CO', 'US'), at('Friuli Venezia Giulia', 'IT'), at('Aosta Valley', 'IT'), at('Trentino-Alto Adige/Südtirol', 'IT')]).toEqual([
      'Lombardia', 'Lombardia', 'Lazio', 'Lombardia', 'Colorado', 'Friuli-Venezia Giulia', "Valle d'Aosta", 'Trentino-Alto Adige',
    ]);
    expect([at('Flanders', 'BE'), at('Antwerpen', 'BE'), at('Limburg', 'BE'), at('Limburg', 'NL'), at('Bruxelles-Capitale', 'BE'), at('Hainaut', 'BE')]).toEqual(['Vlaanderen', 'Vlaanderen', 'Vlaanderen', 'Limburg', 'Brussels', 'Wallonie']);
    expect([at('Canton of Zurich', 'CH'), at('Kanton Bern', 'CH'), at('Canton de Vaud', 'CH'), at('Geneva', 'CH'), at('Grisons', 'CH'), at('Basel-City', 'CH'), at('BE', 'CH')]).toEqual(['Zürich', 'Bern', 'Vaud', 'Genève', 'Graubünden', 'Basel-Stadt', 'Bern']);
    expect([at('Prague', 'CZ'), at('Hlavní město Praha', 'CZ'), at('South Moravian Region', 'CZ'), at('Jihomoravský', 'CZ'), at('Kraj Vysočina', 'CZ'), at('Plzeň Region', 'CZ')]).toEqual(['Praha', 'Praha', 'Jihomoravský kraj', 'Jihomoravský kraj', 'Vysočina', 'Plzeňský kraj']);
    expect([at('Cluj County', 'RO'), at('Județul Iași', 'RO'), at('Bucharest', 'RO'), at('Timis', 'RO'), at('Timiş', 'RO')]).toEqual(['Cluj', 'Iași', 'București', 'Timiș', 'Timiș']);
    expect([at('Córdoba', 'AR'), at('Cordoba', 'CO'), at('La Rioja', 'AR'), at('La Rioja', 'ES'), at('Provincia de Buenos Aires', 'AR'), at('Buenos Aires Province', 'AR'), at('CABA', 'AR'), at('Ciudad Autónoma de Buenos Aires', 'AR')]).toEqual([
      'Córdoba (Argentina)', 'Córdoba', 'La Rioja (Argentina)', 'La Rioja', 'Buenos Aires', 'Buenos Aires', 'Ciudad de Buenos Aires', 'Ciudad de Buenos Aires',
    ]);
    expect([at('Santiago Metropolitan Region', 'CL'), at('Región Metropolitana de Santiago', 'CL'), at('Región de Valparaíso', 'CL'), at('Región del Biobío', 'CL'), at("O'Higgins Region", 'CL'), at('Región de La Araucanía', 'CL')]).toEqual([
      'Región Metropolitana', 'Región Metropolitana', 'Valparaíso', 'Biobío', "O'Higgins", 'La Araucanía',
    ]);
    expect([at('Amazonas', 'PE'), at('Lima Province', 'PE'), at('Provincia de Lima', 'PE'), at('Cuzco', 'PE'), at('Región de Murcia', 'ES')]).toEqual(['Amazonas (Perú)', 'Lima', 'Lima', 'Cusco', 'Región de Murcia']);
    expect([at('Attica', 'GR'), at('Attiki', 'GR'), at('Perifereia Attikis', 'GR'), at('Region of Crete', 'GR'), at('I', 'GR'), at('Central Macedonia', 'GR')]).toEqual(['Attica', 'Attica', 'Attica', 'Crete', 'Attica', 'Central Macedonia']);
    expect([at('دبي', 'AE'), at('Abu Zaby', 'AE'), at('Dubai Emirate', 'AE')]).toEqual(['Dubai', 'Abu Dhabi', 'Dubai']);
  });

  test('cities as the lists spell them, and Singapore with nothing named', () => {
    expect([cityName('Munich', 'Bayern'), cityName('München', 'Bayern'), cityName('Vienna', 'Wien'), cityName('Erding', 'Bayern')]).toEqual(['München', 'München', 'Wien', 'Erding']);
    expect([cityName('Bangalore', 'Karnataka'), cityName('Gurgaon', 'Haryana'), cityName('Bombay', 'Maharashtra')]).toEqual(['Bengaluru', 'Gurugram', 'Mumbai']);
    expect([cityName('Warsaw', 'Mazowieckie'), cityName('Krakow', 'Małopolskie'), cityName('Cracow', 'Małopolskie'), cityName('Wroclaw', 'Dolnośląskie'), cityName('Lodz', 'Łódzkie')]).toEqual([
      'Warszawa', 'Kraków', 'Kraków', 'Wrocław', 'Łódź',
    ]);
    expect([cityName('Copenhagen', 'Hovedstaden'), cityName('Gothenburg', 'Västra Götaland'), cityName('The Hague', 'Zuid-Holland'), cityName('Malacca', 'Melaka'), cityName('Quezon City', 'Metro Manila')]).toEqual([
      'København', 'Göteborg', 'Den Haag', 'Melaka', 'Quezon City',
    ]);
    expect([cityName('Sao Paulo', 'São Paulo'), cityName('Brasilia', 'Distrito Federal'), cityName('Florianopolis', 'Santa Catarina'), cityName('Medellin', 'Antioquia'), cityName('Bogota', 'Bogotá')]).toEqual(['São Paulo', 'Brasília', 'Florianópolis', 'Medellín', 'Bogotá']);
    expect([cityName('Mexico City', 'Ciudad de México'), cityName('Cancun', 'Quintana Roo'), cityName('Juárez', 'Chihuahua'), cityName('Oaxaca de Juárez', 'Oaxaca'), cityName('Juárez', 'Nuevo León')]).toEqual(['Ciudad de México', 'Cancún', 'Ciudad Juárez', 'Oaxaca', 'Juárez']);
    expect(searchPlaces('mexico city')[0]).toMatchObject({ country: 'MX', name: 'Ciudad de México' });
    expect(searchPlaces('mexico')[0]).toMatchObject({ kind: 'country', name: 'Mexico' });
    expect([cityName('Rome', 'Lazio'), cityName('Florence', 'Toscana'), cityName('Naples', 'Campania'), cityName('Naples', 'Florida'), cityName('Syracuse', 'New York'), cityName('Reggio nell’Emilia', 'Emilia-Romagna'), cityName('Forli', 'Emilia-Romagna')]).toEqual([
      'Roma', 'Firenze', 'Napoli', 'Naples', 'Syracuse', 'Reggio Emilia', 'Forlì',
    ]);
    expect(searchPlaces('milan')[0]).toMatchObject({ country: 'IT', name: 'Milano' });
    expect(searchPlaces('italy')[0]).toMatchObject({ kind: 'country', name: 'Italy' });
    expect([cityName('Antwerp', 'Vlaanderen'), cityName('Ixelles', 'Brussels'), cityName('Elsene', 'Brussels'), cityName('Geneva', 'Genève'), cityName('Geneva', 'New York'), cityName('Biel/Bienne', 'Bern'), cityName('Praha 5', 'Praha'), cityName('Pilsen', 'Plzeňský kraj'), cityName('Sector 3', 'București'), cityName('Bucharest', 'București'), cityName('Santiago de Chile', 'Región Metropolitana'), cityName('Cuzco', 'Cusco')]).toEqual([
      'Antwerpen', 'Brussels', 'Brussels', 'Genève', 'Geneva', 'Biel', 'Praha', 'Plzeň', 'București', 'București', 'Santiago', 'Cusco',
    ]);
    expect([cityName('Athina', 'Attica'), cityName('Iraklio', 'Crete'), cityName('Irakleio', 'Attica'), cityName('Patra', 'Western Greece')]).toEqual(['Athens', 'Heraklion', 'Irakleio', 'Patras']);
    for (const typed of ['Αθήνα', 'αθην', 'athens']) expect(searchPlaces(typed, 'GR')[0]).toMatchObject({ country: 'GR', name: 'Athens' });
    expect(searchPlaces('greece')[0]).toMatchObject({ kind: 'country', name: 'Greece' });
    // Buenos Aires is a city and the province around it
    const ba = (region: string, city: string) => placeNames({ isoCountryCode: 'AR', region, city });
    expect([ba('Buenos Aires', 'Buenos Aires'), ba('CABA', 'Ciudad Autónoma de Buenos Aires'), ba('Buenos Aires', 'La Plata')].map((p) => `${p.city}, ${p.region?.name}`)).toEqual([
      'Buenos Aires, Ciudad de Buenos Aires', 'Buenos Aires, Ciudad de Buenos Aires', 'La Plata, Buenos Aires',
    ]);
    expect([searchPlaces('buenos')[0], searchPlaces('prague')[0], searchPlaces('geneva')[0], searchPlaces('czech')[0], searchPlaces('peru')[0]]).toEqual([
      expect.objectContaining({ kind: 'city', name: 'Buenos Aires' }), expect.objectContaining({ name: 'Praha' }), expect.objectContaining({ name: 'Genève' }), expect.objectContaining({ kind: 'country', name: 'Czechia' }), expect.objectContaining({ kind: 'country', name: 'Peru' }),
    ]);
    expect([cityName('Frankfurt', 'Hessen'), cityName('Frankfurt', 'Brandenburg')]).toEqual(['Frankfurt am Main', 'Frankfurt']);
    expect(placeNames({ isoCountryCode: 'SG', region: null, city: null })).toEqual({ region: expect.objectContaining({ name: 'Singapore' }), city: 'Singapore' });
    expect(placeNames({ isoCountryCode: 'DE', region: 'Bavaria', city: 'Munich' }).city).toBe('München');
    expect(placeNames({ isoCountryCode: 'AU', region: 'WA', city: 'Perth' }).region?.name).toBe('Western Australia');
    expect(placeNames({ isoCountryCode: 'JP', region: 'Tokyo', city: 'Shibuya' }).region).toBeNull();
    // a home city's spots start the way the phone's ids do, whichever language the phone speaks
    expect(spotPrefix('München, Bayern')).toBe('nb:DE|BY|München|');
    expect(namedArea('DE', findRegion('Bavaria', 'DE')!.abbr, placeNames({ isoCountryCode: 'DE', region: 'Bavaria', city: 'Munich' }).city, 'Schwabing')!.id).toBe('nb:DE|BY|München|Schwabing');
  });
});

describe('neighbourhoods the phone names', () => {
  test('the names travel in the id, so any phone can show them', () => {
    const a = namedArea('US', 'NY', 'Brooklyn', 'Williamsburg')!;
    expect(a).toEqual({ id: 'nb:US|NY|Brooklyn|Williamsburg', name: 'Williamsburg', city: 'Brooklyn' });
    expect(areaById(a.id)).toEqual(a);
    expect(namedArea('US', 'TX', 'Marfa', null)!.name).toBe('Marfa');
    expect(namedArea('US', 'TX', null, 'Somewhere')).toBeNull();
    expect(namedArea('US', 'CA', 'L'.repeat(40), 'X'.repeat(40))!.id.length).toBeLessThanOrEqual(64);
    // a home city's spots are the ids that start the same way, whatever the geocoder called the state
    expect(spotPrefix('Brooklyn, New York')).toBe('nb:US|NY|Brooklyn|');
    expect(namedArea('US', findRegion('New York')!.abbr, 'Brooklyn', 'Williamsburg')!.id.startsWith(spotPrefix('Brooklyn, New York')!)).toBe(true);
    expect(spotPrefix('Toronto')).toBeNull();
  });
});

test('music search uses the phone’s store country', () => {
  expect([storeCountry('en-US'), storeCountry('fr-CA'), storeCountry('en')]).toEqual(['US', 'CA', 'CA']);
});

describe('searching for home', () => {
  const names = (q: string, c?: string) => searchPlaces(q, c as never).map((h) => `${h.kind}:${h.name}`);
  test('countries, regions and cities, by any spelling, starting-with first', () => {
    expect(names('krak')).toEqual(['city:Kraków']);
    expect(names('lahore')).toEqual(['city:Lahore']);
    expect(names('karachi')).toEqual(['city:Karachi']);
    expect(names('warsaw')).toEqual(['city:Warszawa']);
    expect(names('bavaria')).toEqual(['region:Bayern']);
    expect(names('pol')[0]).toBe('country:Poland');
    expect(names('lesser pol')).toEqual(['region:Małopolskie']);
    expect(names('munich')).toEqual(['city:München']);
    expect(names('ontario')[0]).toBe('region:Ontario');
    expect(names('a')).toEqual([]);
    expect(searchPlaces('o').length).toBe(0);
    expect(searchPlaces('on').length).toBeLessThanOrEqual(8);
  });
  test('kept to one country when moving home by hand', () => {
    expect(names('perth', 'AU')).toEqual(['city:Perth']);
    expect(searchPlaces('perth', 'AU')[0]).toMatchObject({ region: 'Western Australia' });
    expect(names('perth').length).toBeGreaterThan(1);
  });
});
