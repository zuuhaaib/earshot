/** Add a friend: opened from the top of your friends on Nearby. */
import React from 'react';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackLink } from '@/ui/Field';
import { FindFriends } from '@/ui/FindFriends';
import { Heading, Paper } from '@/ui/print';

export default function AddFriend() {
  const insets = useSafeAreaInsets();
  return (
    <Paper>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: insets.top + 14,
          paddingBottom: insets.bottom + 36,
          paddingHorizontal: 16,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
        }}
      >
        <BackLink label="friends" />
        <Heading style={{ marginTop: 18 }}>add a friend</Heading>
        <FindFriends />
      </ScrollView>
    </Paper>
  );
}
