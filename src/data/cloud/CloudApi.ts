/**
 * earshot on the backend: the same `EarshotApi` the screens already use, with
 * every call answered by a function on the server (see supabase/schema.sql).
 *
 * The server decides who is asking from their login and enforces every rule,
 * so this file is deliberately thin: call the function, hand back the answer,
 * and tell the screens what changed.
 */
import { dropOutbox } from '../outbox';
import type { Track } from '@/music/types';
import { AuthError, SendError, type EarshotApi, type Topic } from '../api';
import { areaById } from '../areas';
import { NOTIFY_ALL_ON } from '../types';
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
  RedeemResult,
  TasteMatch,
  Twin,
  TwinKind,
  NewAccount,
  NotifyKind,
  NowPlaying,
  Person,
  ProfileEdit,
  ReportContext,
  ReportReason,
  Room,
  RoomView,
  ReplyTo,
  SendOutcome,
  Session,
  Sighting,
  Thread,
} from '../types';

/** Call one server function by name. Rejects with an Error whose message is the server's reason code. */
export type ServerCall = (fn: string, args?: Record<string, unknown>) => Promise<unknown>;

/**
 * Listen for the server's change notices on some channels. `onNotice` gets the
 * kind of change ("all" after a reconnect, since anything might have been
 * missed). `onState` says whether every channel is connected. Returns a
 * function that stops listening.
 */
export type Listen = (topics: string[], onNotice: (what: string) => void, onState: (live: boolean) => void) => () => void;

const SEND_CODES = ['self', 'already-sent', 'they-sent-first', 'unknown-person'] as const;
const ALL: Topic[] = ['session', 'nearby', 'crate', 'inbox', 'chat', 'room', 'city', 'artist', 'jam'];
/** How long an answer may be reused when several screens ask the same thing at once. */
const REUSE_MS = 800;
/** One that hasn't come back yet is waited for instead of asked again, but not forever: it may be lost. */
const WAIT_MS = 30_000;
/** Notices that land together (a busy street) become one reload. */
const SETTLE_MS = 120;
/** While notices are arriving live, asking the server "anything new?" drops back to this often, unless a screen needs it sooner. */
const LIVE_PULSE_MS = 60_000;
/** Just opened: every screen is loading its own data anyway, so the first "anything new?" can wait for the next beat. */
const OPENING_MS = 3000;

/** Which screens a notice of each kind makes stale. */
const STALE: Record<string, Topic[]> = {
  inbox: ['inbox', 'nearby', 'city'],
  chat: ['chat'],
  nearby: ['nearby'],
  city: ['city'],
  artist: ['artist'],
  jam: ['jam'],
  room: ['room'],
  all: ['nearby', 'inbox', 'city', 'artist', 'room', 'jam'],
};

/** Must match app.slug in supabase/schema.sql. */
export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** The notice channels one person should be on. Must match public.may_listen in supabase/schema.sql. */
export const channelsFor = (me: Pick<Person, 'id' | 'homeCity'> | null, areaId: string | null): string[] =>
  me ? [`person:${me.id}`, `city:${slug(me.homeCity)}`, ...(areaId ? [`area:${areaId}`] : [])] : [];

type ServerSession = {
  me: Person | null;
  sharing: boolean;
  areaId: string | null;
  areaSource: 'gps' | 'picked' | null;
  nowPlaying: NowPlaying | null;
  needsProfile: boolean;
  songMatches: boolean;
  notify?: Record<NotifyKind, boolean>;
  findable?: boolean;
  hoppable?: boolean;
  twinnable?: boolean;
  member?: boolean;
};

