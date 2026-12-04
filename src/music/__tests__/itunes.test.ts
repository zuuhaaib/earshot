import { albumToTrack, itunes } from '../itunes';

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
      ? [{ wrapperType: 'artist', artistId: 7 }, album(1, 'Guillotine - Single'), album(2, 'The Money Store'), album(3, 'Interview 2016 - EP'), album(4, 'No Love Deep Web')]
      : u.includes('entity=musicArtist')
        ? [{ artistId: 7, artistName: 'Death Grips' }]
        : [];
    return { ok: true, json: async () => ({ results }) } as Response;
  });
  expect((await itunes.searchAlbums('Death Grips')).map((t) => t.title)).toEqual(['The Money Store', 'No Love Deep Web', 'Guillotine - Single', 'Interview 2016 - EP']);
  fetchMock.mockRestore();
});
