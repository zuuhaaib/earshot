import { areaById, namedArea } from '../areas';
import { cityOf, findRegion, goodHome, homeKey, inScope, regionOf, REGIONS, regionsIn, scopeName, scopesFor, spotPrefix, widerOf } from '../places';
import { storeCountry } from '../../music/itunes';

describe('home cities', () => {
  test('GTA cities keep their bare names; everywhere else is "City, Region"', () => {
    expect(homeKey('Toronto', 'Ontario')).toBe('Toronto');
    expect(homeKey('Ottawa', 'Ontario')).toBe('Ottawa, Ontario');
    expect(homeKey('Austin', 'Texas')).toBe('Austin, Texas');
    expect([cityOf('Austin, Texas'), regionOf('Austin, Texas'), regionOf('Vaughan')]).toEqual(['Austin', 'Texas', 'Ontario']);
  });

  test('boards: your city, the wider one, and the GTA’s other cities in the GTA', () => {
    expect(scopesFor('Austin, Texas')).toEqual(['Austin, Texas', 'Texas']);
    expect(scopesFor('Toronto').slice(0, 3)).toEqual(['Toronto', 'GTA', 'Vaughan']);
    expect(widerOf('Ottawa, Ontario')).toBe('Ontario');
    expect([scopeName('GTA'), scopeName('Texas'), scopeName('Austin, Texas')]).toEqual(['the GTA', 'Texas', 'Austin']);
    expect([inScope('Dallas, Texas', 'Texas'), inScope('Portland, Maine', 'Portland, Oregon'), inScope('Toronto', 'Ontario')]).toEqual([true, false, true]);
  });

  test('the regions: 13 in Canada, 50 states and DC; geocoders say "NY" or "New York"', () => {
    expect([regionsIn('CA').length, regionsIn('US').length]).toEqual([13, 51]);
    expect(REGIONS.every((r) => r.abbr)).toBe(true);
    expect(findRegion('NY')?.name).toBe('New York');
    expect(findRegion('ontario')?.abbr).toBe('ON');
    expect(findRegion('Bavaria')).toBeNull();
    expect([goodHome('Toronto'), goodHome('Austin, Texas'), goodHome('Ottawa'), goodHome('Gotham, Nowhere')]).toEqual([true, true, false, false]);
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
