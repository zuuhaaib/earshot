/**
 * The contract between the screens and wherever the data lives.
 *
 * Today the only implementation is `LocalApi` (SQLite on the phone, with a
 * simulated neighbourhood). A real backend implements this same interface and
 * the screens don't change: they only ever import from '@/data'.
 */
import type { Track } from '@/music/types';
import type {
  AdoptedAccount,
  Bracket,
  Brackets,
  TalkComment,
  Tape,
  TapeNews,
  TapeTalk,
  PostTalk,
  GuestbookTalk,
  Jam,
  JamSummary,
  NominateResult,
  VoteResult,
  ArtistPick,
  ArtistSpace,
  Chat,
  ChartEntry,
  CityFeed,
  PostLikes,
  Inbox,
  Link,
  Invite,
  Friend,
  Friendship,
  ArtistFriend,
  HandMeDowns,
  MapArea,
  NewAccount,
  RedeemResult,
  TasteMatch,
  Twin,
  TwinKind,
  NotifyKind,
  Person,
  ProfileEdit,
  Room,
  RoomView,
  ReplyTo,
  SendOutcome,
  Session,
  Sighting,
  Thread,
  ReportContext,
  ReportReason,
} from './types';

/**
 * What changed, so screens showing it can reload. `inbox` is a song request or a friend, which also changes the buttons on
 * people's cards everywhere; `chat` is only something inside a conversation; `unread` is only having read one.
 */
export type Topic = 'session' | 'nearby' | 'crate' | 'inbox' | 'chat' | 'unread' | 'room' | 'city' | 'artist' | 'jam';

/** Thrown by sign-up, log-in and password changes. `code` says what went wrong. */
export class AuthError extends Error {
  constructor(
    public code:
      | 'no-such-account'
      | 'wrong-password'
      | 'locked'
      | 'handle-taken'
      | 'bad-handle'
      | 'weak-password'
      | 'resident'
      | 'password-needed',
  ) {
    super(code);
  }
}

/** Thrown by `sendSong` when there's a reason not to. `code` says which. */
export class SendError extends Error {
  constructor(public code: 'self' | 'already-sent' | 'they-sent-first' | 'unknown-person') {
    super(code);
  }
}

/** True when the server refused because of a daily limit (posts, threads, replies, songs, or bot-like messaging). */
export const hitLimit = (e: unknown) => e instanceof Error && e.message === 'too-many';

export interface EarshotApi {
  /** Where this data lives: on this phone only, or on the backend. A few screens word things differently. */
  readonly kind: 'phone' | 'server';

  // ---- who's holding the phone ------------------------------------------
  getSession(): Promise<Session>;
  /** Accounts that can be signed into on this device. */
  listAccounts(): Promise<Person[]>;
  /** Sign up. The handle is what you log in with, so it must be free. Throws `AuthError`. */
  createAccount(input: NewAccount): Promise<Person>;
  /** Log in with a handle and password. Throws `AuthError`. */
  logIn(handle: string, password: string): Promise<Person>;
  /** Borrow one of the seeded residents (test accounts with no password). Real accounts must use `logIn`. */
  signIn(userId: string): Promise<void>;
  /** Change your password. `current` may be null only if the account has never had one. */
  changePassword(current: string | null, next: string): Promise<void>;
  signOut(): Promise<void>;
  /**
   * Sign this phone in as an account that was verified by the backend. The
   * backend has already checked the password and the email; this records the
   * account here so everything else can hang off it.
   */
  adoptAccount(account: AdoptedAccount): Promise<void>;
  /**
   * Move everything belonging to an account made on this phone (room, crate,
   * chats, posts, threads) over to another account, then remove the old one.
   * Used when a phone-only account gets a real email account.
   */
  moveAccountData(fromId: string, toId: string): Promise<void>;

  // ---- sharing and place ------------------------------------------------
  /** Go on or off air. Going off removes you from Nearby immediately. */
  setSharing(on: boolean): Promise<void>;
  /** Turn "songs that found each other" notifications on or off. Only the backend can send them. */
  setSongMatches(on: boolean): Promise<void>;
  /** Turn one kind of notification on or off, or all of them. Only the backend sends notifications. */
  setNotify(kind: NotifyKind | 'all', on: boolean): Promise<void>;
  /** Your three invite codes (backend only, members only). */
  getMyInvites(): Promise<Invite[]>;
  /** Use an invite code. */
  redeemInvite(code: string): Promise<RedeemResult>;
  /** Let earshot.lol/@yourhandle open your room, or stop it. */
  setFindable(on: boolean): Promise<void>;
  /** Let your room come up when people hop rooms, or keep it out. */
  setHoppable(on: boolean): Promise<void>;
  /** Find taste twins and be shown as one, or neither. */
  setTwinnable(on: boolean): Promise<void>;
  /** The person a room link points at, or null if they haven't turned links on (or a block is in the way). */
  findByHandle(handle: string): Promise<string | null>;
  /** Place this phone in a coarse area. The id is all that's kept. */
  setArea(areaId: string, source: 'gps' | 'picked'): Promise<void>;