export class CloudApi implements EarshotApi {
  readonly kind = 'server' as const;
  private listeners = new Map<Topic, Set<() => void>>();
  private typing = new Map<string, Set<() => void>>(); // by chat
  private recent = new Map<string, { at: number; waiting: boolean; answer: Promise<unknown> }>();
  private pulsing: Promise<void> | null = null;
  private pulsedAt = 0;
  private openedAt = 0; // when we first heard who's here
  private tuned = '';
  private stopListening: (() => void) | null = null;
  private live = false;
  private heard = new Set<Topic>();
  private settle: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private call: ServerCall,
    private logOutOfBackend: () => Promise<void>,
    /** Whether anyone is logged in to the backend on this phone. Saves a trip when nobody is. */
    private loggedIn: () => Promise<boolean> = async () => true,
    /** How to hear the server's change notices. Without it, the app only polls. */
    private listen: Listen | null = null,
  ) {}

  // ---- live updates -------------------------------------------------------

  /** Be on the right notice channels for whoever is logged in and wherever they are. */
  private tune(me: Pick<Person, 'id' | 'homeCity'> | null, areaId: string | null) {
    if (!this.listen) return;
    const topics = channelsFor(me, areaId);
    const key = topics.join(' ');
    if (key === this.tuned) return;
    this.tuned = key;
    this.stopListening?.();
    this.stopListening = null;
    this.live = false;
    if (topics.length === 0) return;
    this.stopListening = this.listen(
      topics,
      (what) => this.hear(what),
      (live) => {
        if (key === this.tuned) this.live = live;
      },
    );
  }

  /** The server says something changed. Reload the screens that show it, once things settle. */
  private hear(what: string) {
    if (what.startsWith('typing:')) {
      this.typing.get(what.slice(7))?.forEach((l) => l());
      return;
    }
    for (const t of STALE[what] ?? STALE.all) this.heard.add(t);
    this.settle ??= setTimeout(() => {
      this.settle = null;
      const topics = [...this.heard];
      this.heard.clear();
      this.recent.clear();
      this.emit(...topics);
    }, SETTLE_MS);
  }

  // ---- plumbing -----------------------------------------------------------

  /**
   * A read. Screens that ask the same question within a moment, or while the answer is still on its way, share one trip to
   * the server. Never one that set off before a change: those are forgotten the moment something changes.
   */
  private read<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const key = fn + JSON.stringify(args);
    const hit = this.recent.get(key);
    if (hit && Date.now() - hit.at < (hit.waiting ? WAIT_MS : REUSE_MS)) return hit.answer as Promise<T>;
    const answer = this.call(fn, args);
    const trip = { at: Date.now(), waiting: true, answer };
    this.recent.set(key, trip);
    answer.then(
      () => {
        trip.waiting = false;
        trip.at = Date.now(); // good for a moment from when it arrived
      },
      () => this.recent.get(key) === trip && this.recent.delete(key),
    );
    return answer as Promise<T>;
  }

  /** A change. Whatever was remembered is forgotten, and the screens showing those topics reload. */
  private async write<T>(fn: string, args: Record<string, unknown>, ...topics: Topic[]): Promise<T> {
    try {
      return (await this.call(fn, args)) as T;
    } finally {
      this.recent.clear();
      this.emit(...topics);
    }
  }

  private emit(...topics: Topic[]) {
    // a screen listening for several of these reloads once
    new Set(topics.flatMap((t) => [...(this.listeners.get(t) ?? [])])).forEach((l) => l());
  }

  subscribe(topic: Topic, listener: () => void) {
    if (!this.listeners.has(topic)) this.listeners.set(topic, new Set());
    this.listeners.get(topic)!.add(listener);
    return () => {
      this.listeners.get(topic)?.delete(listener);
    };
  }

  // ---- who's holding the phone -------------------------------------------

  async getSession(): Promise<Session> {
    if (!(await this.loggedIn())) {
      this.tune(null, null);
      return { me: null, sharing: false, area: null, areaSource: null, nowPlaying: null, needsPassword: false, needsProfile: false, songMatches: false, notify: NOTIFY_ALL_ON, findable: false, member: true };
    }
    const s = await this.read<ServerSession>('get_session');
    this.openedAt ||= Date.now();
    this.tune(s.me, s.areaId);
    return {
      me: s.me,
      sharing: s.sharing,
      area: s.areaId ? areaById(s.areaId) : null,
      areaSource: s.areaSource,
      nowPlaying: s.nowPlaying,
      needsPassword: false,
      needsProfile: s.needsProfile,
      songMatches: !!s.songMatches,
      notify: { ...NOTIFY_ALL_ON, ...s.notify }, // an older server without some of the settings: those are on
      findable: !!s.findable,
      hoppable: s.hoppable,
      twinnable: s.twinnable,
      member: s.member ?? true, // an older server without invites: everyone is in
    };
  }

  /** Finish a profile that a Google sign-in started. Throws AuthError for a taken or malformed handle. */
  async completeProfile(p: Pick<Person, 'name' | 'handle' | 'badge' | 'badgeColor' | 'homeCity'>): Promise<void> {
    try {
      await this.write(
        'complete_profile',
        { p_name: p.name, p_handle: p.handle, p_badge: p.badge, p_badge_color: p.badgeColor, p_home_city: p.homeCity },
        ...ALL,
      );
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      if (code === 'handle-taken' || code === 'bad-handle') throw new AuthError(code);
      throw e;
    }
  }

  async listAccounts(): Promise<Person[]> {
    const { me } = await this.getSession();
    return me ? [me] : [];
  }

  // Accounts are made and checked by the backend's own sign-in (src/backend/accounts.ts), not here.
  createAccount(_input: NewAccount): Promise<Person> {
    return Promise.reject(new Error('Accounts are created through the backend sign-up.'));
  }
  logIn(): Promise<Person> {
    return Promise.reject(new Error('Log in through the backend sign-in.'));
  }
  changePassword(): Promise<void> {
    return Promise.reject(new Error('Passwords are changed through the backend.'));
  }
  /** Residents can't be borrowed once accounts are real: nobody may act as someone else. */
  signIn(): Promise<void> {
    return Promise.reject(new AuthError('password-needed'));
  }

  async signOut(): Promise<void> {
    this.tune(null, null);
    await this.logOutOfBackend();
    this.recent.clear();
    this.emit(...ALL);
  }

  /** The backend has just logged someone in; everything on screen belongs to them now. */
  async adoptAccount(_account: AdoptedAccount): Promise<void> {
    this.recent.clear();
    this.emit(...ALL);
  }

  async moveAccountData(): Promise<void> {}

  async resetEverything(): Promise<void> {
    await this.signOut();
  }

  // ---- sharing, place, listening -----------------------------------------

  setSongMatches(on: boolean) {
    return this.write<void>('set_song_matches', { p_on: on }, 'session');
  }
  setNotify(kind: NotifyKind | 'all', on: boolean) {
    return this.write<void>('set_notify', { p_kind: kind, p_on: on }, 'session');
  }
  getMyInvites() {
    return this.write<Invite[]>('get_my_invites', {}); // makes your codes the first time
  }
  redeemInvite(code: string) {
    return this.write<RedeemResult>('redeem_invite', { p_code: code }, 'session');
  }
  setFindable(on: boolean) {
    return this.write<void>('set_findable', { p_on: on }, 'session');
  }
  findByHandle(handle: string) {
    return this.read<string | null>('find_by_handle', { p_handle: handle });
  }
  setSharing(on: boolean) {
    return this.write<void>('set_sharing', { p_on: on }, 'session', 'nearby');
  }
  setArea(areaId: string, source: 'gps' | 'picked') {
    return this.write<void>('set_area', { p_area: areaId, p_source: source }, 'session', 'nearby');
  }
  setNowPlaying(track: Track | null, note?: string | null) {
    return this.write<void>('set_now_playing', { p_track: track, p_note: note ?? null }, 'session', 'nearby', 'room');
  }

  // ---- nearby -------------------------------------------------------------

  getNearby() {
    return this.read<Sighting[]>('get_nearby');
  }
  getBusyAreas() {
    return this.read<{ areaId: string; onAir: number }[]>('get_busy_areas');
  }
  getAreaChart(areaId?: string) {
    return this.read<ChartEntry[]>('get_area_chart', { p_area: areaId ?? null });
  }
  getCityMap() {
    return this.read<MapArea[]>('get_city_map');
  }
  getTasteMatch(personId: string) {
    return this.read<TasteMatch | null>('get_taste_match', { p_person: personId });
  }

  refreshNearby(liveMs = LIVE_PULSE_MS): Promise<void> {
    if (Date.now() - this.openedAt < OPENING_MS) return Promise.resolve();
    // While notices are arriving live there is rarely anything to ask for, so most beats are
    // skipped. The slow beat that remains keeps the residents moving and covers a missed notice.
    if (this.live && !this.pulsing && Date.now() - this.pulsedAt < liveMs) return Promise.resolve();
    // Several screens may ask at once; they share one trip.
    this.pulsing ??= (async () => {
      try {
        this.pulsedAt = Date.now();
        await this.call('pulse');
        this.recent.clear();
        this.emit('nearby', 'inbox', 'city', 'artist');
      } finally {
        this.pulsing = null;
      }
    })();
    return this.pulsing;
  }

  // ---- friends ------------------------------------------------------------

  getFriends() {
    return this.read<Friend[]>('get_friends');
  }
  getFriendAsks() {
    return this.read<Person[]>('get_friend_asks');
  }
  getFriendship(personId: string) {
    return this.read<Friendship>('get_friendship', { p_person: personId });
  }
  askFriend(personId: string) {
    return this.write<Friendship>('ask_friend', { p_person: personId }, 'inbox', 'nearby', 'artist');
  }
  answerFriend(personId: string, yes: boolean) {
    return this.write<void>('answer_friend', { p_person: personId, p_yes: yes }, 'inbox', 'nearby', 'artist');
  }
  endFriend(personId: string) {
    return this.write<void>('end_friend', { p_person: personId }, 'inbox', 'nearby', 'artist');
  }
  getArtistFriends(artist: string) {
    return this.read<ArtistFriend[]>('get_artist_friends', { p_artist: artist });
  }
  getHandMeDowns() {
    return this.read<HandMeDowns>('get_hand_me_downs');
  }

  // ---- songs and chats ----------------------------------------------------

  async sendSong(toId: string, track: Track, note?: string | null, reply?: ReplyTo): Promise<SendOutcome> {
    try {
      return await this.write<SendOutcome>('send_song', { p_to: toId, p_track: track, p_note: note ?? null, ...(reply ? { p_reply: reply } : {}) }, 'inbox', 'nearby', 'city');
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      const known = SEND_CODES.find((c) => c === code);
      if (known) throw new SendError(known);
      throw e;
    }
  }
  answerSong(requestId: string, accept: boolean) {
    return this.write<void>('answer_song', { p_request: requestId, p_accept: accept }, 'inbox', 'nearby', 'city');
  }
  getInbox() {
    return this.read<Inbox>('get_inbox');
  }
  getInboxCount() {
    return this.read<number>('get_inbox_badge');
  }
  getLink(personId: string) {
    return this.read<Link>('get_link', { p_person: personId });
  }
  getChat(chatId: string, older: number, since?: number) {
    return this.read<Chat | null>('get_chat', { p_chat: chatId, p_older: older, p_since: since ?? null });
  }
  async sendMessage(chatId: string, body: string, replyTo?: string, clientId?: string) {
    if (!body.trim()) return;
    await this.write<void>('send_message', { p_chat: chatId, p_body: body, p_reply_to: replyTo ?? null, p_id: clientId ?? null }, 'chat');
  }
  unsendMessage(messageId: string) {
    return this.write<void>('unsend_message', { p_message: messageId }, 'chat');
  }
  reactToMessage(messageId: string, emoji: string | null) {
    return this.write<void>('react_to_message', { p_message: messageId, p_emoji: emoji }, 'chat');
  }
  sayTyping(chatId: string) {
    this.call('say_typing', { p_chat: chatId }).catch(() => {});
  }
  onTyping(chatId: string, listener: () => void) {
    if (!this.typing.has(chatId)) this.typing.set(chatId, new Set());
    this.typing.get(chatId)!.add(listener);
    return () => void this.typing.get(chatId)?.delete(listener);
  }
  markChatRead(chatId: string, lastSeen: string) {
    return this.write<void>('mark_chat_read', { p_chat: chatId, p_seen: lastSeen }, 'unread');
  }
  async deleteChat(chatId: string) {
    await this.write<void>('delete_chat', { p_chat: chatId }, 'chat');
    dropOutbox(chatId);
  }
  setChatMuted(chatId: string, on: boolean) {
    return this.write<void>('set_chat_muted', { p_chat: chatId, p_on: on }, 'chat');
  }

  // ---- community brackets -------------------------------------------------

  getSpots(prefix: string) {
    return this.read<string[]>('get_spots', { p_prefix: prefix });
  }
  getBrackets() {
    return this.read<Brackets>('get_brackets');
  }
  getBracket(id: string) {
    return this.read<Bracket | null>('get_bracket', { p_bracket: id });
  }
  voteBracket(matchupId: string, entryId: string) {
    return this.write<VoteResult>('vote_bracket', { p_matchup: matchupId, p_pick: entryId }, 'city');
  }
  nominate(bracketId: string, track: Track) {
    return this.write<NominateResult>('nominate', { p_bracket: bracketId, p_track: track }, 'city');
  }
  backNomination(nominationId: string, on: boolean) {
    return this.write<void>('back_nomination', { p_nom: nominationId, p_on: on }, 'city');
  }
  getMatchupTalk(matchupId: string) {
    return this.read<TalkComment[]>('get_matchup_talk', { p_matchup: matchupId });
  }
  deleteTalk(id: string) {
    return this.write<void>('delete_talk', { p_id: id }, 'city');
  }
  talkOnMatchup(matchupId: string, body: string, parentId: string | null) {
    return this.write<void>('talk_on_matchup', { p_matchup: matchupId, p_body: body, p_parent: parentId }, 'city');
  }
  getNominationTalk(bracketId: string) {
    return this.read<TalkComment[]>('get_nomination_talk', { p_bracket: bracketId });
  }
  talkOnNominations(bracketId: string, body: string, parentId: string | null) {
    return this.write<void>('talk_on_nominations', { p_bracket: bracketId, p_body: body, p_parent: parentId }, 'city');
  }
  getPostTalk(postId: string) {
    return this.read<PostTalk>('get_post_talk', { p_post: postId });
  }
  talkOnPost(postId: string, body: string, parentId: string | null) {
    return this.write<void>('talk_on_post', { p_post: postId, p_body: body, p_parent: parentId }, 'city');
  }
  getGuestbookTalk(ownerId: string, signerId: string) {
    return this.read<GuestbookTalk>('get_guestbook_talk', { p_person: ownerId, p_signer: signerId });
  }
  talkOnGuestbook(ownerId: string, signerId: string, body: string, parentId: string | null) {
    return this.write<void>('talk_on_guestbook', { p_person: ownerId, p_signer: signerId, p_body: body, p_parent: parentId }, 'room');
  }

  // ---- tapes --------------------------------------------------------------

  getTapes(asking: boolean | null) {
    return this.read<Tape[]>('get_tapes', { p_asking: asking });
  }
  getTapeNews() {
    return this.read<TapeNews>('get_tape_news');
  }
  getTape(id: string) {
    return this.read<TapeTalk>('get_tape', { p_tape: id });
  }
  postTape(title: string, note: string, link: string | null, cover: string | null) {
    return this.write<string>('post_tape', { p_title: title, p_note: note, p_link: link, p_cover: cover }, 'city');
  }
  removeTape(id: string) {
    return this.write<void>('remove_tape', { p_tape: id }, 'city');
  }
  likeTape(id: string, on: boolean) {
    return this.write<void>('like_tape', { p_tape: id, p_on: on }, 'city');
  }
  talkOnTape(id: string, body: string, parentId: string | null, track: Track | null) {
    return this.write<void>('talk_on_tape', { p_tape: id, p_body: body, p_parent: parentId, p_track: track }, 'city');
  }

  // ---- jams ---------------------------------------------------------------

  getJams() {
    return this.read<JamSummary[]>('get_jams');
  }
  getJam(id: string) {
    return this.call('get_jam', { p_jam: id }) as Promise<Jam>; // not shared: each one counts you as still in it
  }
  startJam(name: string, link: string) {
    return this.write<string>('start_jam', { p_name: name, p_link: link }, 'jam');
  }
  endJam(id: string) {
    return this.write<void>('end_jam', { p_jam: id }, 'jam');
  }
  leaveJam(id: string) {
    return this.write<void>('leave_jam', { p_jam: id }, 'jam');
  }
  sayInJam(id: string, body: string, replyTo?: string) {
    // only sent when set, so the app still works against a server without p_reply_to
    return this.write<void>('say_in_jam', { p_jam: id, p_body: body, ...(replyTo ? { p_reply_to: replyTo } : {}) }, 'jam');
  }
  removeFromJam(id: string, personId: string) {
    return this.write<void>('remove_from_jam', { p_jam: id, p_person: personId }, 'jam');
  }

  // ---- city ---------------------------------------------------------------

  getCityFeed(scope: string, newest?: number) {
    return this.read<CityFeed>('get_city_feed', newest ? { p_scope: scope, p_newest: newest } : { p_scope: scope });
  }
  postToCity(track: Track, note: string) {
    return this.write<string>('post_to_city', { p_track: track, p_note: note }, 'city');
  }
  removePost(postId: string) {
    return this.write<void>('remove_post', { p_post: postId }, 'city');
  }
  likePost(postId: string, on: boolean) {
    return this.write<void>('like_post', { p_post: postId, p_on: on }, 'city');
  }
  getPostLikes(postId: string) {
    return this.read<PostLikes | null>('get_post_likes', { p_post: postId });
  }
  setHomeCity(city: string) {
    return this.write<void>('set_home_city', { p_city: city }, 'session', 'room', 'city');
  }

  // ---- artists ------------------------------------------------------------

  getArtistSpace(artist: string, scope: string) {
    return this.read<ArtistSpace>('get_artist_space', { p_artist: artist, p_scope: scope });
  }
  findArtists(scope: string, names: string[]) {
    return this.read<ArtistPick[]>('find_artists', { p_scope: scope, p_names: names });
  }
  getThread(threadId: string) {
    return this.read<Thread | null>('get_thread', { p_thread: threadId });
  }
  startThread(artist: string, title: string, body: string) {
    return this.write<string>('start_thread', { p_artist: artist, p_title: title, p_body: body }, 'artist');
  }
  deleteThread(threadId: string) {
    return this.write<void>('delete_thread', { p_thread: threadId }, 'artist');
  }
  deleteReply(replyId: string) {
    return this.write<void>('delete_reply', { p_reply: replyId }, 'artist');
  }
  async replyToThread(threadId: string, body: string, track?: Track | null) {
    if (!body.trim() && !track) return;
    await this.write<void>('reply_to_thread', { p_thread: threadId, p_body: body, p_track: track ?? null }, 'artist');
  }

  // ---- safety -------------------------------------------------------------

  blockPerson(personId: string) {
    return this.write<void>('block_person', { p_person: personId }, ...ALL);
  }
  unblockPerson(personId: string) {
    return this.write<void>('unblock_person', { p_person: personId }, ...ALL);
  }
  getBlocked() {
    return this.read<Person[]>('get_blocked');
  }
  async reportPerson(personId: string, reason: ReportReason, note: string, context: ReportContext) {
    await this.call('report_person', { p_person: personId, p_reason: reason, p_note: note, p_context: context });
  }
  async deleteAccount() {
    await this.call('delete_account');
    await this.signOut();
  }

  // ---- crate, people, rooms -----------------------------------------------

  setSaved(track: Track, saved: boolean) {
    return this.write<boolean>('toggle_save', { p_track: track, p_saved: saved }, 'crate', 'nearby', 'city');
  }
  getCrate() {
    return this.read<Track[]>('get_crate');
  }
  getPerson(id: string) {
    return this.read<Person | null>('get_person', { p_id: id });
  }
  updateProfile(edit: ProfileEdit) {
    return this.write<void>(
      'update_profile',
      { p_name: edit.name, p_tagline: edit.tagline, p_bio: edit.bio, p_badge: edit.badge, p_badge_color: edit.badgeColor },
      'session',
      'room',
      'nearby',
      'inbox',
    );
  }
  getRoomHops(seen: string[]) {
    return this.read<string[]>('get_room_hops', { p_seen: seen });
  }
  setHoppable(on: boolean) {
    return this.write<void>('set_hoppable', { p_on: on }, 'session');
  }
  setTwinnable(on: boolean) {
    return this.write<void>('set_twinnable', { p_on: on }, 'session');
  }
  getTwin(kind: TwinKind) {
    return this.read<Twin>('get_twin', { p_kind: kind });
  }
  getRoom(personId: string) {
    return this.read<RoomView | null>('get_room', { p_person: personId });
  }
  saveRoom(room: Room, tracks: Track[] = [], signedUpTo?: number) {
    return this.write<void>('save_room', { p_room: { ...room, signedUpTo }, p_tracks: tracks }, 'room');
  }
  unsignGuestbook(personId: string) {
    return this.write<void>('unsign_guestbook', { p_person: personId }, 'room');
  }
  signGuestbook(personId: string, track: Track, why: string) {
    return this.write<void>('sign_guestbook', { p_person: personId, p_track: track, p_why: why }, 'room');
  }
}
