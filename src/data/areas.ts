/**
 * Places, at the only resolution earshot is allowed to know them.
 *
 * A GPS reading is turned into one of these neighbourhood-sized areas the
 * moment it arrives (see `areaFromCoords`) and the coordinates are dropped.
 * Nothing finer than an area id is ever stored, compared or shown.
 */
import { TOWNS } from './towns';
import type { Area } from './types';

type Zone = Area & { lat: number; lng: number };

const ZONES: Zone[] = [
  // Toronto
  { id: 'to-downtown', name: 'Downtown core', city: 'Toronto', lat: 43.651, lng: -79.3832 },
  { id: 'to-queen-west', name: 'Queen West', city: 'Toronto', lat: 43.6468, lng: -79.408 },
  { id: 'to-kensington', name: 'Kensington & Chinatown', city: 'Toronto', lat: 43.6545, lng: -79.4005 },
  { id: 'to-annex', name: 'The Annex', city: 'Toronto', lat: 43.669, lng: -79.407 },
  { id: 'to-yorkville', name: 'U of T & Yorkville', city: 'Toronto', lat: 43.668, lng: -79.393 },
  { id: 'to-little-italy', name: 'Little Italy', city: 'Toronto', lat: 43.6553, lng: -79.418 },
  { id: 'to-liberty', name: 'Liberty Village', city: 'Toronto', lat: 43.638, lng: -79.42 },
  { id: 'to-parkdale', name: 'Parkdale', city: 'Toronto', lat: 43.64, lng: -79.437 },
  { id: 'to-roncy', name: 'Roncesvalles & High Park', city: 'Toronto', lat: 43.649, lng: -79.45 },
  { id: 'to-junction', name: 'The Junction', city: 'Toronto', lat: 43.6655, lng: -79.465 },
  { id: 'to-st-clair', name: 'St. Clair West', city: 'Toronto', lat: 43.68, lng: -79.43 },
  { id: 'to-leslieville', name: 'Leslieville', city: 'Toronto', lat: 43.6626, lng: -79.337 },
  { id: 'to-danforth', name: 'The Danforth', city: 'Toronto', lat: 43.678, lng: -79.349 },
  { id: 'to-east-york', name: 'East York', city: 'Toronto', lat: 43.691, lng: -79.328 },
  { id: 'to-beaches', name: 'The Beaches', city: 'Toronto', lat: 43.671, lng: -79.296 },
  { id: 'to-yonge-eg', name: 'Yonge & Eglinton', city: 'Toronto', lat: 43.7065, lng: -79.3985 },
  { id: 'to-north-york', name: 'North York Centre', city: 'Toronto', lat: 43.768, lng: -79.4125 },
  { id: 'to-york-u', name: 'York University', city: 'Toronto', lat: 43.7735, lng: -79.5019 },
  { id: 'to-scarborough', name: 'Scarborough Town Centre', city: 'Toronto', lat: 43.776, lng: -79.2578 },
  { id: 'to-etobicoke', name: 'Etobicoke lakeshore', city: 'Toronto', lat: 43.602, lng: -79.501 },
  // Vaughan
  { id: 'va-vmc', name: 'Vaughan Metropolitan Centre', city: 'Vaughan', lat: 43.794, lng: -79.527 },
  { id: 'va-woodbridge', name: 'Woodbridge', city: 'Vaughan', lat: 43.783, lng: -79.599 },
  { id: 'va-maple', name: 'Maple', city: 'Vaughan', lat: 43.853, lng: -79.509 },
  { id: 'va-thornhill', name: 'Thornhill', city: 'Vaughan', lat: 43.816, lng: -79.424 },
  // The rest of the GTA
  { id: 'mi-square-one', name: 'Square One', city: 'Mississauga', lat: 43.593, lng: -79.642 },
  { id: 'mi-port-credit', name: 'Port Credit', city: 'Mississauga', lat: 43.551, lng: -79.586 },
  { id: 'br-downtown', name: 'Downtown Brampton', city: 'Brampton', lat: 43.685, lng: -79.76 },
  { id: 'br-bramalea', name: 'Bramalea', city: 'Brampton', lat: 43.716, lng: -79.723 },
  { id: 'ma-unionville', name: 'Unionville', city: 'Markham', lat: 43.866, lng: -79.311 },
  { id: 'rh-centre', name: 'Richmond Hill Centre', city: 'Richmond Hill', lat: 43.878, lng: -79.438 },
  { id: 'oa-downtown', name: 'Downtown Oakville', city: 'Oakville', lat: 43.447, lng: -79.666 },
];