  // ---- listening --------------------------------------------------------
  /** Set, change or (with null) clear what you're playing. A note makes it a share. */
  setNowPlaying(track: Track | null, note?: string | null): Promise<void>;

  // ---- nearby -----------------------------------------------------------
  /** People sharing in your current area, most present first. */
  getNearby(): Promise<Sighting[]>;
  /** Up to three other areas with at least two people on air right now, busiest first. Counts only. */
  getBusyAreas(): Promise<{ areaId: string; onAir: number }[]>;
  /** This week's top songs in an area (yours if none given), by how many different people played them. No names. */
  getAreaChart(areaId?: string): Promise<ChartEntry[]>;
  /** Per area: how many are on air (2+) and its number one song this week (2+ people). Counts only. */
  getCityMap(): Promise<MapArea[]>;
  /** How much your taste overlaps with this person's, or null for yourself or through a block. */
  getTasteMatch(personId: string): Promise<TasteMatch | null>;
  /**
   * Ask for anything new: nearby listeners, and songs or messages sent to you.
   * Locally, this is what moves the simulation on.
   * `liveMs`: while the server is telling us about changes as they happen, don't ask more often than this.
   */
  refreshNearby(liveMs?: number): Promise<void>;

  // ---- friends (backend only) ------------------------------------------
  /** Your friends, whoever has something on first. */
  getFriends(): Promise<Friend[]>;
  /** People who've asked to be your friend, latest first. */
  getFriendAsks(): Promise<Person[]>;
  getFriendship(personId: string): Promise<Friendship>;
  /** Ask to be friends, or say yes if they've already asked you. Throws 'too-many' past the daily limit. */
  askFriend(personId: string): Promise<Friendship>;
  /** Say yes or no to someone who asked. They're never told about a no. */
  answerFriend(personId: string, yes: boolean): Promise<void>;
  /** Take back your ask, or stop being friends. They aren't told. */
  endFriend(personId: string): Promise<void>;
  /** Which of your friends have been playing an artist. */
  getArtistFriends(artist: string): Promise<ArtistFriend[]>;
  /** This week's pick from a friend, and what your friends are playing most. */
  getHandMeDowns(): Promise<HandMeDowns>;

  // ---- sending songs and the chats that follow --------------------------
  /**
   * Send someone a song as a hello. If you already have a chat with them it
   * lands in the chat instead. One unanswered song per person: throws
   * `SendError` if you've already sent one or they've sent you one. With `reply`
   * it answers their post or guestbook note: `track` is the song they had there.
   */
  sendSong(toId: string, track: Track, note?: string | null, reply?: ReplyTo): Promise<SendOutcome>;
  /** Accept (a chat opens) or decline (nothing happens, nobody is told). */
  answerSong(requestId: string, accept: boolean): Promise<void>;
  getInbox(): Promise<Inbox>;
  /** How many things in the inbox want your attention. */
  getInboxCount(): Promise<number>;
  getLink(personId: string): Promise<Link>;
  /** The newest `older` messages. With `since` (a time), everything from then on and `older` more before it. */
  getChat(chatId: string, older: number, since?: number): Promise<Chat | null>;
  /** `replyTo` is the id of the message this one answers. Sending the same `clientId` again never makes a second copy. */
  sendMessage(chatId: string, body: string, replyTo?: string, clientId?: string): Promise<void>;
  /** Unsend one of your own messages: gone for both of you. */
  unsendMessage(messageId: string): Promise<void>;
  /** React to a message (yours or theirs) with any one emoji, replacing any you'd left; null takes it back. */
  reactToMessage(messageId: string, emoji: string | null): Promise<void>;
  /** Let the other person know you're typing. Best effort: it never fails. */
  sayTyping(chatId: string): void;
  /** Be told each time the other person in this chat says they're typing. Returns an unsubscribe function. */
  onTyping(chatId: string, listener: () => void): () => void;
  /** `lastSeen`: their newest message on your screen ('' if there's none), so one that lands meanwhile stays unread. */
  markChatRead(chatId: string, lastSeen: string): Promise<void>;
  /**
   * Delete a chat for you only. It empties and leaves your inbox; the other
   * person keeps their copy and isn't told. If either of you writes again it
   * comes back with only the new messages.
   * A song you sent that has no answer yet goes from your list, but is not unsent: a yes still opens the chat.
   */
  deleteChat(chatId: string): Promise<void>;
  /** Stop (or restart) notifications for one chat. The other person isn't told. */
  setChatMuted(chatId: string, on: boolean): Promise<void>;

