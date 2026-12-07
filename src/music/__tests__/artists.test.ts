import { artistsOf } from '../itunes';

test('one entry per artist, in iTunes’ order, with their first cover as a bigger picture', () => {
  const songs = [
    { artistName: 'Geese', artworkUrl100: 'https://x/a/100x100bb.jpg' },
    { artistName: 'geese', artworkUrl100: 'https://x/b/100x100bb.jpg' },
    { artistName: 'Geese & Friends', artworkUrl100: '' },
    { artistName: ' ', artworkUrl100: 'https://x/c/100x100bb.jpg' },
    { artistName: 'Wednesday', artworkUrl100: 'https://x/d/100x100bb.jpg' },
  ];
  expect(artistsOf(songs, 8)).toEqual([
    { name: 'Geese', artworkUrl: 'https://x/a/600x600bb.jpg' },
    { name: 'Geese & Friends', artworkUrl: null },
    { name: 'Wednesday', artworkUrl: 'https://x/d/600x600bb.jpg' },
  ]);
  expect(artistsOf(songs, 1)).toHaveLength(1);
});
