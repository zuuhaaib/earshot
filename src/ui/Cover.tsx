/** A playlist's cover. Plain cardboard when it hasn't got one, or it's gone. */
import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { colors, tilt } from '@/theme';

export function Cover({ url, size, style }: { url: string | null; size: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ width: size, height: size, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.kraft, transform: [{ rotate: `${tilt(url ?? 'bare', 2)}deg` }] }, style]}>
      {url ? <Image source={url} style={{ flex: 1 }} contentFit="cover" transition={200} accessible={false} /> : null}
    </View>
  );
}