  // ---- city -------------------------------------------------------------
  /**
   * A home area's feed: what people who live there have posted, newest first,
   * and which artists it's paying attention to. `scope` is a city name, or
   * 'GTA' for every city in the region rolled together. Browsable from anywhere.
   * With `newest`, only that many posts and no charts.
   */
  getCityFeed(scope: string, newest?: number): Promise<CityFeed>;
  /** Post a song to your home city, with why. Separate from sharing nearby. Resolves to the post's id. */
  postToCity(track: Track, note: string): Promise<string>;
  /** Take down one of your own posts. */
  removePost(postId: string): Promise<void>;
  /** Like someone else's post, or take it back. The author is told who liked it. */
  likePost(postId: string, on: boolean): Promise<void>;
  /** One of your own posts and who likes it. Null if it's gone, or isn't yours. */
  getPostLikes(postId: string): Promise<PostLikes | null>;
  /** Move home. Your city feed changes; where your phone is does not come into it. */
  setHomeCity(city: string): Promise<void>;

  /** Outside the GTA: neighbourhood ids people in a city have been on air in lately, from its 'nb:…|City|' prefix. */
  getSpots(prefix: string): Promise<string[]>;

  // ---- community brackets ----------------------------------------------
  /** The bracket on now (or just finished) and the next one taking nominations. Either may be null. */
  getBrackets(): Promise<Brackets>;
  /** Any drawn bracket by id, past ones included. Null if there's no such bracket. */
  getBracket(id: string): Promise<Bracket | null>;
  /** One vote per matchup while its round is open. It can't be changed. */
  voteBracket(matchupId: string, entryId: string): Promise<VoteResult>;
  /** Nominate for the next bracket. If it's already in, this backs it instead. Throws 'wrong-year' outside its `years`. */
  nominate(bracketId: string, track: Track): Promise<NominateResult>;
  backNomination(nominationId: string, on: boolean): Promise<void>;
  /** What people are saying under a matchup, oldest first. */
  getMatchupTalk(matchupId: string): Promise<TalkComment[]>;
  /** Comment under a matchup, or reply to a comment. Throws 'too-many' past the daily limit. */
  talkOnMatchup(matchupId: string, body: string, parentId: string | null): Promise<void>;
  /** What people are saying about the next bracket's nominations, oldest first. */
  getNominationTalk(bracketId: string): Promise<TalkComment[]>;
  /** Comment on the nominations, or reply to a comment there. Throws 'too-many' past the daily limit, 'closed' once it's drawn. */
  talkOnNominations(bracketId: string, body: string, parentId: string | null): Promise<void>;
  /** A city post and the comments under it, oldest first. Throws 'no-such-post' once it's gone, or either of you blocked the other. */
  getPostTalk(postId: string): Promise<PostTalk>;
  /** Comment on a city post, or reply to a comment there. Throws 'too-many' past the daily limit. */
  talkOnPost(postId: string, body: string, parentId: string | null): Promise<void>;
  /** A guestbook note and what its room's owner and signer have said under it. Throws 'no-such-entry' once it's gone. */
  getGuestbookTalk(ownerId: string, signerId: string): Promise<GuestbookTalk>;
  /** Say something under a guestbook note, or reply there. Only its owner and signer: else 'not-yours'. */
  talkOnGuestbook(ownerId: string, signerId: string, body: string, parentId: string | null): Promise<void>;
  /** Delete one of your own comments or replies under a matchup or a post. A comment takes its replies with it. */
  deleteTalk(id: string): Promise<void>;

  // ---- tapes -----------------------------------------------------------
  /** The newest tapes, from everywhere. `asking`: only the asks, or only the playlists; null for both. */
  getTapes(asking: boolean | null): Promise<Tape[]>;
  getTapeNews(): Promise<TapeNews>;
  /** One tape and its replies, oldest first. Throws 'no-such-tape' once it's gone, or either of you blocked the other. */
  getTape(id: string): Promise<TapeTalk>;
  /** Post a playlist, or ask for one (`link` null). Answers its id. Throws 'bad-link' or 'too-many' (three a day). */
  postTape(title: string, note: string, link: string | null, cover: string | null): Promise<string>;
  /** Take down one of your own. */
  removeTape(id: string): Promise<void>;
  likeTape(id: string, on: boolean): Promise<void>;
  /** Reply with words, a song or both. Throws 'too-many' past the daily limit. */
  talkOnTape(id: string, body: string, parentId: string | null, track: Track | null): Promise<void>;

