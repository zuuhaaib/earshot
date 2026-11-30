import { areaById, areaFromCoords } from '../areas';
import { TOWNS } from '../towns';

describe('towns outside the GTA', () => {
  it('names a trip to St. Catharines, and everyone there shares one area', () => {
    const downtown = areaFromCoords(43.1594, -79.2469);
    const edgeOfTown = areaFromCoords(43.19, -79.2);
    expect(downtown).toEqual({ id: 'town:st-catharines', name: 'St. Catharines', city: 'St. Catharines' });
    expect(edgeOfTown.id).toBe(downtown.id);
  });

  it('keeps Toronto’s own neighbourhoods first', () => {
    expect(areaFromCoords(43.6515, -79.3835).id).toBe('to-downtown');
  });

  it('still falls back to an unnamed square in the middle of nowhere', () => {
    expect(areaFromCoords(40, -45).name).toBe('Somewhere off our map');
  });

  it('every town has its own id, and the id finds the same town again', () => {
    const ids = TOWNS.map(([name, lat, lng]) => areaFromCoords(lat, lng).id);
    expect(new Set(ids).size).toBe(TOWNS.length);
    expect(areaById('town:orleans').name).toBe('Orléans');
    for (const [name, lat, lng] of TOWNS) expect(areaById(areaFromCoords(lat, lng).id).name).toBe(name);
  });
});
