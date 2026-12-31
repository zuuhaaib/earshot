/**
 * The screen that covers everything while the phone has no internet, and the
 * reload when it comes back. Only with the backend: phone-only earshot works offline.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Modal, View } from 'react-native';
import { useNetworkState } from 'expo-network';
import { cloudConfigured } from '@/backend/config';
import { reloadEverything } from '@/data';
import { colors } from '@/theme';
import { Card, Paper, Txt } from './print';

/** How long the connection has to be gone before the screen shows, so a blink doesn't flash it. */
const GRACE_MS = 2000;

export function Offline() {
  const net = useNetworkState();
  // undefined means "not known yet": only a definite no counts as offline
  const down = cloudConfigured() && (net.isConnected === false || net.isInternetReachable === false);
  const [late, setLate] = useState(false); // down for longer than the grace period
  const shown = down && late;
  const wasShown = useRef(false);

  // Android's battery saver cuts an app off while another is in front (Google's log-in page), so time spent away doesn't count.
  const [away, setAway] = useState(false);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setAway(s === 'background'));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!down || away) return;
    const timer = setTimeout(() => setLate(true), GRACE_MS);
    return () => clearTimeout(timer);
  }, [down, away]);

  useEffect(() => {
    if (down) return () => setLate(false);
  }, [down]);

  useEffect(() => {
    if (wasShown.current && !shown) reloadEverything(); // back online: every screen fetches again
    wasShown.current = shown;
  }, [shown]);

  return (
    <Modal visible={shown} animationType="fade" presentationStyle="overFullScreen" onRequestClose={() => {}}>
      <Paper>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 }}>
          <Txt variant="wordmark">earshot</Txt>
          <Card rotate={-1} style={{ marginTop: 22 }} innerStyle={{ padding: 20 }}>
            <Txt variant="title" accessibilityRole="header">
              No signal.
            </Txt>
            <Txt variant="body" style={{ marginTop: 8 }}>
              earshot needs the internet to hear what’s playing around you. Check your Wi-Fi or data.
            </Txt>
            <Txt variant="hand" color={colors.inkSoft} style={{ marginTop: 12 }}>
              waiting for the needle to find the groove…
            </Txt>
            <Txt variant="small" tone="soft" style={{ marginTop: 8 }}>
              This closes by itself when you’re back, and picks up where you left off.
            </Txt>
          </Card>
        </View>
      </Paper>
    </Modal>
  );
}
