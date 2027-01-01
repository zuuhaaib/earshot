/** Things people do together, wherever they are: pick one. */
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { BackLink } from '@/ui/Field';
import { HangoutArt, useHangout } from '@/ui/HangoutCard';
import { Card, Heading, Paper, Txt } from '@/ui/print';

function Tile({ art, title, what, lean, loud, to }: { art: React.ComponentProps<typeof HangoutArt>['of']; title: string; what: string; lean: number; loud?: boolean; to: string }) {
  return (
    <Pressable onPress={() => router.push(to as Href)} accessibilityRole="button" accessibilityLabel={`${title}. ${what}`} style={{ width: '47%', flexGrow: 1 }}>
      <Card rotate={lean} fill={loud ? colors.highlighter : undefined} innerStyle={{ padding: 14, minHeight: 148, justifyContent: 'space-between' }}>
        <HangoutArt of={art} width={48} />
        <View style={{ marginTop: 12 }}>
          <Txt variant="title" numberOfLines={2} style={{ fontSize: 18, lineHeight: 23 }}>
            {title}
          </Txt>
          <Txt variant="meta" tone={loud ? undefined : 'soft'} numberOfLines={2} style={{ marginTop: 2 }}>
            {what}
          </Txt>
        </View>
      </Card>
    </Pressable>
  );
}

export default function Hangout() {
  const insets = useSafeAreaInsets();
  const on = useHangout();
  return (
    <Paper>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: insets.bottom + 36, paddingHorizontal: 20, width: '100%', maxWidth: 560, alignSelf: 'center' }}
      >
        <BackLink />
        <Heading style={{ marginTop: 18 }} kicker="with everyone, everywhere">
          the hangout
        </Heading>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 8 }}>
          <Tile art="tapes" title="tapes" what={on.tapes ? `share playlists, ${on.tapes}` : 'share your playlists'} lean={-1} to="/tapes" />
          <Tile art="jams" title="jams" what={on.jams ?? 'none on right now'} lean={1} to="/jams" />
          <Tile art="bracket" title="bracket" what={on.bracket?.line ?? 'nothing on right now'} lean={0.8} loud={on.bracket?.todo} to="/bracket" />
          <Tile art="hop" title="hop rooms" what="land somewhere random" lean={-0.8} to="/hop" />
        </View>
      </ScrollView>
    </Paper>
  );
}