/** Areas you can pick by hand, without coordinates attached. */
export const areas: Area[] = ZONES.map(({ id, name, city }) => ({ id, name, city }));

/** The home cities on offer. The GTA region rolls all of them up. */
export const cities = ['Toronto', 'Vaughan', 'Mississauga', 'Brampton', 'Markham', 'Richmond Hill', 'Oakville'] as const;
export const REGION = 'GTA';

const OFF_MAP_PREFIX = 'cell:';

// Outside the GTA, an area is a whole town. The id is the town's name, so it never changes as the list grows.
// (The server doesn't know town names: "songs that found each other" says "near you" for these.)
const townId = (name: string) =>
  `town:${name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
const TOWN_ZONES: Zone[] = TOWNS.map(([name, lat, lng]) => ({ id: townId(name), name, city: name, lat, lng }));
/** How far from a town's centre still counts as that town. */
const TOWN_KM = 40;

// Named by the phone's geocoder: the names travel in the id, "nb:US|NY|Brooklyn|Williamsburg", so every phone can show it.
const NAMED_PREFIX = 'nb:';

/** An area from the geocoder's names, or null when it had none worth using. Stays under the server's 64-character id limit. */
export function namedArea(country: string | null, region: string | null, city: string | null, district: string | null): Area | null {
  const clean = (s: string | null, n: number) => (s ?? '').replace(/[|]/g, ' ').trim().slice(0, n);
  const [c, r, town, part] = [clean(country, 2), clean(region, 24), clean(city, 30), clean(district, 30)];
  if (!town) return null;
  return areaById(`${NAMED_PREFIX}${c}|${r}|${town}|${part}`.slice(0, 64));
}

export function areaById(id: string): Area {
  const z = ZONES.find((a) => a.id === id) ?? TOWN_ZONES.find((t) => t.id === id);
  if (z) return { id: z.id, name: z.name, city: z.city };
  if (id.startsWith(NAMED_PREFIX)) {
    const [, , city, part] = id.slice(NAMED_PREFIX.length).split('|');
    if (city) return { id, name: part || city, city };
  }
  // Somewhere we have no name for: an anonymous ~5 km square.
  return { id, name: 'Somewhere off our map', city: null };
}

export function km(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = Math.PI / 180;
  const x = (lng2 - lng1) * rad * Math.cos(((lat1 + lat2) / 2) * rad);
  const y = (lat2 - lat1) * rad;
  return Math.hypot(x, y) * 6371;
}

/** The GTA's own neighbourhood within 8 km, or null. These win over the geocoder's names, so the GTA stays as it was. */
export function gtaArea(lat: number, lng: number): Area | null {
  const z = ZONES.map((z) => [z, km(lat, lng, z.lat, z.lng)] as const).sort((a, b) => a[1] - b[1])[0];
  return z && z[1] <= 8 ? { id: z[0].id, name: z[0].name, city: z[0].city } : null;
}

/**
 * Coarsen a location reading without the geocoder (offline, or it had no name). Inside the GTA that's the
 * nearest named neighbourhood; elsewhere it's the nearest town on earshot's list;
 * failing both, a ~5 km grid square, so Nearby still works anywhere.
 */
export function areaFromCoords(lat: number, lng: number): Area {
  const nearest = (zones: Zone[], within: number) => {
    let best: Zone | null = null;
    let bestKm = within;
    for (const z of zones) {
      const d = km(lat, lng, z.lat, z.lng);
      if (d <= bestKm) {
        best = z;
        bestKm = d;
      }
    }
    return best;
  };
  const found = nearest(ZONES, 8) ?? nearest(TOWN_ZONES, TOWN_KM);
  if (found) return { id: found.id, name: found.name, city: found.city };
  const cell = (v: number) => (Math.round(v / 0.05) * 0.05).toFixed(2);
  return areaById(`${OFF_MAP_PREFIX}${cell(lat)}:${cell(lng)}`);
}
