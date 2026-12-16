/**
 * Where's home: your location in one tap, or a country, then a state, province or region, then a city.
 * Used at sign-up and when moving home from the City tab.
 */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { locateHome } from '@/data/locate';
import { citiesIn, COUNTRIES, homeKey, REGIONS, regionOf, regionsIn, regionWord, type Country } from '@/data/places';
import { colors } from '@/theme';
import { PosterButton, Stamp, Txt } from './print';

const WHY_NOT: Record<string, string> = {
  denied: 'Location is off for earshot. Pick from the list instead, or allow it in Settings.',
  off: 'Location services are off on this phone. Pick from the list instead.',
  elsewhere: 'Earshot isn’t in this country yet, so pick from the list.',
  unnamed: 'Your phone names this place in another language, so pick your city from the list.',
  unavailable: 'Couldn’t tell where you are just now. Pick from the list instead.',
};

function Chip({ label, on, onPress, role = 'radio' }: { label: string; on: boolean; onPress: () => void; role?: 'radio' | 'tab' }) {
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      accessibilityRole={role}
      accessibilityState={{ selected: on }}
      style={{
        borderWidth: 2,
        borderColor: colors.ink,
        backgroundColor: on ? colors.highlighter : colors.card,
        borderRadius: 3,
        paddingHorizontal: 12,
        minHeight: 44,
        justifyContent: 'center',
      }}
    >
      <Txt variant="titleSm">{label}</Txt>
    </Pressable>
  );
}

/** lockCountry: when moving home, another country only through your location; by hand you stay in the one you're in. */
export function HomePicker({ home, onChange, lockCountry }: { home: string | null; onChange: (home: string) => void; lockCountry?: boolean }) {
  const start = REGIONS.find((r) => r.name === (home && regionOf(home))) ?? null;
  const [country, setCountry] = useState<Country | null>(start?.country ?? null);
  const [region, setRegion] = useState<string | null>(start?.name ?? null);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Singapore has no states: choosing it goes straight to its one city
  const pickCountry = (c: Country) => {
    setCountry(c);
    const only = regionsIn(c).length === 1 ? regionsIn(c)[0].name : null;
    setRegion(only);
  };

  const useLocation = async () => {
    setLocating(true);
    setNotice(null);
    const r = await locateHome();
    setLocating(false);
    if (!r.ok) return setNotice(WHY_NOT[r.reason]);
    const found = REGIONS.find((x) => x.name === regionOf(r.home));
    setCountry(found?.country ?? null);
    setRegion(found?.name ?? null);
    onChange(r.home);
  };

  return (
    <View style={{ gap: 14 }}>
      <PosterButton label={locating ? 'looking…' : 'use where I am'} kind="plain" onPress={useLocation} disabled={locating} style={{ alignSelf: 'flex-start' }} />
      {notice ? (
        <Txt variant="small" tone="accent">
          {notice}
        </Txt>
      ) : null}
      {home ? <Stamp rotate={-2}>{`Home: ${home}`}</Stamp> : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {COUNTRIES.filter((c) => !(lockCountry && start) || c.code === start.country).map((c) => (
          <Chip key={c.code} label={c.name} on={c.code === country} role="tab" onPress={() => pickCountry(c.code)} />
        ))}
      </View>
      {lockCountry && start ? (
        <Txt variant="small" tone="soft">
          Moved to another country? Use where you are and it’ll find your new city.
        </Txt>
      ) : null}

      {country && regionsIn(country).length > 1 ? (
        <View>
          <Txt variant="label" tone="soft" style={{ marginBottom: 8 }}>
            {regionWord(country)}
          </Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {regionsIn(country).map((r) => (
              <Chip key={r.name} label={r.name} on={r.name === region} role="tab" onPress={() => setRegion(r.name)} />
            ))}
          </View>
        </View>
      ) : null}

      {region ? (
        <View>
          <Txt variant="label" tone="soft" style={{ marginBottom: 8 }}>
            City
          </Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {citiesIn(region).map((c) => {
              const key = homeKey(c, region);
              return <Chip key={key} label={c} on={key === home} onPress={() => onChange(key)} />;
            })}
          </View>
          <Txt variant="small" tone="soft" style={{ marginTop: 8 }}>
            Not listed? Pick the nearest one, or use where you are.
          </Txt>
        </View>
      ) : null}
    </View>
  );
}
