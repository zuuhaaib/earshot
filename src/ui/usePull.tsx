import { useState } from 'react';
import { RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { useSlip } from './Slip';

/** A quick reload still spins this long, so a pull always visibly did something. */
const LEAST_MS = 700;

/** Pull to refresh, for a page's `refreshControl`. Spins until `reload` is done; `reload` says whether it worked. */
export function usePull(reload: () => Promise<boolean>) {
  const insets = useSafeAreaInsets();
  const slip = useSlip();
  const [pulling, setPulling] = useState(false);
  const onRefresh = async () => {
    setPulling(true);
    const [worked] = await Promise.all([reload().catch(() => false), new Promise((r) => setTimeout(r, LEAST_MS))]);
    setPulling(false);
    if (!worked) slip('Couldn’t refresh just then. Give it another pull.');
  };
  // pages run up under the status bar, so without the offset it spins behind the camera
  return <RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={colors.ink} colors={[colors.ink]} progressViewOffset={insets.top} />;
}
