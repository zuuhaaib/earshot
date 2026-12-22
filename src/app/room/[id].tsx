import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { RoomPage } from '@/ui/RoomPage';

export default function RoomScreen() {
  const { id, show } = useLocalSearchParams<{ id: string; show?: string }>();
  return <RoomPage id={id} show={show} />;
}
