/** What's said about a twin. */
import { cityOf, COUNTRIES, findRegion, regionOf, scopeName } from './places';
import type { Twin } from './types';

/** Said under the percentage. Nobody under 49 is ever a twin (0.35 before app.match_percent lifts it). */
export const verdict = (percent: number) =>
  percent >= 90
    ? 'We checked twice. This is a real person and not your other account.'
    : percent >= 80
      ? 'You two have cried to the same bridge. Guaranteed.'
      : percent >= 70
        ? 'You’d fight over the aux, then play the same song.'
        : percent >= 60
          ? 'A respectable amount. We looked for someone closer and this is who showed up.'
          : 'More like cousins. The kind you only see at weddings.';

const landOf = (code: string | null | undefined) => COUNTRIES.find((c) => c.code === code)?.name;

/** 'São Paulo, Brazil' */
export const cityAndCountry = (home: string) => [cityOf(home), landOf(findRegion(regionOf(home))?.country)].filter((x, i, all) => x && all.indexOf(x) === i).join(', ');

/** Roughly where a twin in hiding is. */
export function whereabouts({ city, country }: Extract<Twin, { state: 'hidden' }>['place']): string {
  const land = landOf(country);
  if (city) return `Your twin is in ${cityAndCountry(city)}.`;
  return land ? `Your twin is in ${scopeName(land)}.` : 'Your twin is out there somewhere.';
}
