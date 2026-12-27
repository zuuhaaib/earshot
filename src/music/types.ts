/**
 * The one small door all music data comes through. Screens only know about
 * `Track` and `MusicSource`; swap the implementation in src/music/index.ts to
 * plug in a real streaming service later.
 */
export type Track = {
  /** Stable id inside earshot. Seeded tracks use a slug, searched ones `itunes:<id>`. */
  id: string;
  /** Id in whatever service the track came from. */
  sourceId: string;
  title: string;
  artist: string;
  album: string;
  year: number | null;
  genre: string;
  artworkUrl: string;
  /** A short clip that can be played without an account. May be missing. */
  previewUrl: string | null;
};

/** `onFirst` hears the ordinary results when there's more looking to do, so they can be shown meanwhile. The promise is the whole answer. */
export type SearchOptions = { limit?: number; signal?: AbortSignal; onFirst?: (tracks: Track[]) => void };

export interface MusicSource {
  readonly name: string;
  search(query: string, opts?: SearchOptions): Promise<Track[]>;
  /** Albums, as records for a wall: the title is the album's, and there's no preview. */
  searchAlbums(query: string, opts?: SearchOptions): Promise<Track[]>;
  lookup(sourceId: string): Promise<Track | null>;
  /** Artists by name, each with a cover of theirs as a picture when there is one. */
  searchArtists(query: string, opts?: { limit?: number; signal?: AbortSignal }): Promise<ArtistHit[]>;
}

export type ArtistHit = { name: string; artworkUrl: string | null };
