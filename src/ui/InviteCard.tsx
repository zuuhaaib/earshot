/** Your three invite codes, on the You tab, each with a link to send a friend. */
import React from 'react';
import { Share, View } from 'react-native';
import { useApi, useLive } from '@/data';
import { inviteLink } from '@/data/links';
import { colors } from '@/theme';
import { DashedRule } from './SongCard';
import { Card, InkLink, Txt } from './print';

export function InviteCard() {
  const api = useApi();
  const { data: codes } = useLive((a) => a.getMyInvites(), ['session']);
  if (api.kind !== 'server' || !codes?.length) return null;
  const left = codes.filter((c) => !c.used).length;

  return (
    <Card rotate={-0.4} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
      <Txt variant="title" style={{ fontSize: 19, lineHeight: 24 }}>
        Invite friends
      </Txt>
      <Txt variant="body" tone="soft" style={{ marginTop: 6 }}>
        {left ? `${left} of ${codes.length} left. Friends nearby make your Nearby better.` : 'All used. Thanks for bringing people in.'}
      </Txt>
      <View style={{ marginTop: 10 }}>
        {codes.map((c, i) => (
          <View key={c.code}>
            {i > 0 ? <DashedRule /> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 }}>
              <Txt variant="meta" selectable color={c.used ? colors.inkFaint : colors.ink} style={{ fontSize: 15, letterSpacing: 1, textDecorationLine: c.used ? 'line-through' : 'none' }}>
                {c.code}
              </Txt>
              {c.used ? (
                <Txt variant="meta" color={colors.inkFaint}>
                  used
                </Txt>
              ) : (
                <InkLink
                  label="send"
                  // message only: iPhone sends a url as well, which would put the link in twice
                  onPress={() => Share.share({ message: `Come find me on earshot: ${inviteLink(c.code)}` }).catch(() => {})}
                />
              )}
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}
