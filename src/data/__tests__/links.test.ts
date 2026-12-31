import { redirectSystemPath } from '@/app/+native-intent';
import { handleFromLink, inviteFromLink, inviteLink, roomLink } from '../links';

describe('room links', () => {
  it('reads the handle from every shape of link', () => {
    expect(handleFromLink('https://earshot.lol/@anna.lee')).toBe('anna.lee');
    expect(handleFromLink('https://earshot.lol/@Anna_Lee/')).toBe('anna_lee');
    expect(handleFromLink('earshot://@ben')).toBe('ben');
    expect(handleFromLink('/@ben?utm_source=ig')).toBe('ben');
    expect(handleFromLink(handleFromLink(roomLink('maren')) ?? '')).toBeNull(); // a bare handle isn't a link
    expect(handleFromLink(roomLink('maren'))).toBe('maren');
  });

  it('leaves everything else alone', () => {
    expect(handleFromLink('earshot://auth?code=x')).toBeNull();
    expect(handleFromLink('/chat/12')).toBeNull();
    expect(handleFromLink('/@a')).toBeNull(); // too short to be a handle
    expect(handleFromLink('/@anna/room')).toBeNull();
  });
});

describe('coming back from a sign-in window', () => {
  it('opens no page, and the front page if the app had been closed', () => {
    for (const path of ['earshot://auth?code=x', 'earshot:///auth?code=x', 'earshot://auth#error=y', 'earshot://spotify?code=x&state=z']) {
      expect(redirectSystemPath({ path, initial: false })).toBeNull();
      expect(redirectSystemPath({ path, initial: true })).toBe('/');
    }
  });

  it('leaves real links alone', () => {
    expect(redirectSystemPath({ path: 'https://earshot.lol/@auth', initial: false })).toBe('/u/auth');
    expect(redirectSystemPath({ path: 'earshot://chat/12', initial: false })).toBe('earshot://chat/12');
  });
});

describe('invite links', () => {
  it('reads the code from every shape of link, and leaves room links alone', () => {
    expect(inviteFromLink(inviteLink('K7Q2M9AB'))).toBe('K7Q2M9AB');
    expect(inviteFromLink('earshot://invite/k7q2-m9ab')).toBe('K7Q2M9AB');
    expect(inviteFromLink('/invite/K7Q2M9AB?ref=ig')).toBe('K7Q2M9AB');
    expect(inviteFromLink('https://earshot.lol/@anna')).toBeNull();
    expect(handleFromLink(inviteLink('K7Q2M9AB'))).toBeNull();
  });
});
