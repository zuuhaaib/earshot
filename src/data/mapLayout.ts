/**
 * Where each neighbourhood sits on the city maps (src/ui/CityMap.tsx), as 0..1 across and 0..1 down.
 * Hand-placed: roughly where each place really is, spaced so no two names collide (a test checks).
 */
export type MapName = 'toronto' | 'around';
export type Spot = [id: string, label: string, x: number, y: number];

export const MAPS: Record<MapName, { title: string; spots: Spot[]; rivers: boolean }> = {
  toronto: {
    title: 'Toronto',
    rivers: true, // the Humber and the Don, so the city has some shape
    spots: [
      ['to-york-u', 'York U', 0.14, 0.04],
      ['to-north-york', 'North York', 0.48, 0.08],
      ['to-scarborough', 'Scarborough', 0.86, 0.12],
      ['to-yonge-eg', 'Yonge & Eg', 0.5, 0.22],
      ['to-st-clair', 'St. Clair W', 0.26, 0.32],
      ['to-east-york', 'East York', 0.82, 0.3],
      ['to-yorkville', 'Yorkville', 0.53, 0.4],
      ['to-annex', 'Annex', 0.33, 0.47],
      ['to-junction', 'Junction', 0.1, 0.46],
      ['to-danforth', 'Danforth', 0.78, 0.5],
      ['to-little-italy', 'Little Italy', 0.26, 0.6],
      ['to-kensington', 'Kensington', 0.56, 0.58],
      ['to-roncy', 'Roncy', 0.07, 0.69],
      ['to-beaches', 'Beaches', 0.94, 0.66],
      ['to-queen-west', 'Queen W', 0.38, 0.72],
      ['to-leslieville', 'Leslieville', 0.76, 0.74],
      ['to-downtown', 'Downtown', 0.58, 0.84],
      ['to-parkdale', 'Parkdale', 0.18, 0.84],
      ['to-liberty', 'Liberty', 0.4, 0.95],
      ['to-etobicoke', 'Etobicoke', 0.06, 0.98],
    ],
  },
  around: {
    title: 'Around Toronto',
    rivers: false,
    spots: [
      ['rh-centre', 'Richmond Hill', 0.6, 0.04],
      ['va-maple', 'Maple', 0.4, 0.14],
      ['ma-unionville', 'Unionville', 0.86, 0.14],
      ['br-bramalea', 'Bramalea', 0.16, 0.28],
      ['va-thornhill', 'Thornhill', 0.68, 0.3],
      ['va-vmc', 'VMC', 0.48, 0.36],
      ['br-downtown', 'Brampton', 0.06, 0.44],
      ['va-woodbridge', 'Woodbridge', 0.3, 0.5],
      ['mi-square-one', 'Square One', 0.18, 0.7],
      ['mi-port-credit', 'Port Credit', 0.36, 0.88],
      ['oa-downtown', 'Oakville', 0.06, 0.98],
    ],
  },
};

/** Where the "toronto" marker sits on the Around Toronto map (tap it to go back to the city). */
export const TORONTO_ON_AROUND = { x: 0.74, y: 0.72 };

/** Which map to open: wherever you are now, else your home city's. */
export function mapFor(areaId: string | null | undefined, homeCity: string | null | undefined): MapName {
  for (const name of ['toronto', 'around'] as const) if (areaId && MAPS[name].spots.some(([id]) => id === areaId)) return name;
  return homeCity && homeCity !== 'Toronto' ? 'around' : 'toronto';
}
