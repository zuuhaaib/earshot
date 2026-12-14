import { useState } from 'react';
import * as Haptics from 'expo-haptics';
import { useApi } from '@/data';
import type { Track } from '@/music';
import { useSlip } from './Slip';

/** A song's save button: whether to show it as saved, and what a tap does. Changes at once, and back if the save fails. */
export function useSave(track: Track, saved: boolean) {
  const api = useApi();
  const slip = useSlip();
  const [tapped, setTapped] = useState<boolean | null>(null); // what you just asked for, until the server's answer shows
  const [busy, setBusy] = useState(false);
  const [was, setWas] = useState({ id: track.id, saved });
  if (was.saved !== saved || was.id !== track.id) {
    setWas({ id: track.id, saved });
    setTapped(null);
  }
  const shown = tapped ?? saved;
  const toggle = () => {
    if (busy) return; // one at a time, so quick changes of mind land in order
    setBusy(true);
    setTapped(!shown);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    api
      .setSaved(track, !shown)
      .then(
        (now) => slip(now ? 'In your crate.' : 'Back on the shelf.'),
        () => {
          setTapped(null);
          slip('Couldn’t save that. Try again.');
        },
      )
      .finally(() => setBusy(false));
  };
  return [shown, toggle] as const;
}
