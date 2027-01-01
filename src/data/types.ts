/**
 * The shapes the screens are built on. Nothing here knows where data lives;
 * the local database and, later, a real backend both hand these back.
 */
import type { TextureName } from '@/ui/print';

import type { Track } from '@/music/types';

export type Person = {
  id: string;
  name: string;
  handle: string;
  /** Two letters on their pin badge, and the badge colour. */
  badge: string;
  badgeColor: string;
  /** One handwritten line shown on their song cards. */
  tagline: string;
  bio: string;
  /** Where their city feed lives. Chosen, not detected, and it never moves. */
  homeCity: string;
  /** True for the residents that ship with the app. */
  seeded: boolean;
};

export type NewAccount = Pick<Person, 'name' | 'handle' | 'badge' | 'badgeColor' | 'homeCity'> & {
  /** At least 8 characters. Stored only as a salted hash. */
  password: string;
};

/**
 * A neighbourhood-sized patch of the map. This is the finest location earshot
 * ever keeps: a name, never coordinates.
 */
export type Area = { id: string; name: string; city: string | null };

export type NearbyStatus = 'playing' | 'played' | 'shared';

/** One person in the Nearby feed. Deliberately has no place or distance on it. */
export type Sighting = {
  /** Stable per person, so a card stays put when their song changes. */
  id: string;
  person: Person;
  track: Track;
  status: NearbyStatus;
  /** Minutes since they played or shared it. 0 while playing. */
  minutesAgo: number;
  /** Only on 'shared': why they put it out there. */
  note: string | null;
  /** Whether you've saved this track. */
  saved: boolean;
  /** Where things stand between you and this person. */
  link: Link;
  /**
   * Set when nobody in your own area is on air and this is someone elsewhere in your state or province instead:
   * that region as the phone names it, "US|CT", or "CA|GTA".
   */
  around?: string | null;
};

/**
 * Where things stand between you and someone else. A song you sent that was
 * quietly declined still reads as 'sent': nobody is ever told about a no.
 */
export type Link =
  | { kind: 'none' }
  | { kind: 'sent'; id: string }
  | { kind: 'incoming'; id: string }
  | { kind: 'chat'; id: string };

/** Where friendship stands. 'asked': they asked you. A no still reads as 'sent' to whoever asked. */
export type Friendship = 'none' | 'sent' | 'asked' | 'friends';

/** One of your friends, with what they have on or last had on while sharing. Never where they are. */
export type Friend = {
  person: Person;
  link: Link;
  /** Null when they've played nothing lately while sharing, or hide it. */
  song: Pick<Sighting, 'track' | 'status' | 'minutesAgo' | 'note' | 'saved'> | null;
};

/** A friend who plays an artist, and the song of theirs they've played most. */
export type ArtistFriend = { person: Person; track: Track };

/** From your friends' listening: an artist picked for you this week, and the ones most of them have on. */
export type HandMeDowns = {
  /** `track` is the friend's most played by them; `because` is an artist you both play. */
  pick: { track: Track; person: Person; because: string } | null;
  /** Artists, top first. `people` is up to three of the `friends` who play them. */
  chart: { track: Track; friends: number; people: Person[] }[];
  /** The same, without artists you already play, saved or were picked. Missing from servers before 18 Dec 2026. */
  fresh?: { track: Track; friends: number; people: Person[] }[];
};

export type ReplyTo = 'post' | 'guestbook';

/** A song sent to someone as a hello. */
export type SongRequest = {
  id: string;
  from: Person;
  to: Person;
  track: Track;
  note: string | null;
  /** What the recipient had on when it was sent, if anything. */
  about: Track | null;
  /** Set when it answers your post or guestbook note; `track` is then the song you had there. Missing from older servers. */
  reply?: ReplyTo | null;
  sentAt: number;
};

export type ChatMessage = {
  id: string;
  fromId: string;
  body: string | null;
  /** A song dropped into the conversation. */
  track: Track | null;
  sentAt: number;
  /** The message this one answers. It may not be in the chat any more (unsent, or from before you deleted the chat). */
  replyTo?: string | null;
  /** That message, when it's further back than what's loaded. */
  quoted?: ChatMessage | null;
  /** On your own messages: the id this phone gave it when it was sent, which is how the copy on its way finds it. */
  clientId?: string | null;
  /** At most one each. Missing from a server that predates them. */
  reactions?: { fromId: string; emoji: string }[];
};

