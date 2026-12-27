import { albumPreview, albumToTrack, isAsTyped, itunes, titleHas, titleWords } from '../itunes';

it('an album becomes a wall record: its own id, the album as the title, a big cover, no preview', () => {
  expect(
    albumToTrack({
      collectionId: 1591284600,
      collectionName: 'Dragon New Warm Mountain I Believe In You',
      artistName: 'Big Thief',
      releaseDate: '2022-02-11T08:00:00Z',
      primaryGenreName: 'Alternative',
      artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/x/100x100bb.jpg',
    }),
  ).toEqual({
    id: 'itunes-album:1591284600',
    sourceId: '1591284600',
    title: 'Dragon New Warm Mountain I Believe In You',
    artist: 'Big Thief',
    album: 'Dragon New Warm Mountain I Believe In You',
    year: 2022,
    genre: 'Alternative',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music/x/600x600bb.jpg',
    previewUrl: null,
  });
});

it('album search puts the albums of matching songs first, then the album results, once each', async () => {
  const art = 'https://is1-ssl.mzstatic.com/image/thumb/Music/x/100x100bb.jpg';
  const song = (collectionId: number, collectionName: string, artistName: string, extra = {}) => ({ trackId: collectionId * 10, trackName: 's', artistName, collectionId, collectionName, artworkUrl100: art, ...extra });
  const replies: Record<string, unknown[]> = {
    song: [song(1, 'Heavy Metal', 'Cameron Winter'), song(1, 'Heavy Metal', 'Cameron Winter'), song(2, 'Comp', 'Someone', { collectionArtistName: 'Various Artists' })],
    album: [{ collectionId: 3, collectionName: 'Superunknown', artistName: 'Soundgarden', artworkUrl100: art }, { collectionId: 9, collectionName: 'heavy metal', artistName: 'cameron winter', artworkUrl100: art }],
  };
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const entity = /entity=(\w+)/.exec(String(url))![1];
    return { ok: true, json: async () => ({ results: replies[entity] }) } as Response;
  });
  const found = await itunes.searchAlbums('cameron winter heavy metal');
  expect(found.map((t) => [t.id, t.title, t.artist])).toEqual([
    ['itunes-album:1', 'Heavy Metal', 'Cameron Winter'],
    ['itunes-album:2', 'Comp', 'Various Artists'],
    ['itunes-album:3', 'Superunknown', 'Soundgarden'],
  ]);
  expect(found[0].previewUrl).toBeNull();
  fetchMock.mockRestore();
});

it('album search finds an album iTunes search misses, from the artist’s own list, when its whole title is in the search', async () => {
  const art = 'https://is1-ssl.mzstatic.com/image/thumb/Music/x/100x100bb.jpg';
  const album = (collectionId: number, collectionName: string) => ({ wrapperType: 'collection', collectionId, collectionName, artistName: 'Death Grips', artworkUrl100: art });
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const u = String(url);
    const results = u.includes('/lookup')
      ? [{ wrapperType: 'artist', artistId: 7 }, album(1, 'The Money Store'), album(2, 'No Love Deep Web'), album(3, 'Full Moon (Death Classic) - Single'), album(4, 'The')]
      : u.includes('entity=musicArtist')
        ? [{ artistId: 7, artistName: 'Death Grips' }]
        : u.includes('entity=album')
          ? [album(3, 'Full Moon (Death Classic) - Single')]
          : [];
    return { ok: true, json: async () => ({ results }) } as Response;
  });
  const found = await itunes.searchAlbums('death grips money store');
  expect(found.map((t) => t.title)).toEqual(['The Money Store', 'Full Moon (Death Classic) - Single']);
  fetchMock.mockRestore();
});

it('album search for just an artist’s name lists all their albums, singles and EPs last', async () => {
  const art = 'https://is1-ssl.mzstatic.com/image/thumb/Music/x/100x100bb.jpg';
  const album = (collectionId: number, collectionName: string) => ({ wrapperType: 'collection', collectionId, collectionName, artistName: 'Death Grips', artworkUrl100: art });
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const u = String(url);
    const results = u.includes('/lookup')
      ? [{ wrapperType: 'artist', artistId: 70 }, album(1, 'Guillotine - Single'), album(2, 'The Money Store'), album(3, 'Interview 2016 - EP'), album(4, 'No Love Deep Web')]
      : u.includes('entity=musicArtist')
        ? [{ artistId: 70, artistName: 'Death Grips' }]
        : [];
    return { ok: true, json: async () => ({ results }) } as Response;
  });
  expect((await itunes.searchAlbums('Death Grips')).map((t) => t.title)).toEqual(['The Money Store', 'No Love Deep Web', 'Guillotine - Single', 'Interview 2016 - EP']);
  fetchMock.mockRestore();
});

