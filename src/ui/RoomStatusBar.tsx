import React from 'react';
import { Platform } from 'react-native';
import { useIsFocused } from 'expo-router';
import { NavigationBar } from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import { isDark } from '@/ui/roomInks';

/** The phone's clock and battery, and Android's buttons at the bottom, readable on a room's own paper. */
export function RoomStatusBar({ paper }: { paper: string }) {
  const focused = useIsFocused();
  // The room stays mounted under whatever opens on top. On iPhone it still shows behind a sheet; on Android it doesn't.
  if (Platform.OS === 'android' && !focused) return null;
  const style = isDark(paper) ? 'light' : 'dark';
  return (
    <>
      <StatusBar style={style} />
      <NavigationBar style={style} />
    </>
  );
}