/** Exactly one emoji and nothing else. The same rule as app.one_emoji in supabase/schema.sql. */
export const ONE_EMOJI =
  /^(?:[\u{1F1E6}-\u{1F1FF}]{2}|[0-9#*]\uFE0F?\u20E3|[©®‼⁉™ℹ↔-↪⌚-⏿Ⓜ▪-◾☀-➿⤴⤵⬅-⭕〰〽㊗㊙\u{1F000}-\u{1F1E5}\u{1F200}-\u{1FAFF}]\uFE0F?[\u{1F3FB}-\u{1F3FF}]?[\u{E0020}-\u{E007F}]*(?:\u200D[©®‼⁉™ℹ↔-↪⌚-⏿Ⓜ▪-◾☀-➿⤴⤵⬅-⭕〰〽㊗㊙\u{1F000}-\u{1F1E5}\u{1F200}-\u{1FAFF}]\uFE0F?[\u{1F3FB}-\u{1F3FF}]?)*)$/u;

/** A conversation. It only exists because someone accepted a song, and that song stays on top. */
export type Chat = {
  id: string;
  other: Person;
  opener: SongRequest;
  messages: ChatMessage[];
  /** There are older messages than these to load. */
  earlier?: boolean;
  /** You've muted this chat's notifications. Only the backend sends notifications, so phone-only chats never are. */
  muted?: boolean;
};

export type ChatSummary = {
  id: string;
  other: Person;
  opener: Track;
  last: { text: string; mine: boolean; at: number } | null;
  unread: number;
  /** Only the server keeps mutes; missing from a server that predates this. */
  muted?: boolean;
};

export type Inbox = {
  /** Songs people sent you that you haven't answered. */
  waiting: SongRequest[];
  chats: ChatSummary[];
  /** Songs you sent that haven't been accepted (or were declined; you can't tell which). */
  sent: SongRequest[];
};

/** What happened when you sent a song. */
export type SendOutcome = { kind: 'request'; id: string } | { kind: 'chat'; id: string };

export type NowPlaying = { track: Track; note: string | null; since: number };

/** Everything about "you, on this phone, right now". */
export type Session = {
  me: Person | null;
  /** On air: people nearby can see what you're playing. */
  sharing: boolean;
  /** The coarse area this phone was last placed in, if any. */
  area: Area | null;
  areaSource: 'gps' | 'picked' | null;
  nowPlaying: NowPlaying | null;
  /** True for an account made before passwords existed, until it sets one. */
  needsPassword: boolean;
  /** True for someone who signed in with Google and hasn't picked a handle and badge yet. */
  needsProfile: boolean;
  /** Opted in to "songs that found each other" notifications. */
  songMatches: boolean;
  /** Which other notifications are on. Off only stops the buzz; things still show in the app. */
  notify: Record<NotifyKind, boolean>;
  /** earshot.lol/@handle opens your room. Off until you turn it on; backend only. */
  findable: boolean;
  /** Your room can come up when people hop rooms. Undefined: the server doesn't do room hopping yet. */
  hoppable?: boolean;
  /** You can find your taste twins, and be shown as someone's. Undefined: the server doesn't do twins yet. */
  twinnable?: boolean;
  /** In, for invite-only: free to go on air, send songs, chat and post. False until an invite code works. */
  member: boolean;
};

/** One of your invite codes. */
export type Invite = { code: string; used: boolean };
export type RedeemResult = 'ok' | 'bad-code' | 'too-many';

/** One song on your area's weekly chart. */
export type ChartEntry = {
  track: Track;
  /** How many different people played it here on air this week. */
  people: number;
  /** Yours alone: days before anyone else here you played it, or null if you weren't first. */
  earlyDays: number | null;
};

/** How much your taste and someone else's overlap. */
export type TasteMatch = {
  /** 0–100, or null when there's too little to compare. */
  score: number | null;
  /** lastfm: both have a year of Last.fm listening. earshot: from what they show in earshot. */
  basis: 'lastfm' | 'earshot';
  /** none: too little to say; thin: based on a few artists; solid: plenty. */
  confidence: 'none' | 'thin' | 'solid';
  /** Up to three artists you share, theirs first. */
  shared: string[];
  /** Up to two long-time favourites you share (Last.fm all-time) that aren't in `shared`. */
  roots: string[];
  /** A song you both show, if any. */
  sameSong: string | null;
};

/** 'week': a new one every Monday, from what you play lately. 'life': from your all-time artists, until somebody closer turns up. */
export type TwinKind = 'week' | 'life';
export type TwinPerson = {
  person: Person;
  link: Link;
  /** 1–99, like a taste match. */
  percent: number;
  /** Up to three artists you share, theirs first. */
  shared: string[];
  /** Both of you compared on the past month of Last.fm. */
  monthly: boolean;
};
export type Twin =
  | { state: 'found'; twin: TwinPerson }
  /** They'd rather not be found: roughly where they are (country is a code), and the closest person who can be shown. */
  | { state: 'hidden'; percent: number; place: { city: string | null; country: string | null }; around: TwinPerson | null }
  /** off: you turned twins off. thin: too little music to go on. none: nobody close enough. gone: they left, or a block's in the way. */
  | { state: 'thin'; linked: boolean }
  | { state: 'off' | 'none' | 'gone' };

/** One area on the city map: counts and a song, never who. */
export type MapArea = {
  areaId: string;
  /** People on air there now; 0 means quiet (fewer than two). */
  onAir: number;
  /** Its number one song this week, once two or more people have played it. */
  top: { track: Track; people: number } | null;
};

export type NotifyKind = 'songs' | 'messages' | 'guestbook' | 'brackets' | 'likes' | 'friends' | 'jams';
export const NOTIFY_ALL_ON: Record<NotifyKind, boolean> = { songs: true, messages: true, guestbook: true, brackets: true, likes: true, friends: true, jams: true };

// ---- rooms ----------------------------------------------------------------

export type DisplayFont = 'poster' | 'serifBlack' | 'typeBold' | 'hand';

export type RoomTheme = {
  paper: string;
  card: string;
  ink: string;
  accent: string;
  highlight: string;
  texture: TextureName;
  displayFont: DisplayFont;
  /** How the album wall hangs: a tidy grid, or pinned up any old way. */
  wall: 'grid' | 'scatter';
  /**
   * How the room is laid out. loose: sections sit straight on the paper.
   * pages: each section is its own taped-down page. poster: a big centred
   * name up top and centred headings, like a gig poster.
   */
  layout: 'loose' | 'pages' | 'poster';
};

export type StickerKind = 'star' | 'burst' | 'heart' | 'eye' | 'smile' | 'bolt' | 'flower';

/**
 * A sticker stuck on a section. x and y are fractions of the section's box. `h`: how tall the box was when it was
 * stuck on, for sections that grow by themselves, so new entries don't carry it down the page. `on`: the guestbook note
 * it's stuck to (its signer) and where that note was then, so it goes where the note goes.
 * `w`: how wide the box was, on a shelf: records are the same size on every phone, so stickers on them can't go by the screen.
 */
export type Sticker = { kind: StickerKind; color: string; x: number; y: number; size: number; rotate: number; label?: string; h?: number; w?: number; on?: { id: string; x: number; y: number } };

export type RoomSection =
  | { kind: 'intro'; title: string; songs: { trackId: string; why: string }[]; stickers?: Sticker[] }
  | { kind: 'pinned'; title: string; trackId: string | null; note: string; stickers?: Sticker[] }
  | { kind: 'wall'; title: string; trackIds: string[]; stickers?: Sticker[] }
  | { kind: 'shelf'; title: string; trackIds: string[]; stickers?: Sticker[] }
  | { kind: 'liner'; title: string; notes: { trackId?: string; text: string }[]; stickers?: Sticker[] }
  | { kind: 'guestbook'; title: string; entries: GuestbookEntry[]; stickers?: Sticker[] }
  | {
      kind: 'recent';
      title: string;
      /** shown: listed. hidden: the section stays but says it's private. (Off entirely = no section.) */
      visibility: 'shown' | 'hidden';
      /** How many songs to list. Left out: all six. */
      count?: 3;
      trackIds: string[];
      stickers?: Sticker[];
    };

/** `talk`: how much the owner and the signer have said under it. Only from the server, and never saved. */
export type GuestbookEntry = { fromId: string; trackId: string; why: string; at?: number; talk?: number };

export type SectionKind = RoomSection['kind'];

export type Room = {
  personId: string;
  theme: RoomTheme;
  sections: RoomSection[];
};

/** A room plus everything needed to draw it: the tracks and people it mentions. */
export type RoomView = {
  person: Person;
  room: Room;
  tracks: Record<string, Track>;
  people: Record<string, Person>;
  /** True when it's your own room (you can decorate it). */
  mine: boolean;
};

/** The parts of your profile you can change after signing up. */
export type ProfileEdit = Pick<Person, 'name' | 'tagline' | 'bio' | 'badge' | 'badgeColor'>;

/** A song someone posted to their home city, with why. */
export type CityPost = {
  id: string;
  person: Person;
  track: Track;
  note: string;
  /** The city it was posted to (the author's home at the time). */
  city: string;
  postedAt: number;
  saved: boolean;
  link: Link;
  /** True when you posted it (you can take it down). */
  mine: boolean;
  likes: number;
  /** Whether you like it. */
  liked: boolean;
  /** Comments and replies under it. Missing from a server that predates them. */
  comments?: number;
};

/** One of your own posts, with everyone who likes it, latest first. */
export type PostLikes = Pick<CityPost, 'note' | 'city' | 'postedAt' | 'track'> & { people: Person[] };

/** An artist a city has been posting and playing lately. */
export type ArtistHeat = { artist: string; posts: number; plays: number; artworkUrl: string };

/** An artist to open the room of, with how many threads they have on the board. */
export type ArtistPick = { name: string; threads: number; artworkUrl: string | null };

/** A city's feed, or the whole region's when the scope is 'GTA'. */
/** An artist by how many different people in a place posted or played them this week. */
export type ArtistCrowd = { artist: string; people: number; artworkUrl: string };

/** `crowd` is missing from a server that hasn't been updated yet. */
export type CityFeed = { scope: string; posts: CityPost[]; trending: ArtistHeat[]; crowd?: ArtistCrowd[] };

/** One conversation in an artist's local room, as it appears in the list. */
export type ThreadSummary = {
  id: string;
  artist: string;
  /** The city it was started in (its starter's home). */
  city: string;
  title: string;
  starter: Person;
  startedAt: number;
  replies: number;
  /** When anything last happened in it. */
  lastAt: number;
  last: { person: Person; text: string } | null;
};

/**
 * An artist's room for one place: "Big Thief · Toronto", or "Big Thief · GTA",
 * which rolls up every city in the region so small artists still have company.
 */
export type ArtistSpace = {
  artist: string;
  scope: string;
  /** Their songs we know about, for previews. */
  tracks: Track[];
  /** People in this place who've had them on or posted them lately. */
  listeners: Person[];
  threads: ThreadSummary[];
  /** For a single city: how many more threads the rest of the region has. */
  elsewhere: number;
};

export type ThreadReply = { id: string; person: Person; body: string; track: Track | null; at: number };

export type Thread = {
  id: string;
  artist: string;
  city: string;
  title: string;
  body: string;
  starter: Person;
  startedAt: number;
  replies: ThreadReply[];
};

/** An account that lives on the backend, as the phone needs to know it. */
export type AdoptedAccount = Pick<Person, 'id' | 'name' | 'handle' | 'badge' | 'badgeColor' | 'tagline' | 'bio' | 'homeCity'>;

// ---- safety ------------------------------------------------------------------

export type ReportReason = 'harassment' | 'hate' | 'sexual' | 'spam' | 'impersonation' | 'underage' | 'other';

/**
 * What a report is about, beyond the person: a chat with them or one message in
 * it, one of their city posts, a thread they started or one reply, or their room.
 */
export type ReportContext = { kind: 'chat' | 'message' | 'post' | 'thread' | 'reply' | 'room' | 'comment' | 'jam' | 'tape'; id: string } | null;

// ---- community brackets -----------------------------------------------------

export type BracketKind = 'song' | 'album' | 'artist';
/** One of the bracket's songs, albums or artists (an artist is shown by one of their songs). Seed 1 is the most backed. */
export type BracketEntry = { id: string; seed: number; track: Track };
export type Matchup = {
  id: string;
  round: number;
  slot: number;
  /** Where it falls in the order of play, from 1. Matchups play one at a time. */
  play: number;
  opensAt: number;
  closesAt: number;
  a: BracketEntry;
  b: BracketEntry;
  /** The entry you voted for, if you have. */
  picked: string | null;
  winner: string | null;
  closed: boolean;
  /** Share of votes for `a`, 0–100: only once you've voted or it's over, and only if anyone voted. */
  aPct: number | null;
  /** How many comments and replies are under it. */
  talk: number;
};
export type Bracket = {
  id: string;
  title: string;
  kind: BracketKind;
  startsAt: number;
  roundMs: number;
  rounds: number;
  /** How many matchups it has in all. */
  total: number;
  /** The matchup open for voting, by `play`; total + 1 once it's over. */
  playing: number;
  champion: BracketEntry | null;
  matchups: Matchup[];
};
export type Nomination = { id: string; track: Track; mine: boolean; backed: boolean };
/** The bracket taking nominations. The top `size` when it starts get in. */
export type NextBracket = {
  id: string;
  title: string;
  kind: BracketKind;
  size: number;
  startsAt: number;
  /** Only releases from the first year to the last, both included. Missing from older servers. */
  years?: [number, number] | null;
  /** How many more you can nominate, or null if there's no limit for you. */
  nomsLeft: number | null;
  /** Most backed first. */
  noms: Nomination[];
  /** Comments about the nominations. */
  talk: number;
};
/** A finished bracket, for the list of past ones. */
export type PastBracket = { id: string; title: string; kind: BracketKind; startsAt: number; champion: BracketEntry | null };
export type Brackets = { current: Bracket | null; next: NextBracket | null; past: PastBracket[] };
export type NominateResult = 'ok' | 'backed' | 'too-many' | 'closed';
export type VoteResult = 'ok' | 'already' | 'not-yet' | 'closed';
/** Under a matchup: a comment, with replies under it (one level deep). */
/** `track`: a song they replied with, under a tape. `body` can then be empty. */
export type TalkReply = { id: string; person: Person; body: string; track?: Track | null; at: number };
export type TalkComment = TalkReply & { replies: TalkReply[] };
/** A playlist somebody shared, or (`asking`, with no link or cover) somebody after one. */
export type Tape = {
  id: string;
  person: Person;
  asking: boolean;
  title: string;
  note: string;
  link: string | null;
  cover: string | null;
  postedAt: number;
  mine: boolean;
  likes: number;
  liked: boolean;
  replies: number;
};
export type TapeTalk = { tape: Tape; comments: TalkComment[] };
/** For the way in on City: how many tapes this week, and what the newest is called. */
export type TapeNews = { week: number; newest: string | null };
/** A jam on now, as listed. `playing` only while the host is on air. */
export type JamSummary = { id: string; name: string; host: Person; startedAt: number; here: number; playing: Track | null };
/** `replyTo`: the message it answers, cut short. Missing from servers before 20 December 2026. */
export type JamMessage = { id: string; person: Person; body: string; at: number; mine: boolean; replyTo?: { id: string; person: Person; body: string; mine: boolean } | null };
/** A jam, opened: its Spotify Jam link, who's had it open in the last ten minutes, and its chat, oldest first. */
export type Jam = Omit<JamSummary, 'here'> & { link: string; mine: boolean; here: Person[]; messages: JamMessage[] };
/** One guestbook note and the talk under it. Only the room's owner and the signer can talk (`canTalk`). */
export type GuestbookTalk = {
  entry: { owner: Person; person: Person; track: Track; why: string; at: number };
  canTalk: boolean;
  comments: TalkComment[];
};
/** A city post with the comments under it. */
export type PostTalk = { post: Pick<CityPost, 'id' | 'person' | 'track' | 'note' | 'city' | 'postedAt' | 'mine'>; comments: TalkComment[] };
