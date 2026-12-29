/** Your taste twin: this week's, or the one for life. */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLive, type TwinKind, type TwinPerson } from '@/data';
import { cityAndCountry, verdict, whereabouts } from '@/data/twins';
import { colors, tilt } from '@/theme';
import { BackLink } from '@/ui/Field';
import { Card, Heading, Paper, PinBadge, PosterButton, Stamp, Txt } from '@/ui/print';
import { InHiding } from '@/ui/TwinCards';
import { usePull } from '@/ui/usePull';

const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

function Somebody({ twin, kind }: { twin: TwinPerson; kind: TwinKind }) {
  const { person, link, percent, shared, monthly } = twin;
  return (
    <Card rotate={tilt(person.id, 0.8)} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <PinBadge label={person.badge} color={person.badgeColor} size={54} rotate={tilt(person.id, 8)} />
        <View style={{ flex: 1 }}>
          <Txt variant="title">{person.name}</Txt>
          <Txt variant="meta" tone="soft">
            {cityAndCountry(person.homeCity)}
          </Txt>
        </View>
      </View>
      <View style={{ alignSelf: 'flex-start', marginTop: 14 }}>
        <Stamp rotate={-2} color={colors.teal} filled>{`${percent}% twins`}</Stamp>
      </View>
      <Txt variant="body" style={{ marginTop: 12 }}>
        {verdict(percent)}
      </Txt>
      {shared.length ? (
        <Txt variant="body" tone="soft" style={{ marginTop: 8 }}>
          {kind === 'life' ? `You’ve both loved ${list(shared)} for years.` : monthly ? `You’ve both had ${list(shared)} on all month.` : `You both play ${list(shared)}.`}
        </Txt>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
        <PosterButton label="see their room" small onPress={() => router.push({ pathname: '/room/[id]', params: { id: person.id } })} />
        {link.kind === 'chat' ? (
          <PosterButton label="open chat" kind="plain" small onPress={() => router.push({ pathname: '/chat/[id]', params: { id: link.id } })} />
        ) : link.kind === 'none' ? (
          <PosterButton label="send a song" kind="plain" small onPress={() => router.push({ pathname: '/send/[id]', params: { id: person.id } })} />
        ) : null}
      </View>
    </Card>
  );
}

function Note({ title, says, children }: { title: string; says?: string; children?: React.ReactNode }) {
  return (
    <Card rotate={-0.5} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
      <Txt variant="title">{title}</Txt>
      {says ? (
        <Txt variant="body" style={{ marginTop: 6 }}>
          {says}
        </Txt>
      ) : null}
      {children}
    </Card>
  );
}

export default function TwinScreen() {
  const kind: TwinKind = useLocalSearchParams<{ kind: string }>().kind === 'life' ? 'life' : 'week';
  const insets = useSafeAreaInsets();
  const { data, error, reload } = useLive((a) => a.getTwin(kind), ['session', 'inbox'], [kind]);
  const refreshControl = usePull(reload);
  const life = kind === 'life';

  return (
    <Paper>
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
        contentContainerStyle={{
          paddingHorizontal: 20,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
          paddingTop: insets.top + 14,
          paddingBottom: insets.bottom + 36,
        }}
      >
        <BackLink />
        <Txt variant="poster" accessibilityRole="header" style={{ marginTop: 14 }}>
          {life ? 'twinem4life' : 'twin of the week'}
        </Txt>
        {!data ? (
          <Txt variant="body" tone="soft" style={{ marginTop: 18 }}>
            {error ? 'That didn’t load. Pull down to try again.' : 'one moment…'}
          </Txt>
        ) : data.state === 'found' ? (
          <Somebody twin={data.twin} kind={kind} />
        ) : data.state === 'hidden' ? (
          <>
            <Card rotate={0.6} fill={colors.highlighter} style={{ marginTop: 18 }} innerStyle={{ padding: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <PinBadge label="?" color={colors.card} size={54} rotate={-6} />
                <Txt variant="title" style={{ flex: 1 }}>
                  {whereabouts(data.place)}
                </Txt>
              </View>
              <View style={{ alignSelf: 'flex-start', marginTop: 14 }}>
                <Stamp rotate={-2} color={colors.ink} filled>{`${data.percent}% twins`}</Stamp>
              </View>
              <Txt variant="body" style={{ marginTop: 12 }}>
                Unfortunately they’ve entered witness protection. We’ve said too much already.
              </Txt>
            </Card>
            {data.around ? (
              <>
                <Heading style={{ marginTop: 32 }}>but this one’s around</Heading>
                <Somebody twin={data.around} kind={kind} />
              </>
            ) : null}
          </>
        ) : data.state === 'thin' ? (
          <Note
            title="Your twin’s out there"
            says={
              data.linked
                ? 'Last.fm hasn’t told us enough about you yet. If you just linked it, give it a few minutes.'
                : life
                  ? 'This one goes by everything you’ve ever played. Link Last.fm and we’ll find them.'
                  : 'We just don’t know what you listen to. Link Last.fm, or put songs by 3 artists in your room.'
            }
          >
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
              {data.linked ? null : <PosterButton label="link Last.fm" small onPress={() => router.push('/link-lastfm')} />}
              {life ? null : <PosterButton label="decorate" kind="plain" small onPress={() => router.push('/room/edit')} />}
            </View>
          </Note>
        ) : data.state === 'off' ? (
          <Note title="Your twins">
            <InHiding />
          </Note>
        ) : data.state === 'gone' ? (
          <Note title="Your twin left the building" says="It happens. There’s a new one on Monday." />
        ) : (
          <Note title={life ? 'No twin yet' : 'No twin this week'} says="Nobody’s close enough. That’s either great taste or a cry for help. We’ll keep looking." />
        )}
        {data?.state === 'found' || data?.state === 'hidden' ? (
          <Txt variant="small" tone="soft" style={{ marginTop: 20 }}>
            {life ? 'Yours for life, unless someone closer turns up. We check once a month.' : 'Yours until Monday. No re-rolls.'}
          </Txt>
        ) : null}
      </ScrollView>
    </Paper>
  );
}