  // ---- jams ------------------------------------------------------------
  /** The jams on now, anywhere: the busiest first. */
  getJams(): Promise<JamSummary[]>;
  /** A jam, counting you as in it. Throws 'no-such-jam', 'removed' (the host put you out) or 'jam-over'. */
  getJam(id: string): Promise<Jam>;
  /** Start a jam around a Spotify Jam link; any you had going ends. Answers its id. Throws 'bad-link', 'no-name' or 'too-many'. */
  startJam(name: string, link: string): Promise<string>;
  endJam(id: string): Promise<void>;
  /** Leave a jam you're in, so you're off the list of who's here. */
  leaveJam(id: string): Promise<void>;
  /** Say something in a jam. Throws 'too-many' (20 a minute), 'removed' or 'jam-over'. */
  /** `replyTo`: the id of the jam message this one answers. */
  sayInJam(id: string, body: string, replyTo?: string): Promise<void>;
  /** The host puts someone out of their jam. */
  removeFromJam(id: string, personId: string): Promise<void>;

  // ---- artists' local rooms -------------------------------------------
  /**
   * An artist's discussion room for one place. `scope` is a city, or 'GTA' to
   * roll every city's threads into one list.
   */
  getArtistSpace(artist: string, scope: string): Promise<ArtistSpace>;
  /**
   * How many threads each named artist has on a board, in the order given. With no names: a few artists to suggest,
   * the ones people on that board are talking about first, then ones you've played or saved lately.
   */
  findArtists(scope: string, names: string[]): Promise<ArtistPick[]>;
  getThread(threadId: string): Promise<Thread | null>;
  /** Start a thread in the artist's room for your home city. Resolves to its id. */
  startThread(artist: string, title: string, body: string): Promise<string>;
  /** Reply to a thread, optionally with a song attached. Threads don't close. */
  replyToThread(threadId: string, body: string, track?: Track | null): Promise<void>;
  /** Delete a thread you started, with its replies. */
  deleteThread(threadId: string): Promise<void>;
  /** Delete one of your own replies. */
  deleteReply(replyId: string): Promise<void>;

  // ---- your crate (saved tracks) ---------------------------------------
  /** Save it, or with false take it out. Doing it twice changes nothing. Resolves to whether it's saved now. */
  setSaved(track: Track, saved: boolean): Promise<boolean>;
  getCrate(): Promise<Track[]>;

  // ---- people -----------------------------------------------------------
  getPerson(id: string): Promise<Person | null>;
  /** Change your name, tagline, bio or badge. */
  updateProfile(edit: ProfileEdit): Promise<void>;

  // ---- rooms (profiles) -------------------------------------------------
  /** Whose decorated rooms to hop to next, leaving out `seen`. Empty once you've been round them all. */
  getRoomHops(seen: string[]): Promise<string[]>;
  /** Your taste twin. Picked the first time you ask, then the same one until it runs out. */
  getTwin(kind: TwinKind): Promise<Twin>;
  /** Someone's room and everything needed to draw it. New accounts get a starter room. */
  getRoom(personId: string): Promise<RoomView | null>;
  /**
   * Save your own room. `tracks` are any newly chosen songs it refers to. `signedUpTo` is when the newest guestbook
   * note you'd seen was signed: notes missing from `room` are torn out, but anything signed since is kept.
   */
  saveRoom(room: Room, tracks?: Track[], signedUpTo?: number): Promise<void>;
  /** Leave a track in someone's guestbook, with why. Signing again replaces your entry. */
  signGuestbook(personId: string, track: Track, why: string): Promise<void>;
  /** Take your entry out of someone's guestbook. */
  unsignGuestbook(personId: string): Promise<void>;

  // ---- safety -----------------------------------------------------------
  /**
   * Block someone. Neither of you sees the other anywhere afterwards, their
   * songs and chat leave your inbox, and they are never told.
   */
  blockPerson(personId: string): Promise<void>;
  unblockPerson(personId: string): Promise<void>;
  /** The people you've blocked, newest first. */
  getBlocked(): Promise<Person[]>;
  /**
   * Report someone to whoever runs earshot. Rejects with an Error whose
   * message is 'too-many-reports' past the daily limit.
   */
  reportPerson(personId: string, reason: ReportReason, note: string, context: ReportContext): Promise<void>;
  /** Delete your account and everything of yours, for good, and sign out. */
  deleteAccount(): Promise<void>;

  // ---- housekeeping -----------------------------------------------------
  /** Wipe this device back to a fresh install. */
  resetEverything(): Promise<void>;
  /** Be told when a topic changes. Returns an unsubscribe function. */
  subscribe(topic: Topic, listener: () => void): () => void;
}
