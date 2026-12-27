/**
 * Finding a song: a search box over the music source, with a short list to
 * fall back on when you can't think of anything. Used for "what have you got
 * on?" and for choosing a song to send someone.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { music, sameTrack, stopPreview, type Track } from '@/music';
import { Field, TrackRow } from './Field';
import { Paper, Txt } from './print';
import { DashedRule } from './SongCard';

/** A few seeded tracks to grab when you can't think of anything. */
export const COUNTER = ['alvvays-archie', 'bbng-time-moves-slow', 'talking-heads-this-must-be', 'sade-no-ordinary-love', 'pup-kids', 'crj-run-away-with-me'];

type Search =
  | { state: 'idle' }
  | { state: 'searching' }
  /** `looking`: there may be closer matches to come. `more`: ones that came once you'd touched the list, kept below so nothing moves under your finger. */
  | { state: 'done'; results: Track[]; looking?: boolean; more?: Track[] }
  | { state: 'failed' };

/** Search-as-you-type against the music source, a beat after you stop, dropping stale answers. Albums for walls. */
export function useSongSearch(albums = false) {
  const [query, setText] = useState('');
  const [search, setSearch] = useState<Search>({ state: 'idle' });
  const attempt = useRef(0);
  const touched = useRef(false);
  const touch = useCallback(() => void (touched.current = true), []);

  const setQuery = useCallback((text: string) => {
    setText(text);
    setSearch(text.trim().length < 2 ? { state: 'idle' } : { state: 'searching' });
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const mine = ++attempt.current;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      let shown: Track[] | null = null;
      const onFirst = (results: Track[]) => {
        if (mine !== attempt.current) return;
        shown = results;
        touched.current = false;
        setSearch({ state: 'done', results, looking: true });
      };
      (albums ? music.searchAlbums : music.search)(q, { limit: 25, signal: abort.signal, onFirst }).then(
        (results) => {
          if (mine !== attempt.current) return;
          if (!shown || !touched.current) return setSearch({ state: 'done', results });
          const there = new Set(shown.flatMap((t) => [t.id, sameTrack(t)]));
          setSearch({ state: 'done', results: shown, more: results.filter((t) => !there.has(t.id) && !there.has(sameTrack(t))) });
        },
        () => mine === attempt.current && !abort.signal.aborted && setSearch({ state: 'failed' }),
      );
    }, 350);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [query, albums]);

  return { query, setQuery, search, albums, touch };
}

export function SongPicker({
  picker,
  header,
  idleTracks,
  idleLabel,
  onPick,
}: {
  picker: ReturnType<typeof useSongSearch>;
  /** Everything above the search box. */
  header: React.ReactNode;
  /** What to list before anything's been typed. */
  idleTracks: Track[];
  idleLabel: string;
  onPick: (track: Track) => void;
}) {
  const insets = useSafeAreaInsets();
  const { query, setQuery, search } = picker;
  const rows = search.state === 'done' ? [...search.results, ...(search.more ?? [])] : search.state === 'idle' ? idleTracks : [];

  return (
    <Paper>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <FlatList
          data={rows}
          onTouchStart={picker.touch}
          keyExtractor={(t) => t.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 20,
            width: '100%',
            maxWidth: 560,
            alignSelf: 'center',
            paddingTop: insets.top + 14,
            paddingBottom: insets.bottom + 28,
          }}
          ItemSeparatorComponent={DashedRule}
          renderItem={({ item, index }) => (
            <>
              {search.state === 'done' && search.more && index === search.results.length ? (
                <Txt variant="label" tone="soft" style={{ marginTop: 18 }}>
                  Closer matches
                </Txt>
              ) : null}
              <TrackRow
                track={item}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  stopPreview();
                  onPick(item);
                }}
              />
            </>
          )}
          ListHeaderComponent={
            <View style={{ marginBottom: 10 }}>
              {header}
              <Field
                value={query}
                onChangeText={setQuery}
                placeholder={picker.albums ? 'Album, artist, or both' : 'Song, artist, or both'}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
                clearButtonMode="while-editing"
                accessibilityLabel={picker.albums ? 'Search for an album' : 'Search for a song'}
              />
              <Txt variant="label" tone="soft" style={{ marginTop: 18 }}>
                {search.state === 'idle' ? idleLabel : search.state !== 'done' || !search.results.length ? '' : search.looking ? 'Still looking for a closer match…' : search.more?.length ? 'Closer matches are at the bottom' : 'Tap a title to choose'}
              </Txt>
            </View>
          }
          ListEmptyComponent={
            <View style={{ paddingVertical: 20 }}>
              {search.state === 'searching' ? (
                <Txt variant="hand" tone="soft" center>
                  flipping through the racks…
                </Txt>
              ) : search.state === 'failed' ? (
                <>
                  <Txt variant="titleSm">The record shop isn’t picking up.</Txt>
                  <Txt variant="body" tone="soft" style={{ marginTop: 4 }}>
                    Search needs the internet and couldn’t reach it. Check your connection, then type again.
                  </Txt>
                </>
              ) : search.state === 'done' ? (
                <>
                  <Txt variant="titleSm">Nothing by that name.</Txt>
                  <Txt variant="body" tone="soft" style={{ marginTop: 4 }}>
                    Either it doesn’t exist or it’s spelled the way a drummer would spell it. Try fewer words.
                  </Txt>
                </>
              ) : null}
            </View>
          }
        />
      </KeyboardAvoidingView>
    </Paper>
  );
}

export { ago } from '@/data/ago';
