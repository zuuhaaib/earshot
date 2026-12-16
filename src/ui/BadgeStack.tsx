/** The first three people's badges, overlapping. */
import React from 'react';
import { View } from 'react-native';
import type { Person } from '@/data/types';
import { tilt } from '@/theme';
import { PinBadge } from './print';

export function BadgeStack({ people }: { people: Person[] }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {people.slice(0, 3).map((p, i) => (
        <View key={p.id} style={{ marginLeft: i ? -12 : 0 }}>
          <PinBadge label={p.badge} color={p.badgeColor} size={34} rotate={tilt(p.id, 9)} />
        </View>
      ))}
    </View>
  );
}
