/**
 * Where's home: your location in one tap, a search, or a country, then a state, province or region, then a city.
 * One list at a time: each answer folds into a line, and so does the whole thing once there's a home.
 * Used at sign-up and when moving home from the City tab.
 */
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { locateHome } from '@/data/locate';
import { citiesIn, COUNTRIES, homeKey, preparePlaces, REGIONS, regionOf, regionsIn, regionWord, searchPlaces, type Country, type PlaceHit } from '@/data/places';
import { colors } from '@/theme';
import { Field } from './Field';
import { InkLink, PosterButton, Stamp, Txt } from './print';

const WHY_NOT: Record<string, string> = {
  denied: 'Location is off for earshot. Pick from the list instead, or allow it in Settings.',
  off: 'Location services are off on this phone. Pick from the list instead.',
  elsewhere: 'Earshot isn’t in this country yet, so pick from the list.',
  unnamed: 'Your phone names this place in another language, so pick your city from the list.',
  unavailable: 'Couldn’t tell where you are just now. Pick from the list instead.',
};

function Chip({ label, sub, on, onPress }: { label: string; sub?: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityLabel={sub ? `${label}, ${sub}` : undefined}
      accessibilityState={{ selected: on }}
      style={{
        borderWidth: 2,
        borderColor: colors.ink,
        backgroundColor: on ? colors.highlighter : colors.card,
        borderRadius: 3,
        paddingHorizontal: 12,
        minHeight: 44,
        paddingVertical: 6,
        justifyContent: 'center',
      }}
    >
      <Txt variant="titleSm">{label}</Txt>
      {sub ? (
        <Txt variant="meta" tone="soft">
          {sub}
        </Txt>
      ) : null}
    </Pressable>
  );
}

/** An answer already given, folded into a line, and the way to give another. */
function Answer({ label, onChange }: { label: string; onChange?: () => void }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        borderWidth: 2,
        borderColor: colors.ink,
        backgroundColor: colors.card,
        borderRadius: 3,
        paddingHorizontal: 12,
        paddingVertical: 6,
        minHeight: 48,
      }}
    >
      <Txt variant="titleSm" style={{ flexShrink: 1 }}>
        {label}
      </Txt>
      {onChange ? <InkLink label="change" onPress={onChange} /> : null}
    </View>
  );
}

/** lockCountry: when moving home, another country only through your location; by hand you stay in the one you're in. */
export function HomePicker({ home, onChange, lockCountry }: { home: string | null; onChange: (home: string) => void; lockCountry?: boolean }) {
  const start = REGIONS.find((r) => r.name === (home && regionOf(home))) ?? null;
  const [country, setCountry] = useState<Country | null>(start?.country ?? null);
  const [region, setRegion] = useState<string | null>(start?.name ?? null);
  const [picking, setPicking] = useState(!home || !!lockCountry); // moving home: you've just said you want another
  const [listed, setListed] = useState(false);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  useEffect(() => void preparePlaces(), []); // ready before the first letter
  const hits = searchPlaces(typed, lockCountry && start ? start.country : null);
  const countryName = (c: Country) => COUNTRIES.find((x) => x.code === c)?.name ?? c;

  const choose = (h: string) => {
    setListed(false);
    setPicking(!!lockCountry); // moving home closes this itself once it's saved
    onChange(h);
  };

  // Singapore has no states: choosing it goes straight to its one city
  const pickCountry = (c: Country) => {
    setCountry(c);
    const only = regionsIn(c).length === 1 ? regionsIn(c)[0].name : null;
    setRegion(only);
  };

  const pickHit = (h: PlaceHit) => {
    setTyped('');
    setListed(true);
    if (h.kind === 'country') return pickCountry(h.country);
    setCountry(h.country);
    if (h.kind === 'region') return setRegion(h.name);
    setRegion(h.region);
    choose(homeKey(h.name, h.region));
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
    choose(r.home);
  };

  if (home && !picking) return <Answer label={`Home: ${home}`} onChange={() => setPicking(true)} />;

  return (
    <View style={{ gap: 14 }}>
      <PosterButton label={locating ? 'looking…' : 'use where I am'} kind="plain" onPress={useLocation} disabled={locating} style={{ alignSelf: 'flex-start' }} />
      {notice ? (
        <Txt variant="small" tone="accent">
          {notice}
        </Txt>
      ) : null}
      {home && !lockCountry ? <Stamp rotate={-2}>{`Home: ${home}`}</Stamp> : null}

      <Field
        value={typed}
        onChangeText={setTyped}
        placeholder={lockCountry && start ? 'Search a city' : 'Search a country, state or city'}
        accessibilityLabel="Search for your city"
        autoCorrect={false}
        autoCapitalize="words"
        returnKeyType="search"
      />
      {typed.trim().length >= 2 ? (
        hits.length ? (
          <View style={{ gap: 6 }}>
            {hits.map((h) => (
              <Chip
                key={`${h.kind}:${h.country}:${h.name}:${h.kind === 'city' ? h.region : ''}`}
                label={h.kind === 'city' ? `${h.name}, ${h.region}` : h.name}
                sub={h.kind === 'country' ? 'country' : h.kind === 'region' ? `${regionWord(h.country).toLowerCase()} in ${countryName(h.country)}` : countryName(h.country)}
                on={h.kind === 'city' && homeKey(h.name, h.region) === home}
                onPress={() => pickHit(h)}
              />
            ))}
          </View>
        ) : (
          <Txt variant="small" tone="soft">
            Nothing by that name. Pick the nearest city from the list, or use where you are.
          </Txt>
        )
      ) : null}

      <InkLink label={listed ? 'put the list away' : 'pick from a list'} onPress={() => setListed((l) => !l)} style={{ alignSelf: 'flex-start' }} />

      {!listed ? null : !country ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {COUNTRIES.map((c) => (
            <Chip key={c.code} label={c.name} on={false} onPress={() => pickCountry(c.code)} />
          ))}
        </View>
      ) : (
        <>
          <Answer
            label={countryName(country)}
            onChange={
              lockCountry && start
                ? undefined
                : () => {
                    setCountry(null);
                    setRegion(null);
                  }
            }
          />
          {lockCountry && start ? (
            <Txt variant="small" tone="soft">
              Moved to another country? Use where you are and it’ll find your new city.
            </Txt>
          ) : null}
          {region && regionsIn(country).length > 1 ? <Answer label={region} onChange={() => setRegion(null)} /> : null}
          <View>
            <Txt variant="label" tone="soft" style={{ marginBottom: 8 }}>
              {region ? 'City' : regionWord(country)}
            </Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {region
                ? citiesIn(region).map((c) => {
                    const key = homeKey(c, region);
                    return <Chip key={key} label={c} on={key === home} onPress={() => choose(key)} />;
                  })
                : regionsIn(country).map((r) => <Chip key={r.name} label={r.name} on={false} onPress={() => setRegion(r.name)} />)}
            </View>
            {region ? (
              <Txt variant="small" tone="soft" style={{ marginTop: 8 }}>
                Not listed? Pick the nearest one, or use where you are.
              </Txt>
            ) : null}
          </View>
        </>
      )}
    </View>
  );
}