it('song search finds a song Apple’s search buries, through the artist named in the search, once and first', async () => {
  const art = 'https://is1-ssl.mzstatic.com/image/thumb/Music/x/100x100bb.jpg';
  const song = (trackId: number, trackName: string, artistName: string, collectionName: string) => ({ wrapperType: 'track', trackId, trackName, artistName, collectionName, artworkUrl100: art });
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const u = String(url);
    const results = u.includes('/lookup?id=560289')
      ? [{ wrapperType: 'artist' }, song(1, 'Barely Legal', 'The Strokes', 'Is This It'), song(2, 'Barely Legal', 'The Strokes', 'Is This It'), song(3, 'Last Nite', 'The Strokes', 'Is This It')]
      : u.includes('/lookup')
        ? [song(9, 'Something Else', 'Barely Legal', 'EP')]
        : u.includes('entity=musicArtist')
          ? [{ artistId: 560289, artistName: 'The Strokes' }, { artistId: 7, artistName: 'Barely Legal' }]
          : [song(8, 'Barely Legal (8-Bit Computer Game Version)', '8-Bit Arcade', 'The Ultimate the Strokes')];
    return { ok: true, json: async () => ({ results }) } as Response;
  });
  const found = await itunes.search('barely legal strokes');
  expect(found.map((t) => `${t.title} · ${t.artist}`)).toEqual(['Barely Legal · The Strokes', 'Barely Legal (8-Bit Computer Game Version) · 8-Bit Arcade']);
  // one word, or only an artist's name: no extra lookups
  fetchMock.mockClear();
  await itunes.search('strokes');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fetchMock.mockRestore();
});

it('the title is what’s left once the artist’s whole name is taken out', () => {
  expect(titleWords(['barely', 'legal', 'strokes'], 'The Strokes')).toEqual(['barely', 'legal']);
  expect(titleWords(['barely', 'legal', 'strokes'], 'Barely Legal')).toEqual(['strokes']);
  expect(titleWords(['last', 'nite'], 'The Strokes')).toBeNull();
  expect(titleWords(['strokes'], 'The Strokes')).toBeNull();
});

it('a search Apple answers with nothing, artist and all, still finds the song: the words at the end are tried as the artist', async () => {
  const art = 'https://is1-ssl.mzstatic.com/image/thumb/Music/x/100x100bb.jpg';
  const song = (trackId: number, trackName: string) => ({ wrapperType: 'track', trackId, trackName, artistName: 'Ninajirachi', collectionName: 'I Love My Computer', artworkUrl100: art });
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const u = String(url);
    const remix = song(3, 'F**k My Computer (2AT Remix) [Mixed]');
    const results = u.includes('/lookup')
      ? [{ wrapperType: 'artist' }, remix, u.includes('sort=recent') ? song(1, 'F**k My Computer') : song(2, 'iPod Touch')]
      : u.includes('entity=musicArtist') && u.endsWith('term=ninajirachi')
        ? [{ artistId: 5, artistName: 'Ninajirachi' }]
        : [];
    return { ok: true, json: async () => ({ results }) } as Response;
  });
  for (const q of ['fuck my computer ninajirachi', 'fuck m computer by ninajirachi', 'ninajirachi fuck my comp']) {
    expect((await itunes.search(q)).map((t) => t.title)).toEqual(['F**k My Computer', 'F**k My Computer (2AT Remix) [Mixed]']);
  }
  fetchMock.mockRestore();
});

it('matches a title on the starts of its words, with stars for hidden letters', () => {
  expect(titleHas('F**k My Computer', ['fuck', 'm', 'comp'])).toBe(true);
  expect(titleHas('Fuck My Computer', ['f*ck'])).toBe(true);
  expect(titleHas('Fork My Computer', ['fuck'])).toBe(false);
  expect(titleHas('iPod Touch', ['fuck', 'my'])).toBe(false);
});

it('an album plays its top song from a search, else its first song with a clip, and asks once', async () => {
  const art = 'https://is1-ssl.mzstatic.com/image/thumb/Music/x/100x100bb.jpg';
  const song = (trackId: number, collectionId: number, previewUrl?: string) => ({ trackId, trackName: `song ${trackId}`, artistName: 'Big Thief', collectionId, artworkUrl100: art, previewUrl });
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const results = String(url).includes('/search')
      ? String(url).includes('Dragon') ? [song(1, 99, 'https://x/other.m4a'), song(2, 7), song(3, 7, 'https://x/top.m4a')] : [] // another album's song, one with no clip, then the one
      : [song(10, 8), song(11, 8, 'https://x/first.m4a')];
    return { ok: true, json: async () => ({ results }) } as Response;
  });
  const top = await albumPreview({ sourceId: '7', title: 'Dragon', artist: 'Big Thief' });
  expect([top?.id, top?.previewUrl]).toEqual(['itunes:3', 'https://x/top.m4a']);
  await albumPreview({ sourceId: '7', title: 'Dragon', artist: 'Big Thief' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect((await albumPreview({ sourceId: '8', title: 'Masterpiece', artist: 'Big Thief' }))?.previewUrl).toBe('https://x/first.m4a');
  fetchMock.mockRestore();
});

