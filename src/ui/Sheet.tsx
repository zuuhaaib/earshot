/**
 * A card that slides up from the bottom with a few things you can do: the house version of a system
 * action sheet. Used when you hold a message, and to check before something gets deleted.
 */
import React from 'react';
import { Modal, Pressable, View } from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, InkLink, PosterButton, Tape, Txt } from './print';

export type SheetAction = { label: string; onPress: () => void; loud?: boolean };
export type SheetSpec = { title: string; note?: string; actions: SheetAction[] };

export function Sheet({ spec, onClose }: { spec: SheetSpec | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    // the shade fades in; the card slides up on its own
    <Modal visible={!!spec} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.22)' }} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
      {spec ? (
        <Animated.View
          key={spec.title} // a follow-up sheet (like "are you sure?") slides in fresh
          // past critically damped (2√stiffness ≈ 35): it eases into place without overshooting
          entering={SlideInDown.springify().damping(38).stiffness(300)}
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingBottom: insets.bottom + 14 }}
        >
          <View style={{ width: '100%', maxWidth: 520, alignSelf: 'center' }}>
            <Card rotate={-0.6} innerStyle={{ padding: 18, paddingTop: 22, gap: 12 }}>
              <Txt variant="title" accessibilityRole="header">
                {spec.title}
              </Txt>
              {spec.note ? (
                <Txt variant="small" tone="soft">
                  {spec.note}
                </Txt>
              ) : null}
              {spec.actions.map((a) => (
                <PosterButton
                  key={a.label}
                  label={a.label}
                  kind={a.loud ? 'primary' : 'plain'}
                  onPress={() => {
                    onClose();
                    a.onPress();
                  }}
                />
              ))}
              <InkLink label="never mind" onPress={onClose} style={{ alignSelf: 'center', marginTop: 2 }} />
            </Card>
            <Tape rotate={3} width={64} style={{ top: -9, left: '44%' }} />
          </View>
        </Animated.View>
      ) : null}
    </Modal>
  );
}
