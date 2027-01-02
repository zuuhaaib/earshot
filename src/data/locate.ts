/**
 * The one place earshot touches the phone's location.
 *
 * A reading is turned into a coarse area on the spot and the coordinates go
 * out of scope right here. They are never returned, stored or logged, and the
 * only place they're sent is the phone's own map service (Apple's on iPhone),
 * to get the neighbourhood's name. Earshot's server never sees them.
 * Foreground only: there is no background location anywhere in the app.
 */
import * as Location from 'expo-location';
import { areaFromCoords, gtaArea, namedArea } from './areas';
import { COUNTRIES, homeKey, placeNames } from './places';
import { inLatin, placeNamesAt } from './placeNamesAt';
import type { Area } from './types';

export type LocateResult = { ok: true; area: Area } | { ok: false; reason: 'denied' | 'off' | 'unavailable' };
export type HomeResult = { ok: true; home: string } | { ok: false; reason: 'denied' | 'off' | 'unavailable' | 'elsewhere' | 'unnamed' };

const timeout = <T,>(ms: number) => new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));

async function coords() {
  // A position the phone already has from the last ten minutes is plenty for a neighbourhood, and instant.
  const recent = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60_000 }).catch(() => null);
  // Not "Low": on Android that never wakes the location hardware, so it waits for another app to ask and times out.
  const pos =
    recent ??
    (await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), timeout<Location.LocationObject>(20_000)]));
  return { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
}

const placeAt = async (at: { latitude: number; longitude: number }) => {
  const [p] = await Promise.race([Location.reverseGeocodeAsync(at), timeout<Location.LocationGeocodedAddress[]>(8_000)]).catch(() => []);
  return p ? inLatin(p) : null;
};

async function read(): Promise<Area> {
  const at = await coords();
  const gta = gtaArea(at.latitude, at.longitude);
  if (gta) return gta;
  const p = await placeAt(at);
  if (!p) return areaFromCoords(at.latitude, at.longitude);
  // swapped for a city earshot knows, the neighbourhood's name would be in the other language still, so it's left off
  const said = placeNames(p);
  const known = placeNamesAt(p, at.latitude, at.longitude);
  const swapped = !!known.city && known.city !== said.city;
  const names = swapped ? known : said;
  const named = namedArea(p.isoCountryCode, names.region?.abbr ?? p.region, names.city, swapped || p.district === names.city ? null : p.district);
  return named ?? areaFromCoords(at.latitude, at.longitude);
}

async function allowed(prompt: boolean) {
  const perm = prompt ? await Location.requestForegroundPermissionsAsync() : await Location.getForegroundPermissionsAsync();
  if (!perm.granted) return 'denied' as const;
  if (!(await Location.hasServicesEnabledAsync().catch(() => true))) return 'off' as const;
  return null;
}

/** Ask permission, then find the home city you're in: "Austin, Texas", or a bare GTA name. Only the countries earshot is in (COUNTRIES in places.ts). */
export async function locateHome(): Promise<HomeResult> {
  try {
    const no = await allowed(true);
    if (no) return { ok: false, reason: no };
    const at = await coords();
    const p = await placeAt(at);
    if (!p) return { ok: false, reason: 'unavailable' };
    const { region, city } = placeNamesAt(p, at.latitude, at.longitude);
    if (!city && placeNames(p).city && COUNTRIES.some((c) => c.code === p.isoCountryCode?.toUpperCase())) return { ok: false, reason: 'unnamed' };
    if (!city || !region) return { ok: false, reason: 'elsewhere' };
    return { ok: true, home: homeKey(city, region.name) };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** Ask permission (this shows the system prompt the first time), then find the area. */
export async function locateArea(): Promise<LocateResult> {
  try {
    const no = await allowed(true);
    if (no) return { ok: false, reason: no };
    return { ok: true, area: await read() };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** Re-check the area without ever prompting: only works if permission was already given. */
export async function relocateQuietly(): Promise<Area | null> {
  try {
    return (await allowed(false)) ? null : await read();
  } catch {
    return null;
  }
}
