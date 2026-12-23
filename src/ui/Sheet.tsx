/**
 * A card that slides up from the bottom with a few things you can do: the house version of a system
 * action sheet. Used when you hold a message, and to check before something gets deleted.
 */
import React, { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Link } from '@/data/chatLinks';
import { EmojiBar, EmojiPicker } from './Emojis';
import { Card, InkLink, PosterButton, Tape, Txt } from './print';

export type SheetAction = { label: string; onPress: () => void; loud?: boolean };
export type SheetSpec = {
  title: string;
  note?: string;
  actions: SheetAction[];
  /** A row of emojis floating above the card, with the one you've already picked (if any). */
  emojis?: { picked?: string; onPick: (emoji: string) => void };
};

/** "Are you sure?" for a link to somewhere we don't know. */
export const leavingSheet = (link: Link, go: (link: Link) => void): SheetSpec => ({
  title: `Open ${link.host}?`,
  note: 'This goes outside earshot, to a site we don’t know. Don’t type a password there unless you trust it.',
  actions: [{ label: 'open it', onPress: () => go(link) }],
});

/** The full emoji picker: about half a phone, and shorter when the keyboard needs the room. */
const PICKER_HEIGHT = 480;

// past critically damped (2√stiffness ≈ 35): it eases into place without overshooting
const slideIn = () => SlideInDown.springify().damping(38).stiffness(300);

function Contents({ spec, onClose }: { spec: SheetSpec; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [more, setMore] = useState(false); // the full emoji picker, in place of the card
  const { emojis } = spec;
  const pick = (emoji: string) => {
    onClose();
    emojis?.onPick(emoji);
  };
  if (more && emojis) {
    return (
      <KeyboardAvoidingView
        key="more"
        behavior="padding"
        pointerEvents="box-none"
        style={{ position: 'absolute', left: 0, right: 0, top: insets.top + 24, bottom: 0, justifyContent: 'flex-end' }}
      >
        <Animated.View
          entering={slideIn()}
          pointerEvents="box-none"
          style={{ height: PICKER_HEIGHT + insets.bottom + 14, flexShrink: 1, paddingHorizontal: 14, paddingBottom: insets.bottom + 14 }}
        >
          <View style={{ flex: 1, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
            <EmojiPicker onPick={pick} onClose={onClose} />
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    );
  }
  return (
    <Animated.View
      entering={slideIn()}
      pointerEvents="box-none"
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingBottom: insets.bottom + 14 }}
    >
      <View pointerEvents="box-none" style={{ width: '100%', maxWidth: 520, alignSelf: 'center', gap: 24 }}>
        {emojis ? <EmojiBar picked={emojis.picked} onPick={pick} onMore={() => setMore(true)} /> : null}
        <View>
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
      </View>
    </Animated.View>
  );
}

export function Sheet({ spec, onClose }: { spec: SheetSpec | null; onClose: () => void }) {
  return (
    // the shade fades in; the card slides up on its own
    <Modal visible={!!spec} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.22)' }} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
      {/* a follow-up sheet (like "are you sure?") slides in fresh */}
      {spec ? <Contents key={spec.title} spec={spec} onClose={onClose} /> : null}
    </Modal>
  );
}