it('knows when a result is surely the song typed, and says no to other versions and near misses', () => {
  const is = (q: string, artist: string, title: string) => isAsTyped(q.split(' '), artist, title);
  expect(is('queen bohemian rhapsody', 'Queen', 'Bohemian Rhapsody')).toBe(true);
  expect(is('queen bohemian rhapsody', 'Queen', 'Bohemian Rhapsody (Remastered 2011)')).toBe(true);
  expect(is('strokes barely legal', 'The Strokes', 'Barely Legal')).toBe(true);
  expect(is('sza kill bill', 'SZA', 'Kill Bill (feat. Doja Cat)')).toBe(true);
  expect(is('ninajirachi fuck my computer', 'Ninajirachi', 'F**k My Computer')).toBe(true);
  for (const [artist, title] of [
    ['Queen', 'Bohemian Rhapsody (Live)'],
    ['Queen', 'Bohemian Rhapsody [Remix]'],
    ['Queen', 'Bohemian Rhapsody (Remastered Live)'],
    ['Queen', 'Bohemian Rhapsody (Something Unknown)'],
    ['Queen', 'Bohemian Rhapsody Reprise'],
    ['Queen', 'Bohemian'],
    ['Queen & Someone', 'Bohemian Rhapsody'],
    ['Karaoke Kings', 'Bohemian Rhapsody'],
  ])
    expect([title, is('queen bohemian rhapsody', artist, title)]).toEqual([title, false]);
  expect(is('queen bohemian rhap', 'Queen', 'Bohemian Rhapsody')).toBe(false); // still typing
});

describe('looking further', () => {
  const art = 'https://is1-ssl.mzstatic.com/image/thumb/Music/x/100x100bb.jpg';
  const song = (trackId: number, trackName: string, extra = {}) => ({ wrapperType: 'track', trackId, trackName, artistName: 'Test Band', collectionName: 'LP', artworkUrl100: art, ...extra });
  let ordinary: unknown[];
  let artistId = 9000;
  let asked: string[];
  let fetchMock: jest.SpyInstance;
  beforeEach(() => {
    asked = [];
    artistId++;
    fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url);
      const kind = u.includes('/lookup') ? 'list' : u.includes('musicArtist') ? 'artist' : 'songs';
      asked.push(kind);
      const results = kind === 'list' ? [song(1, 'Hidden One'), song(2, 'Hidden Two')] : kind === 'artist' ? [{ artistId, artistName: 'Test Band' }] : ordinary;
      return { ok: true, json: async () => ({ results }) } as Response;
    });
  });
  afterEach(() => fetchMock.mockRestore());

  it('stops at Apple’s own answer when the song is in it, and puts that song first', async () => {
    ordinary = [song(5, 'Hidden One (Live)'), song(6, 'Other'), song(7, 'Hidden One')];
    const onFirst = jest.fn();
    expect((await itunes.search('test band hidden one', { onFirst })).map((t) => t.sourceId)).toEqual(['7', '5', '6']);
    expect(asked).not.toContain('list');
    expect(onFirst).not.toHaveBeenCalled();
  });

  it('a clean edition isn’t the song: it looks for the real one', async () => {
    ordinary = [song(5, 'Hidden One', { trackExplicitness: 'cleaned', collectionName: 'LP (Clean)' }), song(6, 'Other'), song(7, 'More')];
    expect((await itunes.search('test band hidden one'))[0].sourceId).toBe('1');
  });

  it('otherwise hands over the ordinary results first, and fetches an artist’s songs once', async () => {
    ordinary = [song(5, 'A'), song(6, 'B'), song(7, 'C')];
    const onFirst = jest.fn();
    expect((await itunes.search('test band hidden one', { onFirst })).map((t) => t.sourceId)).toEqual(['1', '5', '6', '7']);
    expect(onFirst.mock.calls[0][0].map((t: { sourceId: string }) => t.sourceId)).toEqual(['5', '6', '7']);
    expect((await itunes.search('test band hidden two'))[0].sourceId).toBe('2');
    expect(asked.filter((k) => k === 'list')).toHaveLength(1);
  });
});
