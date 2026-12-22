/**
 * Setup hints are for whoever runs earshot: the App Store build (__DEV__ false) must never tell people to go into
 * Supabase, a dashboard or a .env file.
 */
import { CloudError, cloudWords, emailTypo } from '../accounts';
import { LastfmError } from '../../lastfm/client';
import { lastfmWords } from '../../lastfm/sync';
import { SpotifyError } from '../../spotify/client';
import { spotifyWords } from '../../spotify/sync';

jest.mock('expo-audio', () => ({ createAudioPlayer: jest.fn(), setAudioModeAsync: jest.fn() }));

const SETUP = /supabase|dashboard|\.env|expo|api key|client id|server function/i;
const g = globalThis as { __DEV__?: boolean };

function wordsWhen(dev: boolean) {
  const was = g.__DEV__;
  g.__DEV__ = dev;
  try {
    return [
      ...(['not-configured', 'apple-off', 'google-off', 'no-setup'] as const).map((c) => cloudWords(new CloudError(c))),
      ...(['not-configured', 'not-deployed', 'bad-key'] as const).map((c) => lastfmWords(new LastfmError(c))),
      ...(['not-configured', 'denied', 'not-allowed'] as const).map((c) => spotifyWords(new SpotifyError(c))),
    ];
  } finally {
    g.__DEV__ = was;
  }
}

test('the App Store build says something plain; development builds keep the setup hints', () => {
  expect(wordsWhen(false).filter((w) => SETUP.test(w))).toEqual([]);
  expect(wordsWhen(true).filter((w) => SETUP.test(w)).length).toBeGreaterThan(0);
});

test('mistyped email addresses are caught, real ones are left alone', () => {
  const slips = ['Sam@gmai.com', 'sam@gmial.com', 'sam@gmail.con', 'sam@gmaill.com', 'sam@gmail.co', ' sam@fmail.com '];
  expect(slips.map(emailTypo)).toEqual(slips.map(() => 'sam@gmail.com'));
  expect([emailTypo('a@hotmial.com'), emailTypo('a@iclud.com'), emailTypo('a@yaho.com')]).toEqual(['a@hotmail.com', 'a@icloud.com', 'a@yahoo.com']);
  const real = ['a@gmail.com', 'a@mail.com', 'a@ymail.com', 'a@email.com', 'a@yahoo.ca', 'a@yahoo.co.uk', 'a@hotmail.co.uk', 'a@hotmail.fr', 'a@outlook.de', 'a@gmx.com', 'a@me.com', 'a@proton.me', 'a@utoronto.ca', 'a@', 'nope'];
  expect(real.map(emailTypo)).toEqual(real.map(() => null));
});
