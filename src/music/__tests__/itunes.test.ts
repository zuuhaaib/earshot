import { albumToTrack } from '../itunes';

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
