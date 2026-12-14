/**
 * Emoji reactions: the row that floats above a held message, and the full picker behind its +, where the six in the row
 * can be swapped for ones you prefer. The first of the six is also what a double tap sends.
 */
import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { colors } from '@/theme';
import { Field } from './Field';
import { findEmojis, keepReactions, myReactions, placeEmoji } from './myEmojis';
import { Card, InkLink, Txt } from './print';

function Key({ emoji, on, label, onPress, style }: { emoji: string; on?: boolean; label: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!on }}
      style={({ pressed }) => [
        { height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 23, backgroundColor: on ? colors.highlighter : 'transparent', transform: [{ scale: pressed ? 1.2 : 1 }] },
        style,
      ]}
    >
      {/* the phone's own emoji font: ours has none */}
      <Text allowFontScaling={false} style={{ fontSize: 28, lineHeight: 36 }}>
        {emoji}
      </Text>
    </Pressable>
  );
}

/** Your six and a +, in a floating pill: nothing like the card of buttons below it. */
export function EmojiBar({ picked, onPick, onMore }: { picked?: string; onPick: (emoji: string) => void; onMore: () => void }) {
  const [row] = useState(myReactions);
  // one that isn't in your six still shows as picked, so it can be taken back
  const shown = picked && !row.includes(picked) ? [picked, ...row.slice(0, -1)] : row;
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderRadius: 30, paddingHorizontal: 6, paddingVertical: 5, boxShadow: '0px 4px 14px rgba(31, 42, 107, 0.28)' }}
    >
      {shown.map((e) => (
        <Key key={e} emoji={e} on={e === picked} label={e === picked ? `Take back ${e}` : `React ${e}`} onPress={() => onPick(e)} style={{ flex: 1 }} />
      ))}
      <Pressable
        onPress={onMore}
        accessibilityRole="button"
        accessibilityLabel="More emojis"
        hitSlop={4}
        style={({ pressed }) => ({ width: 38, height: 38, marginLeft: 4, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.highlighter : colors.paper })}
      >
        <Txt variant="title" allowFontScaling={false} style={{ fontSize: 24, lineHeight: 28 }}>
          +
        </Txt>
      </Pressable>
    </View>
  );
}

const COLUMNS = 7;
/** About how long the card takes to slide up (slideIn in Sheet.tsx). Drawing the list during it makes it stutter. */
const SLIDE_MS = 320;

export function EmojiPicker({ onPick, onClose }: { onPick: (emoji: string) => void; onClose: () => void }) {
  const [row, setRow] = useState(myReactions);
  const [place, setPlace] = useState<number | null>(null); // which of the six is being swapped, or null when just picking
  const [search, setSearch] = useState('');
  const found = findEmojis(search);
  const editing = place !== null;
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), SLIDE_MS);
    return () => clearTimeout(t);
  }, []);

  const choose = (emoji: string) => {
    if (place === null) return onPick(emoji);
    const next = placeEmoji(row, place, emoji);
    setRow(next);
    Haptics.selectionAsync().catch(() => {});
    keepReactions(next);
  };

  return (
    <Card style={{ flex: 1 }} innerStyle={{ flex: 1, padding: 16, paddingBottom: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Txt variant="title" accessibilityRole="header">
          {editing ? 'Change your six' : 'React with anything'}
        </Txt>
        <InkLink label={editing ? 'done' : 'change'} onPress={() => setPlace(editing ? null : 0)} />
      </View>
      <View style={{ flexDirection: 'row', marginTop: 10, gap: 4 }}>
        {row.map((e, i) => (
          <Key
            key={e}
            emoji={e}
            on={i === place}
            label={editing ? `Swap ${e}, number ${i + 1}` : `React ${e}`}
            onPress={() => (editing ? setPlace(i) : onPick(e))}
            style={[{ flex: 1 }, editing && { borderWidth: 2, borderStyle: i === place ? 'solid' : 'dashed', borderColor: i === place ? colors.ink : colors.inkFaint, borderRadius: 8 }]}
          />
        ))}
      </View>
      <Txt variant="small" tone="soft" style={{ marginTop: 8 }}>
        {editing ? 'Tap one of the six, then its replacement below. The first one is your double tap.' : 'Your six. Double tap a message to send the first one.'}
      </Txt>
      <Field
        value={search}
        onChangeText={setSearch}
        placeholder="Search, or type any emoji"
        accessibilityLabel="Search emojis"
        autoCorrect={false}
        autoCapitalize="none"
        containerStyle={{ marginTop: 10, marginBottom: 8 }}
      />
      <FlatList
        style={{ flex: 1 }}
        data={settled ? found : []}
        numColumns={COLUMNS}
        keyExtractor={(e) => e}
        renderItem={({ item }) => <Key emoji={item} label={item} onPress={() => choose(item)} style={{ width: `${100 / COLUMNS}%` }} />}
        getItemLayout={(_, i) => ({ length: 46, offset: 46 * i, index: i })}
        initialNumToRender={7}
        maxToRenderPerBatch={4}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={
          settled ? (
            <Txt variant="small" tone="soft" center style={{ marginTop: 20 }}>
              Nothing by that name. You can type the emoji itself.
            </Txt>
          ) : undefined
        }
      />
      <InkLink label="never mind" onPress={onClose} style={{ alignSelf: 'center', marginTop: 8 }} />
    </Card>
  );
}
