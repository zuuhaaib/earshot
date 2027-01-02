-- earshot: the backend.
--
-- Run this in your Supabase project: SQL Editor → New query → paste → Run.
-- Then run supabase/seed.sql the same way. Both are safe to run again.
--
-- How it's put together:
--   * Sign-up, passwords, email codes, Google sign-in and login rate limits are
--     Supabase Auth's job.
--   * All of earshot's data lives in a schema called "app" that the outside
--     world cannot reach at all. Row-level security is on for every table and
--     there are no policies, so even a mistake in exposure shows nothing.
--   * The app talks to the database only through the functions in "public"
--     below. Each one works out who is calling from their login, and only does
--     what that person is allowed to do.
--
-- Times are milliseconds since 1970 (bigint), the same as the app uses.

create schema if not exists app;
revoke all on schema app from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- tables
-- ---------------------------------------------------------------------------

-- Moving up from the first version of this script: profiles lived in "public"
-- with a uuid id. They now live in "app" with a text id (residents have ids
-- like 'maren') and a separate link to the login.
do $$
begin
  if to_regclass('app.profiles') is null and to_regclass('public.profiles') is not null then
    drop policy if exists "profiles are readable by signed-in users" on public.profiles;
    drop policy if exists "people update their own profile" on public.profiles;
    alter table public.profiles drop constraint if exists profiles_id_fkey;
    alter table public.profiles alter column id type text using id::text;
    alter table public.profiles add column auth_id uuid;
    update public.profiles set auth_id = id::uuid;
    alter table public.profiles set schema app;
  end if;
end $$;

create table if not exists app.profiles (
  id text primary key,
  auth_id uuid,
  handle text not null,
  name text not null,
  badge text not null default '?',
  badge_color text not null default '#F7A6BF',
  tagline text not null default '',
  bio text not null default '',
  home_city text not null default 'Toronto',
  created_at timestamptz not null default now()
);
alter table app.profiles add column if not exists auth_id uuid;
alter table app.profiles add column if not exists seeded boolean not null default false;
-- false until someone who signed in with Google has picked their handle and badge
alter table app.profiles add column if not exists onboarded boolean not null default true;
alter table app.profiles add column if not exists sharing boolean not null default false;
-- The coarse area this person was last placed in. Never coordinates. Never sent to other people.
alter table app.profiles add column if not exists area_id text;
alter table app.profiles add column if not exists area_source text;
-- When home last moved to another country (see set_home_city).
alter table app.profiles add column if not exists country_moved_at bigint;
-- "songs that found each other": off until the person turns it on
alter table app.profiles add column if not exists song_matches boolean not null default false;
-- Which notifications you want. Turning one off only stops the buzz; everything still shows in the app.
alter table app.profiles add column if not exists notify_songs boolean not null default true;
alter table app.profiles add column if not exists notify_messages boolean not null default true;
alter table app.profiles add column if not exists notify_guestbook boolean not null default true;
alter table app.profiles add column if not exists notify_brackets boolean not null default true;
alter table app.profiles add column if not exists notify_likes boolean not null default true;
alter table app.profiles add column if not exists notify_friends boolean not null default true;
alter table app.profiles add column if not exists notify_jams boolean not null default true;
-- When they were last notified about a friend request, so a popular person isn't buzzed for every one.
alter table app.profiles add column if not exists friends_told_at bigint not null default 0;
-- Whether earshot.lol/@yourhandle finds your room. Off until you turn it on.
alter table app.profiles add column if not exists findable boolean not null default false;
-- Whether your room can come up when people hop rooms, once it's decorated. On until you turn it off.
alter table app.profiles add column if not exists hoppable boolean not null default true;
-- Whether you've a taste twin, and can be shown as someone's. On until you turn it off, except for anyone who had already
-- kept their room out of hopping when twins arrived.
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'app' and table_name = 'profiles' and column_name = 'twinnable') then
    alter table app.profiles add column twinnable boolean not null default true;
    update app.profiles set twinnable = false where not hoppable;
  end if;
end $$;
-- Last.fm, followed by the server so your song keeps up while the app is closed: the
-- username you linked, the Last.fm song last acted on, the track that put on, and when it was last checked.
alter table app.profiles add column if not exists lastfm_user text;
alter table app.profiles add column if not exists lastfm_key text;
alter table app.profiles add column if not exists lastfm_track text;
alter table app.profiles add column if not exists lastfm_checked_at bigint not null default 0;
-- Their Last.fm top artists from the past year (public on Last.fm), for taste matches. Refreshed daily.
alter table app.profiles add column if not exists lastfm_top text[];
alter table app.profiles add column if not exists lastfm_top_at bigint not null default 0;
-- And their all-time top artists, the long-time favourites (30% of a Last.fm match).
alter table app.profiles add column if not exists lastfm_top_all text[];
-- And the past month's, for the twin of the week.
alter table app.profiles add column if not exists lastfm_month text[];
-- When Last.fm last showed a song as playing right now. Some apps, mostly for Apple Music, only send songs once they've
-- finished; for someone it hasn't shown one for in 14 days, the song they just finished is used instead.
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'app' and table_name = 'profiles' and column_name = 'lastfm_live_at') then
    alter table app.profiles add column lastfm_live_at bigint not null default 0;
    update app.profiles set lastfm_live_at = (extract(epoch from now()) * 1000)::bigint where lastfm_key is not null; -- it's showing one for them now
  end if;
end $$;
-- When the last play of their Last.fm song started, as far as it's been counted: one starting later is the song on repeat. 0: don't count.
alter table app.profiles add column if not exists lastfm_loop_at bigint not null default 0;
alter table app.profiles drop constraint if exists handle_shape;
alter table app.profiles add constraint handle_shape check (handle ~ '^[a-z0-9._]{2,28}$');
create unique index if not exists profiles_handle_unique on app.profiles (lower(handle));
create unique index if not exists profiles_auth_unique on app.profiles (auth_id) where auth_id is not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_auth_fkey') then
    alter table app.profiles add constraint profiles_auth_fkey foreign key (auth_id) references auth.users (id) on delete cascade;
  end if;
end $$;

create table if not exists app.tracks (
  id text primary key,
  source_id text not null,
  title text not null,
  artist text not null,
  album text not null default '',
  year integer,
  genre text not null default '',
  artwork_url text not null,
  preview_url text
);
create index if not exists tracks_by_artist on app.tracks (lower(artist));
-- A song's details come from whichever phone saves it first, so they could say anything. For Apple's songs,
-- lastfm-sync looks each id up and replaces them with Apple's own (checked_at), one store at a time (check_tries).
alter table app.tracks add column if not exists added_at bigint;
alter table app.tracks alter column added_at set default (extract(epoch from now()) * 1000)::bigint;
alter table app.tracks add column if not exists check_tries integer not null default 0;
alter table app.tracks add column if not exists checked_at bigint;
-- The Last.fm song ("artist|title") an Apple song was first matched to, so the next person playing it skips the Apple search.
alter table app.tracks add column if not exists lastfm_key text;
create index if not exists tracks_by_lastfm_key on app.tracks (lastfm_key) where lastfm_key is not null;
create index if not exists tracks_to_check on app.tracks (added_at desc nulls last) where checked_at is null;

-- Everything anyone has played or shared. area_id is null for private
-- listening: only rows with an area can ever show up in Nearby.
create table if not exists app.plays (
  id bigint generated always as identity primary key,
  user_id text not null references app.profiles (id) on delete cascade,
  track_id text not null references app.tracks (id),
  kind text not null check (kind in ('play', 'share')),
  note text,
  area_id text,
  started_at bigint not null,
  ended_at bigint
);
create index if not exists plays_by_area on app.plays (area_id, started_at);
create index if not exists plays_by_user on app.plays (user_id, started_at);
create index if not exists plays_by_time on app.plays (started_at);
-- Whether you were on air when you put it on. Rooms only show those, so going off air keeps your listening yours.
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'app' and table_name = 'plays' and column_name = 'on_air') then
    alter table app.plays add column on_air boolean not null default false;
    update app.plays set on_air = area_id is not null; -- the best record there is of plays from before this column
  end if;
end $$;

-- When people last changed area, so nobody can hop through every neighbourhood to find someone.
create table if not exists app.area_moves (
  user_id text not null references app.profiles (id) on delete cascade,
  moved_at bigint not null
);
create index if not exists area_moves_by_user on app.area_moves (user_id, moved_at);
-- Location moves and picked moves have separate limits (see set_area). Older rows count as picked, the stricter kind.
alter table app.area_moves add column if not exists source text not null default 'picked';

create table if not exists app.saves (
  user_id text not null references app.profiles (id) on delete cascade,
  track_id text not null references app.tracks (id),
  saved_at bigint not null,
  primary key (user_id, track_id)
);

create table if not exists app.requests (
  id bigint generated always as identity primary key,
  from_id text not null references app.profiles (id) on delete cascade,
  to_id text not null references app.profiles (id) on delete cascade,
  track_id text not null references app.tracks (id),
  note text,
  about_track_id text references app.tracks (id),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at bigint not null,
  answered_at bigint
);
-- Set when it answers something of theirs, and track_id is then the song they had there: 'post' or 'guestbook'.
alter table app.requests add column if not exists reply text;
create index if not exists requests_to on app.requests (to_id, status);
create index if not exists requests_from on app.requests (from_id, status);

create table if not exists app.messages (
  id bigint generated always as identity primary key,
  request_id bigint not null references app.requests (id) on delete cascade,
  from_id text not null references app.profiles (id) on delete cascade,
  body text,
  track_id text references app.tracks (id),
  created_at bigint not null
);
create index if not exists messages_by_chat on app.messages (request_id, created_at);
create index if not exists messages_by_sender on app.messages (from_id, created_at);
-- the message this one answers; if that one is unsent, this becomes an ordinary message
alter table app.messages add column if not exists reply_to bigint references app.messages (id) on delete set null;
create index if not exists messages_by_reply on app.messages (reply_to) where reply_to is not null;
-- the id the sender's phone gave it, so sending the same one again (the answer got lost) never makes a second copy
alter table app.messages add column if not exists client_id text;
create unique index if not exists messages_by_client_id on app.messages (from_id, client_id) where client_id is not null;

-- One emoji per person per message. Taking it back keeps the row (emoji null), so reacting again can't buzz twice.
create table if not exists app.message_reactions (
  message_id bigint not null references app.messages (id) on delete cascade,
  user_id text not null references app.profiles (id) on delete cascade,
  emoji text,
  created_at bigint not null,
  primary key (message_id, user_id)
);
create index if not exists message_reactions_by_user on app.message_reactions (user_id, created_at);

create table if not exists app.chat_reads (
  request_id bigint not null references app.requests (id) on delete cascade,
  user_id text not null references app.profiles (id) on delete cascade,
  read_at bigint not null,
  primary key (request_id, user_id)
);

-- Deleting a chat is one-sided: it empties the conversation for the person who
-- deleted it and leaves the other person's copy alone. Messages sent after
-- hidden_at show up again as a fresh conversation.
-- Songs that found each other: which match notifications went to whom, so
-- nobody hears about the same song twice in a day, or about more than three.
create table if not exists app.song_matches (
  user_id text not null references app.profiles (id) on delete cascade,
  track_id text not null,
  sent_at bigint not null
);
create index if not exists song_matches_by_user on app.song_matches (user_id, sent_at);

-- Where to send push notifications: one row per phone. A phone that changes
-- accounts takes its token with it, so a notification only ever goes to whoever
-- is logged in on that phone now.
create table if not exists app.push_tokens (
  token text primary key,
  user_id text not null references app.profiles (id) on delete cascade,
  updated_at bigint not null
);
create index if not exists push_tokens_by_user on app.push_tokens (user_id);

create table if not exists app.chat_hides (
  request_id bigint not null references app.requests (id) on delete cascade,
  user_id text not null references app.profiles (id) on delete cascade,
  hidden_at bigint not null,
  primary key (request_id, user_id)
);

-- Chats you've muted: messages still arrive, they just don't buzz. The other person isn't told.
create table if not exists app.chat_mutes (
  request_id bigint not null references app.requests (id) on delete cascade,
  user_id text not null references app.profiles (id) on delete cascade,
  primary key (request_id, user_id)
);

create table if not exists app.rooms (
  user_id text primary key references app.profiles (id) on delete cascade,
  doc jsonb not null,
  updated_at bigint not null
);

create table if not exists app.posts (
  id bigint generated always as identity primary key,
  user_id text not null references app.profiles (id) on delete cascade,
  track_id text not null references app.tracks (id),
  note text not null,
  city text not null,
  created_at bigint not null,
  seeded boolean not null default false
);
create index if not exists posts_by_city on app.posts (city, created_at);
create index if not exists posts_by_user on app.posts (user_id, created_at);
create index if not exists posts_by_time on app.posts (created_at desc, id desc);

-- Likes on city posts. Taking one back keeps the row (liked = false), so liking again can't buzz the author twice.
create table if not exists app.post_likes (
  post_id bigint not null references app.posts (id) on delete cascade,
  user_id text not null references app.profiles (id) on delete cascade,
  liked boolean not null default true,
  created_at bigint not null,
  primary key (post_id, user_id)
);
create index if not exists post_likes_by_user on app.post_likes (user_id);

create table if not exists app.threads (
  id bigint generated always as identity primary key,
  artist_key text not null,
  artist text not null,
  city text not null,
  user_id text not null references app.profiles (id) on delete cascade,
  title text not null,
  body text not null default '',
  created_at bigint not null,
  seeded boolean not null default false
);
create index if not exists threads_by_artist on app.threads (artist_key, city);

create table if not exists app.replies (
  id bigint generated always as identity primary key,
  thread_id bigint not null references app.threads (id) on delete cascade,
  user_id text not null references app.profiles (id) on delete cascade,
  body text not null default '',
  track_id text references app.tracks (id),
  created_at bigint not null,
  seeded boolean not null default false
);
create index if not exists replies_by_thread on app.replies (thread_id, created_at);
create index if not exists replies_by_user on app.replies (user_id, created_at);

-- The simulated neighbourhood: which residents are "around" which area and
-- until when, what they listen to, and what they send to people they notice.
create table if not exists app.presence (
  user_id text primary key references app.profiles (id) on delete cascade,
  area_id text not null,
  until bigint not null
);
create table if not exists app.tastes (
  user_id text not null references app.profiles (id) on delete cascade,
  track_id text not null references app.tracks (id),
  kind text not null check (kind in ('play', 'share')),
  note text,
  primary key (user_id, track_id, kind)
);
create table if not exists app.openers (
  user_id text primary key references app.profiles (id) on delete cascade,
  track_id text not null references app.tracks (id),
  note text not null,
  after_accept text not null
);
create table if not exists app.sim_state (
  area_id text primary key,
  ticked_at bigint not null
);

-- Safety. A block hides two people from each other everywhere, and nobody is
-- told. A report is a note for whoever runs this backend to read (Table Editor
-- → app → reports); it keeps a copy of what was reported, so it still makes
-- sense if the thing or the account is later deleted.
create table if not exists app.blocks (
  user_id text not null references app.profiles (id) on delete cascade,
  blocked_id text not null references app.profiles (id) on delete cascade,
  created_at bigint not null,
  primary key (user_id, blocked_id)
);
create index if not exists blocks_by_blocked on app.blocks (blocked_id);

-- Friends: one asks, the other says yes. One row for each pair, whoever asked. Never counted or listed to anyone else.
--   declined: the asker isn't told, so to them it still reads as sent.
--   withdrawn: the asker took it back. The row stays, so asking again can't buzz anyone a second time.
create table if not exists app.friends (
  from_id text not null references app.profiles (id) on delete cascade,
  to_id text not null references app.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  withdrawn boolean not null default false,
  created_at bigint not null,
  answered_at bigint,
  primary key (from_id, to_id),
  check (from_id <> to_id)
);
create unique index if not exists friends_by_pair on app.friends (least(from_id, to_id), greatest(from_id, to_id));
create index if not exists friends_by_to on app.friends (to_id);

-- Hand-me-downs: the artist picked for someone from a friend's listening, one a week. Kept so the pick stays put for the
-- week, and so the same artist is never handed to them twice.
create table if not exists app.hand_me_downs (
  user_id text not null references app.profiles (id) on delete cascade,
  artist text not null,                                  -- lower case
  friend_id text not null references app.profiles (id) on delete cascade,
  track_id text not null references app.tracks (id),
  because text not null,                                 -- an artist you both play
  picked_at bigint not null,
  primary key (user_id, artist)
);

create table if not exists app.reports (
  id bigint generated always as identity primary key,
  reporter_id text references app.profiles (id) on delete set null,
  about_id text not null,
  about_handle text not null,
  reason text not null,
  note text not null default '',
  context jsonb,
  created_at bigint not null,
  handled boolean not null default false
);

-- The waitlist on earshot.lol: people who want in before launch, the first pressing.
-- Kept only to invite them; deleted on request.
create table if not exists app.waitlist (
  email text primary key,          -- lowercased
  phone text not null check (phone in ('iphone', 'android')),
  area text,                       -- their neighbourhood, if they said
  joined_at bigint not null
);

-- People who signed up on earshot.lol/android to test the Android app. Kept only for the test; deleted when it's over, or on request.
create table if not exists app.testers (
  email text primary key,          -- the Google account on their phone, lowercased
  phone text not null,             -- the model, as they typed it
  country text not null,           -- two letters
  joined_at bigint not null
);

-- Invite-only: while it's on, a new account needs an invite code before it can go on air, send songs,
-- chat, post or sign guestbooks. Turning it on (app.set_invite_only) makes every account at that moment a member.
alter table app.profiles add column if not exists member boolean not null default false;
create table if not exists app.config (key text primary key, value jsonb not null);
insert into app.config (key, value) values ('invite_only', 'false') on conflict (key) do nothing;
create table if not exists app.invites (
  code text primary key,                                                     -- 8 characters, upper case
  owner_id text references app.profiles (id) on delete set null,            -- null: a founder code you made
  used_by text unique references app.profiles (id) on delete set null,
  created_at bigint not null,
  used_at bigint
);
create index if not exists invites_by_owner on app.invites (owner_id);
-- Wrong codes, so nobody can guess their way in.
create table if not exists app.invite_tries (user_id text not null references app.profiles (id) on delete cascade, tried_at bigint not null);

-- Brackets: a community bracket of songs, albums or artists, while nominations are open for the next one.
-- Songs compete; people never do. Made with app.make_bracket in the SQL editor (see the brackets section).
create table if not exists app.brackets (
  id bigserial primary key,
  title text not null,
  kind text not null check (kind in ('song', 'album', 'artist')),
  size integer not null check (size in (4, 8, 16, 32)), -- the most entries; fewer nominations make it smaller
  starts_at bigint not null,                             -- nominations close and round 1 opens
  round_ms bigint not null check (round_ms >= 60000),   -- how long each matchup is open; they play one at a time
  rounds integer,                                        -- set when it's built at starts_at
  champion bigint,                                       -- the winning entry, once the final closes
  created_at bigint not null
);
-- Only releases from these years, both included, or null for any. Not for artists: they don't have a year.
alter table app.brackets add column if not exists year_from integer check (year_from is null or kind <> 'artist');
alter table app.brackets add column if not exists year_to integer check (year_to >= year_from);
create table if not exists app.bracket_noms (
  id bigserial primary key,
  bracket_id bigint not null references app.brackets (id) on delete cascade,
  item_key text not null,                                -- the song or album id, or 'artist:<name>'
  track_id text not null references app.tracks (id),
  nominated_by text references app.profiles (id) on delete set null,
  created_at bigint not null,
  unique (bracket_id, item_key)
);
create table if not exists app.bracket_backers (
  nom_id bigint not null references app.bracket_noms (id) on delete cascade,
  user_id text not null references app.profiles (id) on delete cascade,
  primary key (nom_id, user_id)
);
create table if not exists app.bracket_entries (
  id bigserial primary key,
  bracket_id bigint not null references app.brackets (id) on delete cascade,
  seed integer not null,
  track_id text not null references app.tracks (id),
  unique (bracket_id, seed)
);
create table if not exists app.bracket_matchups (
  id bigserial primary key,
  bracket_id bigint not null references app.brackets (id) on delete cascade,
  round integer not null,
  slot integer not null,
  a bigint not null references app.bracket_entries (id) on delete cascade,
  b bigint not null references app.bracket_entries (id) on delete cascade,
  winner bigint references app.bracket_entries (id) on delete cascade,
  unique (bracket_id, round, slot)
);
create table if not exists app.bracket_votes (
  matchup_id bigint not null references app.bracket_matchups (id) on delete cascade,
  user_id text not null references app.profiles (id) on delete cascade,
  pick bigint not null references app.bracket_entries (id) on delete cascade,
  primary key (matchup_id, user_id)
);
-- Talk under a matchup: comments, and replies under a comment (one level deep).
create table if not exists app.bracket_talk (
  id bigint generated always as identity primary key,
  matchup_id bigint not null references app.bracket_matchups (id) on delete cascade,
  user_id text not null references app.profiles (id) on delete cascade,
  parent_id bigint references app.bracket_talk (id) on delete cascade,
  body text not null,
  created_at bigint not null
);
create index if not exists bracket_talk_by_matchup on app.bracket_talk (matchup_id, created_at);
create index if not exists bracket_talk_by_user on app.bracket_talk (user_id, created_at);
-- Talk about the nominations for a bracket that hasn't been drawn yet: the same comments, under the bracket instead.
alter table app.bracket_talk add column if not exists bracket_id bigint references app.brackets (id) on delete cascade;
alter table app.bracket_talk alter column matchup_id drop not null;
create index if not exists bracket_talk_by_bracket on app.bracket_talk (bracket_id, created_at) where bracket_id is not null;
-- Comments under a city post: the same comments and replies again, under the post. They go when the post does.
alter table app.bracket_talk add column if not exists post_id bigint references app.posts (id) on delete cascade;
create index if not exists bracket_talk_by_post on app.bracket_talk (post_id, created_at) where post_id is not null;
-- Talk under a guestbook entry: the room's owner and whoever signed it, for anyone who can see the room to read.
-- An entry is one signer in one room, so it's those two. Signing again, or taking it back, clears it.
alter table app.bracket_talk add column if not exists guest_room text references app.profiles (id) on delete cascade;
alter table app.bracket_talk add column if not exists guest_signer text references app.profiles (id) on delete cascade;
-- Tapes: a playlist somebody made, with its cover if there is one, or (asking) somebody after one. Anyone anywhere sees them.
create table if not exists app.tapes (
  id bigint generated always as identity primary key,
  user_id text not null references app.profiles (id) on delete cascade,
  asking boolean not null,
  title text not null,
  note text not null,
  link text,
  created_at bigint not null,
  cover text,
  constraint tapes_link check (asking = (link is null))
);
create index if not exists tapes_by_time on app.tapes (created_at desc, id desc);
create index if not exists tapes_by_user on app.tapes (user_id, created_at);
-- As for post_likes: taking one back keeps the row.
create table if not exists app.tape_likes (
  tape_id bigint not null references app.tapes (id) on delete cascade,
  user_id text not null references app.profiles (id) on delete cascade,
  liked boolean not null default true,
  created_at bigint not null,
  primary key (tape_id, user_id)
);
create index if not exists tape_likes_by_user on app.tape_likes (user_id);
-- Replies under a tape: the same comments once more. These can carry a song, with or without words.
alter table app.bracket_talk add column if not exists tape_id bigint references app.tapes (id) on delete cascade;
alter table app.bracket_talk add column if not exists track_id text references app.tracks (id);
create index if not exists bracket_talk_by_tape on app.bracket_talk (tape_id, created_at) where tape_id is not null;
alter table app.bracket_talk drop constraint if exists bracket_talk_under_one;
alter table app.bracket_talk add constraint bracket_talk_under_one check (num_nonnulls(matchup_id, bracket_id, post_id, guest_room, tape_id) = 1);
alter table app.bracket_talk drop constraint if exists bracket_talk_guest_pair;
alter table app.bracket_talk add constraint bracket_talk_guest_pair check ((guest_room is null) = (guest_signer is null));
create index if not exists bracket_talk_by_guest on app.bracket_talk (guest_room, guest_signer, created_at) where guest_room is not null;

-- Each person's artists, ready to compare for taste twins: working them out for everyone each time someone looks is too slow.
-- lately: the past month on Last.fm, or the past year if that's thin, or what they show in earshot. ever: all-time, Last.fm only.
create table if not exists app.twin_tastes (
  user_id text primary key references app.profiles (id) on delete cascade,
  lately text[] not null,
  ever text[] not null,
  monthly boolean not null, -- lately really is the past month
  made_at bigint not null
);
-- Who somebody's twin is. week: the Monday it's for (0 for the one for life). around: the closest who can be shown, when
-- the twin can't. A twin who deletes their account leaves a gap, so nobody gets a second go that week.
create table if not exists app.twins (
  user_id text not null references app.profiles (id) on delete cascade,
  kind text not null check (kind in ('week', 'life')),
  week bigint not null,
  twin_id text references app.profiles (id) on delete set null,
  percent integer not null,
  around_id text references app.profiles (id) on delete set null,
  around_percent integer,
  made_at bigint not null,
  primary key (user_id, kind, week)
);
create index if not exists twins_by_twin on app.twins (twin_id, kind, week);
create index if not exists twins_by_around on app.twins (around_id, kind, week);

do $$
declare t text;
begin
  foreach t in array array['profiles','tracks','plays','saves','requests','messages','chat_reads','rooms','posts','threads','replies','presence','tastes','openers','sim_state','blocks','reports','chat_hides','push_tokens','song_matches','area_moves','waitlist','chat_mutes','config','invites','invite_tries','brackets','bracket_noms','bracket_backers','bracket_entries','bracket_matchups','bracket_votes','bracket_talk','post_likes','message_reactions','friends','hand_me_downs','twin_tastes','twins','testers','tapes','tape_likes']
  loop
    execute format('alter table app.%I enable row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- private helpers (schema "app": not callable from outside)
-- ---------------------------------------------------------------------------

create or replace function app.now_ms() returns bigint
language sql volatile as $$ select (extract(epoch from clock_timestamp()) * 1000)::bigint $$;

-- Who is calling, as a profile id. Null if nobody is logged in.
create or replace function app.me() returns text
language sql stable security definer set search_path = '' as $$
  select id from app.profiles where auth_id = (select auth.uid())
$$;

create or replace function app.need_me() returns text
language plpgsql stable security definer set search_path = '' as $$
declare v text := app.me();
begin
  if v is null then raise exception 'not-signed-in'; end if;
  return v;
end $$;

-- Whether either of two people has blocked the other.
create or replace function app.blocked(a text, b text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from app.blocks where (user_id = a and blocked_id = b) or (user_id = b and blocked_id = a))
$$;

-- Whether a has blocked b (one direction).
create or replace function app.i_blocked(a text, b text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from app.blocks where user_id = a and blocked_id = b)
$$;

-- Tear someone's signature out of a guestbook (owner null: out of every guestbook).
create or replace function app.unsign(owner text, signer text) returns void
language sql set search_path = '' as $$
  update app.rooms as r set doc = jsonb_set(r.doc, '{sections}', (
    select coalesce(jsonb_agg(
      case when s.value ->> 'kind' = 'guestbook' then jsonb_set(s.value, '{entries}', (
        select coalesce(jsonb_agg(e.value), '[]'::jsonb)
        from jsonb_array_elements(coalesce(s.value -> 'entries', '[]'::jsonb)) e
        where e.value ->> 'fromId' is distinct from signer))
      else s.value end order by s.ord), '[]'::jsonb)
    from jsonb_array_elements(r.doc -> 'sections') with ordinality s(value, ord)))
  where (owner is null or r.user_id = owner) and r.user_id <> signer and r.doc::text like '%' || signer || '%'
$$;

create or replace function app.person_json(p app.profiles) returns jsonb
language sql immutable as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'handle', p.handle, 'badge', p.badge, 'badgeColor', p.badge_color,
    'tagline', p.tagline, 'bio', p.bio, 'homeCity', p.home_city, 'seeded', p.seeded)
$$;

create or replace function app.person_by_id(pid text) returns jsonb
language sql stable set search_path = '' as $$
  select app.person_json(p) from app.profiles p where p.id = pid
$$;

create or replace function app.track_json(t app.tracks) returns jsonb
language sql immutable as $$
  select jsonb_build_object(
    'id', t.id, 'sourceId', t.source_id, 'title', t.title, 'artist', t.artist, 'album', t.album,
    'year', t.year, 'genre', t.genre, 'artworkUrl', t.artwork_url, 'previewUrl', t.preview_url)
$$;

create or replace function app.track_by_id(tid text) returns jsonb
language sql stable set search_path = '' as $$
  select app.track_json(t) from app.tracks t where t.id = tid
$$;

-- Remember a track the app has sent. The first copy wins, so nobody can
-- overwrite the details of a song everyone else is already using.
--
-- The app sends a song's details, so they can't be trusted: artwork and previews
-- must come from the services earshot actually uses, over https. Otherwise anyone
-- could store a real song with their own picture or audio for everyone to load.
-- shortcut: titles and artists are still taken on trust from whoever sends a song first; checking them against Apple's catalogue would need the server to look each one up
create or replace function app.trusted_artwork(u text) returns boolean
language sql immutable set search_path = '' as $$
  select u ~ '^https://[a-z0-9.-]+\.mzstatic\.com/' or u ~ '^https://lastfm(-img)?\.freetls\.fastly\.net/' or u ~ '^https://i\.scdn\.co/'
$$;
create or replace function app.trusted_preview(u text) returns boolean
language sql immutable set search_path = '' as $$
  select u is null or u ~ '^https://[a-z0-9.-]+\.itunes\.apple\.com/' or u ~ '^https://[a-z0-9.-]+\.mzstatic\.com/'
$$;

-- Whether a 'lastfm:artist|title' id is made from this artist and title, the way the app makes it (lowercase,
-- punctuation and spaces squashed). Compared on a-z, 0-9 and | alone, so a letter one side lowercases differently can't
-- turn away a real song. Ids over 120 characters were cut short, so only their start has to match.
-- shortcut: letters outside a-z aren't compared, so a tampered app could misname a song in another alphabet that Apple
-- doesn't have; compare those too if it's abused.
create or replace function app.lastfm_id_fits(tid text, artist text, title text) returns boolean
language sql immutable set search_path = '' as $$
  select case when length(tid) > 120 then starts_with(x.made, x.given) else x.made = x.given end
  from (select regexp_replace(lower(coalesce(artist, '') || '|' || coalesce(title, '')), '[^a-z0-9|]+', '', 'g') as made,
               regexp_replace(substr(left(tid, 120), 8), '[^a-z0-9|]+', '', 'g') as given) x
$$;

create or replace function app.put_track(j jsonb) returns text
language plpgsql set search_path = '' as $$
declare tid text := j ->> 'id';
begin
  if tid is null or coalesce(j ->> 'title', '') = '' or coalesce(j ->> 'artist', '') = '' or coalesce(j ->> 'artworkUrl', '') = '' then
    raise exception 'bad-track';
  end if;
  if not app.trusted_artwork(j ->> 'artworkUrl') or not app.trusted_preview(nullif(j ->> 'previewUrl', '')) then
    raise exception 'bad-track';
  end if;
  -- A Last.fm-only song's id is its artist and title, so a new one has to match them. (Apple's are checked
  -- against Apple afterwards; see tracks_checked.)
  -- shortcut: a 'spotify:' id isn't checked at all, which is fine while Spotify is switched off in the app; check it
  -- against Spotify before switching it on.
  if tid like 'lastfm:%' and not exists (select 1 from app.tracks where id = left(tid, 120))
     and not app.lastfm_id_fits(tid, j ->> 'artist', j ->> 'title') then
    raise exception 'bad-track';
  end if;
  insert into app.tracks (id, source_id, title, artist, album, year, genre, artwork_url, preview_url)
  values (
    left(tid, 120), left(coalesce(j ->> 'sourceId', tid), 120), left(j ->> 'title', 300), left(j ->> 'artist', 300),
    left(coalesce(j ->> 'album', ''), 300), nullif(j ->> 'year', '')::integer, left(coalesce(j ->> 'genre', ''), 80),
    left(j ->> 'artworkUrl', 600), left(nullif(j ->> 'previewUrl', ''), 600))
  on conflict (id) do nothing;
  return left(tid, 120);
end $$;

-- Where things stand between two people. A song you sent that was quietly
-- declined still reads as 'sent': nobody is ever told about a no.
create or replace function app.link_json(v text, other text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare rid bigint;
begin
  if v is null or other is null or v = other then return jsonb_build_object('kind', 'none'); end if;
  select id into rid from app.requests
    where status = 'accepted' and ((from_id = v and to_id = other) or (from_id = other and to_id = v))
    order by id desc limit 1;
  if rid is not null then return jsonb_build_object('kind', 'chat', 'id', rid::text); end if;
  select id into rid from app.requests where status = 'pending' and from_id = other and to_id = v order by id desc limit 1;
  if rid is not null then return jsonb_build_object('kind', 'incoming', 'id', rid::text); end if;
  select id into rid from app.requests where from_id = v and to_id = other order by id desc limit 1;
  if rid is not null then return jsonb_build_object('kind', 'sent', 'id', rid::text); end if;
  return jsonb_build_object('kind', 'none');
end $$;

create or replace function app.request_json(r app.requests) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id::text, 'from', app.person_by_id(r.from_id), 'to', app.person_by_id(r.to_id),
    'track', app.track_by_id(r.track_id), 'note', r.note, 'about', app.track_by_id(r.about_track_id), 'reply', r.reply, 'sentAt', r.created_at)
$$;

-- Add a request, noting what the recipient had on (and was sharing) at the time.
drop function if exists app.insert_request(text, text, text, text, bigint);
create or replace function app.insert_request(p_from text, p_to text, p_track text, p_note text, at bigint, p_reply text default null) returns bigint
language plpgsql set search_path = '' as $$
declare about text; rid bigint;
begin
  select p.track_id into about from app.plays p
    where p.user_id = p_to and p.area_id is not null and p.started_at > at - 7200000
    order by p.started_at desc, p.id desc limit 1;
  insert into app.requests (from_id, to_id, track_id, note, about_track_id, created_at, reply)
  values (p_from, p_to, p_track, p_note, about, at, p_reply) returning id into rid;
  return rid;
end $$;

create or replace function app.scope_cities(scope text) returns text[]
language sql immutable as $$
  select case when scope = 'GTA'
    then array['Toronto', 'Vaughan', 'Mississauga', 'Brampton', 'Markham', 'Richmond Hill', 'Oakville']
    else array[scope] end
$$;

-- Home cities. The seven GTA cities keep their bare names; everywhere else is "City, Region" ("Austin, Texas").
-- The regions: Canada's provinces and territories, the US states and DC, then the rest of the world in the order of
-- WORLD in src/data/world.ts (in local spellings: 'Bayern', 'Wien'). Keep in step with REGIONS in src/data/places.ts;
-- a test checks the names, their order and their countries (app.region_countries) against it.
create or replace function app.regions() returns text[]
language sql immutable as $$
  select array['Ontario','Quebec','British Columbia','Alberta','Manitoba','Saskatchewan','Nova Scotia','New Brunswick',
    'Newfoundland and Labrador','Prince Edward Island','Yukon','Northwest Territories','Nunavut',
    'Alabama','Alaska','Arizona','Arkansas','California','Colorado','Connecticut','Delaware','District of Columbia','Florida',
    'Georgia','Hawaii','Idaho','Illinois','Indiana','Iowa','Kansas','Kentucky','Louisiana','Maine','Maryland','Massachusetts',
    'Michigan','Minnesota','Mississippi','Missouri','Montana','Nebraska','Nevada','New Hampshire','New Jersey','New Mexico',
    'New York','North Carolina','North Dakota','Ohio','Oklahoma','Oregon','Pennsylvania','Rhode Island','South Carolina',
    'South Dakota','Tennessee','Texas','Utah','Vermont','Virginia','Washington','West Virginia','Wisconsin','Wyoming',
    'England','Scotland','Wales','Northern Ireland',
    'Carlow','Cavan','Clare','Cork','Donegal','Dublin','Galway','Kerry','Kildare','Kilkenny','Laois','Leitrim','Limerick','Longford','Louth','Mayo','Meath','Monaghan','Offaly','Roscommon','Sligo','Tipperary','Waterford','Westmeath','Wexford','Wicklow',
    'New South Wales','Victoria','Queensland','Western Australia','South Australia','Tasmania','Australian Capital Territory','Northern Territory',
    'Northland','Auckland','Waikato','Bay of Plenty','Gisborne','Hawke''s Bay','Taranaki','Manawatū-Whanganui','Wellington','Tasman','Nelson','Marlborough','West Coast','Canterbury','Otago','Southland',
    'Singapore',
    'Abu Dhabi','Dubai','Sharjah','Ajman','Umm Al Quwain','Ras Al Khaimah','Fujairah',
    'Baden-Württemberg','Bayern','Berlin','Brandenburg','Bremen','Hamburg','Hessen','Mecklenburg-Vorpommern','Niedersachsen','Nordrhein-Westfalen','Rheinland-Pfalz','Saarland','Sachsen','Sachsen-Anhalt','Schleswig-Holstein','Thüringen',
    'Auvergne-Rhône-Alpes','Bourgogne-Franche-Comté','Bretagne','Centre-Val de Loire','Corse','Grand Est','Hauts-de-France','Île-de-France','Normandie','Nouvelle-Aquitaine','Occitanie','Pays de la Loire','Provence-Alpes-Côte d''Azur',
    'Andalucía','Aragón','Asturias','Islas Baleares','Canarias','Cantabria','Castilla y León','Castilla-La Mancha','Cataluña','Comunidad Valenciana','Extremadura','Galicia','Comunidad de Madrid','Región de Murcia','Navarra','País Vasco','La Rioja','Ceuta','Melilla',
    'Aveiro','Beja','Braga','Bragança','Castelo Branco','Coimbra','Évora','Faro','Guarda','Leiria','Lisboa','Portalegre','Porto','Santarém','Setúbal','Viana do Castelo','Vila Real','Viseu','Açores','Madeira',
    'Burgenland','Kärnten','Niederösterreich','Oberösterreich','Salzburg','Steiermark','Tirol','Vorarlberg','Wien',
    'Oslo','Akershus','Østfold','Buskerud','Innlandet','Vestfold','Telemark','Agder','Rogaland','Vestland','Møre og Romsdal','Trøndelag','Nordland','Troms','Finnmark',
    'Dolnośląskie','Kujawsko-Pomorskie','Lubelskie','Lubuskie','Łódzkie','Małopolskie','Mazowieckie','Opolskie','Podkarpackie','Podlaskie','Pomorskie','Śląskie','Świętokrzyskie','Warmińsko-Mazurskie','Wielkopolskie','Zachodniopomorskie',
    'Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal','Andaman and Nicobar Islands','Chandigarh','Dadra and Nagar Haveli and Daman and Diu','Delhi','Jammu and Kashmir','Ladakh','Lakshadweep','Puducherry',
    'Punjab (Pakistan)','Sindh','Khyber Pakhtunkhwa','Balochistan','Islamabad Capital Territory','Gilgit-Baltistan','Azad Jammu and Kashmir',
    'Metro Manila','Cordillera Administrative Region','Ilocos Region','Cagayan Valley','Central Luzon','Calabarzon','Mimaropa','Bicol Region','Western Visayas','Negros Island Region','Central Visayas','Eastern Visayas','Zamboanga Peninsula','Northern Mindanao','Davao Region','Soccsksargen','Caraga','Bangsamoro',
    'Drenthe','Flevoland','Friesland','Gelderland','Groningen','Limburg','Noord-Brabant','Noord-Holland','Overijssel','Utrecht','Zeeland','Zuid-Holland',
    'Stockholm','Uppsala','Södermanland','Östergötland','Jönköping','Kronoberg','Kalmar','Gotland','Blekinge','Skåne','Halland','Västra Götaland','Värmland','Örebro','Västmanland','Dalarna','Gävleborg','Västernorrland','Jämtland','Västerbotten','Norrbotten',
    'Hovedstaden','Sjælland','Syddanmark','Midtjylland','Nordjylland',
    'Uusimaa','Varsinais-Suomi','Satakunta','Kanta-Häme','Pirkanmaa','Päijät-Häme','Kymenlaakso','Etelä-Karjala','Etelä-Savo','Pohjois-Savo','Pohjois-Karjala','Keski-Suomi','Etelä-Pohjanmaa','Pohjanmaa','Keski-Pohjanmaa','Pohjois-Pohjanmaa','Kainuu','Lappi','Ahvenanmaa',
    'Johor','Kedah','Kelantan','Melaka','Negeri Sembilan','Pahang','Penang','Perak','Perlis','Selangor','Terengganu','Sabah','Sarawak','Kuala Lumpur','Labuan','Putrajaya',
    'Acre','Alagoas','Amapá','Amazonas','Bahia','Ceará','Distrito Federal','Espírito Santo','Goiás','Maranhão','Mato Grosso','Mato Grosso do Sul',
    'Minas Gerais','Pará','Paraíba','Paraná','Pernambuco','Piauí','Rio de Janeiro','Rio Grande do Norte','Rio Grande do Sul','Rondônia','Roraima',
    'Santa Catarina','São Paulo','Sergipe','Tocantins',
    'Amazonas (Colombia)','Antioquia','Arauca','Atlántico','Bogotá','Bolívar','Boyacá','Caldas','Caquetá','Casanare','Cauca','Cesar','Chocó','Córdoba','Cundinamarca','Guainía','Guaviare',
    'Huila','La Guajira','Magdalena','Meta','Nariño','Norte de Santander','Putumayo','Quindío','Risaralda','San Andrés y Providencia','Santander','Sucre','Tolima','Valle del Cauca','Vaupés','Vichada',
    'Aguascalientes','Baja California','Baja California Sur','Campeche','Chiapas','Chihuahua','Ciudad de México','Coahuila','Colima','Durango','Estado de México','Guanajuato','Guerrero','Hidalgo','Jalisco','Michoacán',
    'Morelos','Nayarit','Nuevo León','Oaxaca','Puebla','Querétaro','Quintana Roo','San Luis Potosí','Sinaloa','Sonora','Tabasco','Tamaulipas','Tlaxcala','Veracruz','Yucatán','Zacatecas',
    'Abruzzo','Basilicata','Calabria','Campania','Emilia-Romagna','Friuli-Venezia Giulia','Lazio','Liguria','Lombardia','Marche','Molise','Piemonte','Puglia','Sardegna','Sicilia','Toscana','Trentino-Alto Adige','Umbria','Valle d''Aosta','Veneto',
    'Vlaanderen','Wallonie','Brussels',
    'Zürich','Bern','Luzern','Uri','Schwyz','Obwalden','Nidwalden','Glarus','Zug','Fribourg','Solothurn','Basel-Stadt','Basel-Landschaft','Schaffhausen','Appenzell Ausserrhoden','Appenzell Innerrhoden','St. Gallen','Graubünden','Aargau','Thurgau','Ticino','Vaud','Valais','Neuchâtel','Genève','Jura',
    'Praha','Středočeský kraj','Jihočeský kraj','Plzeňský kraj','Karlovarský kraj','Ústecký kraj','Liberecký kraj','Královéhradecký kraj','Pardubický kraj','Vysočina','Jihomoravský kraj','Olomoucký kraj','Zlínský kraj','Moravskoslezský kraj',
    'Alba','Arad','Argeș','Bacău','Bihor','Bistrița-Năsăud','Botoșani','Brașov','Brăila','București','Buzău','Caraș-Severin','Călărași','Cluj','Constanța','Covasna','Dâmbovița','Dolj','Galați','Giurgiu','Gorj','Harghita','Hunedoara','Ialomița','Iași','Ilfov','Maramureș','Mehedinți','Mureș','Neamț','Olt','Prahova','Satu Mare','Sălaj','Sibiu','Suceava','Teleorman','Timiș','Tulcea','Vaslui','Vâlcea','Vrancea',
    'Ciudad de Buenos Aires','Buenos Aires','Catamarca','Chaco','Chubut','Córdoba (Argentina)','Corrientes','Entre Ríos','Formosa','Jujuy','La Pampa','La Rioja (Argentina)','Mendoza','Misiones','Neuquén','Río Negro','Salta','San Juan','San Luis','Santa Cruz','Santa Fe','Santiago del Estero','Tierra del Fuego','Tucumán',
    'Arica y Parinacota','Tarapacá','Antofagasta','Atacama','Coquimbo','Valparaíso','Región Metropolitana','O''Higgins','Maule','Ñuble','Biobío','La Araucanía','Los Ríos','Los Lagos','Aysén','Magallanes',
    'Amazonas (Perú)','Áncash','Apurímac','Arequipa','Ayacucho','Cajamarca','Callao','Cusco','Huancavelica','Huánuco','Ica','Junín','La Libertad','Lambayeque','Lima','Loreto','Madre de Dios','Moquegua','Pasco','Piura','Puno','San Martín','Tacna','Tumbes','Ucayali',
    'Attica','Central Greece','Central Macedonia','Crete','Eastern Macedonia and Thrace','Epirus','Ionian Islands','North Aegean','Peloponnese','South Aegean','Thessaly','Western Greece','Western Macedonia']
$$;

-- The country of each region in app.regions(), position for position.
create or replace function app.region_countries() returns text[]
language sql immutable as $$
  select array_fill('CA'::text, array[13]) || array_fill('US'::text, array[51]) || array_fill('GB'::text, array[4])
    || array_fill('IE'::text, array[26]) || array_fill('AU'::text, array[8]) || array_fill('NZ'::text, array[16])
    || array_fill('SG'::text, array[1]) || array_fill('AE'::text, array[7]) || array_fill('DE'::text, array[16])
    || array_fill('FR'::text, array[13]) || array_fill('ES'::text, array[19]) || array_fill('PT'::text, array[20])
    || array_fill('AT'::text, array[9]) || array_fill('NO'::text, array[15]) || array_fill('PL'::text, array[16]) || array_fill('IN'::text, array[36])
    || array_fill('PK'::text, array[7])
    || array_fill('PH'::text, array[18]) || array_fill('NL'::text, array[12]) || array_fill('SE'::text, array[21]) || array_fill('DK'::text, array[5]) || array_fill('FI'::text, array[19]) || array_fill('MY'::text, array[16]) || array_fill('BR'::text, array[27]) || array_fill('CO'::text, array[33]) || array_fill('MX'::text, array[32]) || array_fill('IT'::text, array[20])
    || array_fill('BE'::text, array[3]) || array_fill('CH'::text, array[26]) || array_fill('CZ'::text, array[14]) || array_fill('RO'::text, array[42]) || array_fill('AR'::text, array[24]) || array_fill('CL'::text, array[16]) || array_fill('PE'::text, array[25]) || array_fill('GR'::text, array[13])
$$;

-- "Texas" from "Austin, Texas"; the GTA cities are in Ontario.
create or replace function app.city_region(city text) returns text
language sql immutable as $$
  select case when city = any(app.scope_cities('GTA')) then 'Ontario' else substring(city from ', ([^,]+)$') end
$$;

-- A home city someone may pick: a GTA city, or "City, Region" with a region we know.
create or replace function app.good_home(city text) returns boolean
language sql immutable as $$
  select coalesce(city = any(app.scope_cities('GTA'))
    or (length(city) <= 80 and city ~ '^[^,]+, [^,]+$' and app.city_region(city) = any(app.regions())), false)
$$;

-- A whole-country board's country ('Canada' → 'CA'), or null for anything else. Singapore has none: its one
-- region's board is already all of it. Keep in step with countryOf in src/data/places.ts; a test checks.
create or replace function app.country_code(scope text) returns text
language sql immutable as $$
  select case scope when 'Canada' then 'CA' when 'United States' then 'US' when 'United Kingdom' then 'GB'
    when 'Ireland' then 'IE' when 'Australia' then 'AU' when 'New Zealand' then 'NZ' when 'United Arab Emirates' then 'AE'
    when 'Germany' then 'DE' when 'France' then 'FR' when 'Spain' then 'ES' when 'Portugal' then 'PT'
    when 'Austria' then 'AT' when 'Norway' then 'NO' when 'Poland' then 'PL' when 'India' then 'IN' when 'Pakistan' then 'PK'
    when 'Philippines' then 'PH' when 'Netherlands' then 'NL' when 'Sweden' then 'SE' when 'Denmark' then 'DK' when 'Finland' then 'FI' when 'Malaysia' then 'MY' when 'Brazil' then 'BR' when 'Colombia' then 'CO' when 'Mexico' then 'MX' when 'Italy' then 'IT'
    when 'Belgium' then 'BE' when 'Switzerland' then 'CH' when 'Czechia' then 'CZ' when 'Romania' then 'RO' when 'Argentina' then 'AR' when 'Chile' then 'CL' when 'Peru' then 'PE' when 'Greece' then 'GR' end
$$;

-- Whether a city's posts and threads belong on a board: the GTA's, a whole state or province's, a whole country's,
-- one city's, or everywhere.
create or replace function app.in_scope(city text, scope text) returns boolean
language sql immutable as $$
  select case when scope = 'World' then true
              when scope = 'GTA' then city = any(app.scope_cities('GTA'))
              when scope = any(app.regions()) then app.city_region(city) = scope
              when app.country_code(scope) is not null
                then (app.region_countries())[array_position(app.regions(), app.city_region(city))] = app.country_code(scope)
              else city = scope end
$$;

-- The country a home city is in ('CA', 'US', 'GB'…), from its region. Anything unknown counts as the US, as before.
create or replace function app.city_country(city text) returns text
language sql immutable as $$
  select coalesce((app.region_countries())[array_position(app.regions(), app.city_region(city))], 'US')
$$;

-- The wider board above a home city: the GTA for its cities, otherwise the state or province.
create or replace function app.wider(city text) returns text
language sql immutable as $$
  select case when city = any(app.scope_cities('GTA')) then 'GTA' else app.city_region(city) end
$$;

-- What a new account's room starts as: the house look and empty furniture.
-- (Kept identical to starterRoom() in the app; a test checks they match.)
create or replace function app.starter_room(pid text) returns jsonb
language sql immutable as $$
  select jsonb_set(
    $json${"personId":"","theme":{"paper":"#EFE6D2","card":"#F9F3E5","ink":"#1F2A6B","accent":"#F0502F","highlight":"#FFD23F","texture":"grain","displayFont":"poster","wall":"grid","layout":"loose"},"sections":[{"kind":"intro","title":"three songs, if we’ve never met","songs":[]},{"kind":"pinned","title":"the pinned record","trackId":null,"note":""},{"kind":"wall","title":"the wall","trackIds":[]},{"kind":"recent","title":"recently played","visibility":"shown","trackIds":[]},{"kind":"guestbook","title":"guestbook","entries":[]}]}$json$::jsonb,
    '{personId}', to_jsonb(pid))
$$;

-- How long a track "lasts" for a simulated resident: 2.5 to 4.5 minutes, fixed per track.
create or replace function app.track_length(tid text) returns bigint
language sql immutable as $$ select 150000 + (abs(hashtext(tid)) % 120000)::bigint $$;

-- ---------------------------------------------------------------------------
-- accounts
-- ---------------------------------------------------------------------------

-- A free handle based on what someone asked for (or their email), for sign-ins
-- that arrive without one.
create or replace function app.free_handle(wanted text) returns text
language plpgsql set search_path = '' as $$
declare base text; candidate text; n integer := 0;
begin
  base := regexp_replace(regexp_replace(lower(coalesce(wanted, '')), '[^a-z0-9._]+', '.', 'g'), '^\.+|\.+$', '', 'g');
  if length(base) < 2 then base := 'listener'; end if;
  base := left(base, 22);
  candidate := base;
  while exists (select 1 from app.profiles where lower(handle) = candidate) loop
    n := n + 1;
    candidate := base || n::text;
  end loop;
  return candidate;
end $$;

-- A badge colour is six hex digits after a #, nothing else: other people's phones draw it.
create or replace function app.is_colour(c text) returns boolean
language sql immutable set search_path = '' as $$ select coalesce(c ~ '^#[0-9A-Fa-f]{6}$', false) $$;

-- Signed up but never typed the emailed code, so nobody has ever been in this account.
create or replace function app.unconfirmed(p_auth uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u where u.id = p_auth and u.email_confirmed_at is null and u.last_sign_in_at is null)
$$;
revoke execute on function app.unconfirmed(uuid) from public, anon, authenticated;

-- Clear those out after a day (codes last an hour). Their profile goes with them.
create or replace function app.drop_unconfirmed() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users u using app.profiles p
  where p.auth_id = u.id and not p.seeded and u.created_at < now() - interval '1 day' and app.unconfirmed(u.id)
$$;
revoke execute on function app.drop_unconfirmed() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('drop-unconfirmed', '23 * * * *', 'select app.drop_unconfirmed()');
  end if;
end $$;

-- When someone signs up (by email or with Google), make their profile.
-- Email sign-ups send a handle and badge with them. Google sign-ups don't, so
-- they get a placeholder and are asked to finish their profile in the app.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  wanted text := lower(nullif(meta ->> 'handle', ''));
  display text := coalesce(nullif(meta ->> 'name', ''), nullif(meta ->> 'full_name', ''), split_part(coalesce(new.email, 'listener'), '@', 1));
begin
  -- a sign-up stuck at the code (often the same person's, with a mistyped email) doesn't get to keep the handle
  update app.profiles set handle = app.free_handle(wanted) where lower(handle) = wanted and app.unconfirmed(auth_id);
  insert into app.profiles (id, auth_id, handle, name, badge, badge_color, home_city, onboarded)
  values (
    new.id::text,
    new.id,
    case when wanted is not null then wanted else app.free_handle(split_part(coalesce(new.email, 'listener'), '@', 1)) end,
    left(display, 40),
    coalesce(nullif(upper(left(meta ->> 'badge', 2)), ''), upper(left(display, 2)), '?'),
    -- sign-up details come straight from the person signing up, so they get the same checks as editing does
    case when app.is_colour(meta ->> 'badge_color') then meta ->> 'badge_color' else '#F7A6BF' end,
    case when app.good_home(meta ->> 'home_city') then meta ->> 'home_city' else 'Toronto' end,
    wanted is not null
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Lets the sign-up screen say "that handle's taken" before sending an email.
create or replace function public.handle_available(wanted text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from app.profiles where lower(handle) = lower(trim(wanted)) and not app.unconfirmed(auth_id));
$$;

-- The waitlist closed when earshot opened to everyone. The emails already on it stay in app.waitlist.
drop function if exists public.join_waitlist(text, text, text);

-- Sign up to test the Android app, from earshot.lol/android, without an account. Signing up twice is fine and changes
-- nothing, and it never says whether an email was already there.
create or replace function public.join_testers(p_email text, p_phone text, p_country text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare e text := lower(trim(p_email)); m text := trim(p_phone); n bigint := app.now_ms();
begin
  if e is null or length(e) > 254 or e !~ '^[^@[:space:],;]+@[^@[:space:],;]+\.[^@[:space:],;]+$' then raise exception 'bad-email'; end if;
  if m is null or length(m) not between 2 and 60 then raise exception 'bad-phone'; end if;
  if p_country is null or p_country !~ '^[A-Z]{2}$' then raise exception 'bad-country'; end if;
  -- a bot filling the list: cap the pace and the size, both far above what real people do
  if (select count(*) from app.testers where joined_at > n - 60000) >= 60 then raise exception 'busy'; end if;
  if (select count(*) from app.testers) >= 5000 then raise exception 'testers-full'; end if;
  insert into app.testers (email, phone, country, joined_at) values (e, m, p_country, n) on conflict (email) do nothing;
end $$;

create or replace function public.get_session() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p app.profiles; np jsonb;
begin
  select * into p from app.profiles where id = app.me();
  if not found then
    return jsonb_build_object('me', null, 'sharing', false, 'areaId', null, 'areaSource', null, 'nowPlaying', null, 'needsProfile', false);
  end if;
  select jsonb_build_object('track', app.track_json(t), 'note', pl.note, 'since', pl.started_at) into np
    from app.plays pl join app.tracks t on t.id = pl.track_id
    where pl.user_id = p.id and pl.ended_at is null
    order by pl.started_at desc, pl.id desc limit 1;
  return jsonb_build_object(
    'me', app.person_json(p), 'sharing', p.sharing, 'areaId', p.area_id, 'areaSource', p.area_source,
    'nowPlaying', np, 'needsProfile', not p.onboarded, 'songMatches', p.song_matches,
    'notify', jsonb_build_object('songs', p.notify_songs, 'messages', p.notify_messages, 'guestbook', p.notify_guestbook, 'brackets', p.notify_brackets, 'likes', p.notify_likes, 'friends', p.notify_friends, 'jams', p.notify_jams),
    'findable', p.findable, 'hoppable', p.hoppable, 'twinnable', p.twinnable,
    'member', app.is_member(p.id));
end $$;

-- Let earshot.lol/@yourhandle open your room (or stop it).
create or replace function public.set_findable(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  update app.profiles set findable = coalesce(p_on, false) where id = v;
end $$;

-- Who a room link points at: their id, or null if nobody by that handle has turned links on
-- (or either of you blocked the other). Signed-in people only.
create or replace function public.find_by_handle(p_handle text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v text := app.need_me(); found text;
begin
  select id into found from app.profiles
    where lower(handle) = lower(trim(coalesce(p_handle, ''))) and findable and not seeded;
  if found is null or found = v then return found; end if;
  if app.blocked(v, found) then return null; end if;
  return found;
end $$;

-- Turn one kind of notification on or off: 'songs', 'messages', 'guestbook', 'brackets', 'likes', 'friends' or 'jams'.
create or replace function public.set_notify(p_kind text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); on_ boolean := coalesce(p_on, true);
begin
  if p_kind = 'songs' then update app.profiles set notify_songs = on_ where id = v;
  elsif p_kind = 'messages' then update app.profiles set notify_messages = on_ where id = v;
  elsif p_kind = 'guestbook' then update app.profiles set notify_guestbook = on_ where id = v;
  elsif p_kind = 'brackets' then update app.profiles set notify_brackets = on_ where id = v;
  elsif p_kind = 'likes' then update app.profiles set notify_likes = on_ where id = v;
  elsif p_kind = 'friends' then update app.profiles set notify_friends = on_ where id = v;
  elsif p_kind = 'jams' then update app.profiles set notify_jams = on_ where id = v;
  elsif p_kind = 'all' then
    update app.profiles set notify_songs = on_, notify_messages = on_, notify_guestbook = on_, notify_brackets = on_,
      notify_likes = on_, notify_friends = on_, notify_jams = on_ where id = v;
  else raise exception 'bad-kind';
  end if;
end $$;

-- Finish a profile that was started by a Google sign-in.
create or replace function public.complete_profile(p_name text, p_handle text, p_badge text, p_badge_color text, p_home_city text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); h text := lower(trim(p_handle));
begin
  if coalesce(trim(p_name), '') = '' then raise exception 'bad-name'; end if;
  -- once only: a finished profile keeps its handle for good
  if exists (select 1 from app.profiles where id = v and onboarded) then raise exception 'already-finished'; end if;
  if h !~ '^[a-z0-9._]{2,28}$' then raise exception 'bad-handle'; end if;
  if exists (select 1 from app.profiles where lower(handle) = h and id <> v) then raise exception 'handle-taken'; end if;
  update app.profiles set
    name = left(trim(p_name), 40), handle = h,
    badge = coalesce(nullif(upper(left(trim(p_badge), 2)), ''), '?'),
    badge_color = case when app.is_colour(p_badge_color) then p_badge_color else badge_color end,
    home_city = case when app.good_home(p_home_city) then p_home_city else home_city end,
    onboarded = true
  where id = v;
  return public.get_session();
end $$;

create or replace function public.update_profile(p_name text, p_tagline text, p_bio text, p_badge text, p_badge_color text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  if coalesce(trim(p_name), '') = '' then raise exception 'bad-name'; end if;
  update app.profiles set
    name = left(trim(p_name), 40), tagline = left(trim(coalesce(p_tagline, '')), 80), bio = left(trim(coalesce(p_bio, '')), 240),
    badge = coalesce(nullif(upper(left(trim(p_badge), 2)), ''), '?'),
    badge_color = case when app.is_colour(p_badge_color) then p_badge_color else badge_color end
  where id = v;
end $$;

create or replace function public.set_home_city(p_city text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  if not app.good_home(p_city) then raise exception 'unknown-city'; end if;
  -- Another country once every 30 days. The app only offers it through location, but the server can't see location, so it limits instead.
  if app.city_country(p_city) <> (select app.city_country(home_city) from app.profiles where id = v) then
    if (select country_moved_at from app.profiles where id = v) > app.now_ms() - 30 * 86400000::bigint then raise exception 'country-too-soon'; end if;
    update app.profiles set country_moved_at = app.now_ms() where id = v;
  end if;
  update app.profiles set home_city = p_city where id = v;
end $$;

create or replace function public.get_person(p_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when app.me() is null or app.blocked(app.me(), p_id) then null else app.person_by_id(p_id) end
$$;

-- ---------------------------------------------------------------------------
-- sharing, place and listening
-- ---------------------------------------------------------------------------

create or replace function public.set_sharing(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); a text;
begin
  if p_on then perform app.need_member(); end if;
  -- On air means really there: only a spot from your phone's location counts. A picked spot is for looking around.
  if p_on and (select area_source from app.profiles where id = v) is distinct from 'gps' then raise exception 'needs-location'; end if;
  update app.profiles set sharing = p_on where id = v returning area_id into a;
  if not p_on then
    -- Off air means gone: pull every trace of you out of Nearby.
    update app.plays set area_id = null where user_id = v and area_id is not null;
  elsif a is not null then
    update app.plays set area_id = a where user_id = v and ended_at is null;
  end if;
end $$;

-- Spots to visit in one city outside the GTA: the phone-named neighbourhoods people there have been on air in
-- lately, busiest first. Only names, never who or how many. p_prefix is the city's 'nb:US|TX|Austin|'.
create or replace function public.get_spots(p_prefix text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  if p_prefix is null or p_prefix !~ '^nb:[A-Z]{2}\|[^|]{0,24}\|[^|]{1,30}\|$' then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(s.area_id order by s.n desc, s.area_id), '[]'::jsonb) from (
    select pl.area_id, count(distinct pl.user_id) as n from app.plays pl
    where left(pl.area_id, length(p_prefix)) = p_prefix and pl.area_id <> p_prefix and pl.started_at > app.now_ms() - 30 * 86400000::bigint
    group by pl.area_id order by n desc, pl.area_id limit 40) s);
end $$;

create or replace function public.set_area(p_area text, p_source text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); s boolean; current_area text; t bigint := app.now_ms();
begin
  if p_source not in ('gps', 'picked') or coalesce(p_area, '') = '' or length(p_area) > 64 then raise exception 'bad-area'; end if;
  -- Moving is fine; hopping through every neighbourhood to see who's where is not.
  -- Picked spots (visiting): once every 5 minutes, 12 a day. Your location: a streetcar ride crosses a few
  -- neighbourhoods fast, so once a minute, 100 a day. Still limited, because the app says which kind it is
  -- and a direct caller could lie.
  select area_id into current_area from app.profiles where id = v;
  if current_area is not null and current_area is distinct from p_area then
    if exists (select 1 from app.area_moves where user_id = v and source = p_source
                and moved_at > t - case when p_source = 'gps' then 60000 else 300000 end)
       or (select count(*) from app.area_moves where user_id = v and source = p_source and moved_at > t - 86400000)
          >= (case when p_source = 'gps' then 100 else 12 end) then
      raise exception 'moving-too-fast';
    end if;
    insert into app.area_moves (user_id, moved_at, source) values (v, t, p_source);
  end if;
  update app.profiles set area_id = p_area, area_source = p_source where id = v returning sharing into s;
  -- Picking a spot is visiting, so it takes you off air.
  -- shortcut: 'gps' is the app's word for it (coordinates never reach the server, by design), so a tampered app
  -- could still claim it; the move limits above still apply. Fine for honest apps; revisit if it's abused.
  if s and p_source = 'picked' then perform public.set_sharing(false); return; end if;
  -- What you've got on moves with you, if you're sharing.
  if s then update app.plays set area_id = p_area where user_id = v and ended_at is null; end if;
end $$;

-- Before the rule above, people could go on air from a picked spot: take them off air once.
update app.profiles set sharing = false where sharing and area_source is distinct from 'gps' and not seeded;

create or replace function public.set_now_playing(p_track jsonb, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.play(app.need_me(), p_track, p_note);
end $$;

-- Put a song on for someone (or take it off with null). Shared by the phone and the server's Last.fm check.
create or replace function app.play(v text, p_track jsonb, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare at bigint := app.now_ms(); note text := nullif(trim(coalesce(p_note, '')), ''); tid text; p app.profiles;
begin
  -- just put on: the phone and the server's Last.fm check both saw the same song, so keep the one play.
  -- (Older than 15 minutes, it's played afresh, so a song on repeat doesn't age out of Nearby.)
  if note is null and jsonb_typeof(p_track) = 'object' and exists (
    select 1 from app.plays where user_id = v and ended_at is null and kind = 'play' and track_id = left(p_track ->> 'id', 120)
      and started_at > at - 900000) then
    return;
  end if;
  update app.plays set ended_at = at where user_id = v and ended_at is null;
  if p_track is null or jsonb_typeof(p_track) = 'null' then return; end if;
  tid := app.put_track(p_track);
  select * into p from app.profiles where id = v;
  insert into app.plays (user_id, track_id, kind, note, area_id, started_at, on_air)
  values (v, tid, case when note is null then 'play' else 'share' end, left(note, 280), case when p.sharing then p.area_id end, at, p.sharing and p.area_id is not null);
end $$;

-- The same song can be in app.tracks more than once: its single and its album copy, another country's store, or
-- Last.fm's own. This is the same for all of them: artist and title, without case, punctuation or a "(feat. ...)".
-- Live versions and remixes keep their own. A name that's nothing but punctuation is left as it is.
-- shortcut: an artist credited differently on each copy ("A" and "A & B") still counts as two songs.
create or replace function app.song_key(artist text, title text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(regexp_replace(a, '[[:punct:][:space:]’‘“”]+', '', 'g'), ''), a) || '|' ||
         coalesce(nullif(regexp_replace(b, '[[:punct:][:space:]’‘“”]+', '', 'g'), ''), b)
  from (select lower(coalesce(artist, '')) as a,
               regexp_replace(lower(coalesce(title, '')), '\s*[(\[](feat|ft|featuring)[.\s][^)\]]*[)\]]', '', 'g') as b) x
$$;

-- This week's chart for your area: songs ranked by how many different people played them here on air
-- (people, not plays, so playing one song on repeat can't push it up). No names, so it never says who was where.
-- earlyDays is yours alone: how many days before anyone else here you played it, if you did (looking back 60 days).
-- p_area: any area's chart (from the city map), or null for your own.
drop function if exists public.get_area_chart();
create or replace function public.get_area_chart(p_area text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v text := app.need_me(); a text := nullif(left(trim(coalesce(p_area, '')), 64), ''); at bigint := app.now_ms(); day bigint := 86400000; result jsonb;
begin
  if a is null then select area_id into a from app.profiles where id = v; end if;
  if a is null then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(jsonb_build_object('track', app.track_json(t), 'people', c.people, 'earlyDays', c.early_days)
           order by c.people desc, c.last_at desc), '[]'::jsonb)
  into result
  from (
    -- of a song's copies, the one shown is Apple's over Last.fm's, then the latest played
    select (array_agg(h.track_id order by h.track_id like 'lastfm:%', h.started_at desc) filter (where h.counts))[1] as track_id,
      count(distinct h.user_id) filter (where h.counts)::int as people, max(h.started_at) filter (where h.counts) as last_at,
      case when min(h.started_at) filter (where h.user_id = v) < min(h.started_at) filter (where h.user_id <> v)
           then floor((min(h.started_at) filter (where h.user_id <> v) - min(h.started_at) filter (where h.user_id = v))::numeric / day)::int end as early_days
    from (
      select pl.user_id, pl.track_id, pl.started_at, app.song_key(s.artist, s.title) as song,
        pl.started_at > at - 7 * day and not app.blocked(v, pl.user_id) as counts
      from app.plays pl join app.tracks s on s.id = pl.track_id
      where pl.area_id = a and pl.started_at > at - 60 * day
    ) h
    group by h.song having bool_or(h.counts)
    order by people desc, last_at desc
    limit 10
  ) c join app.tracks t on t.id = c.track_id;
  return result;
end $$;

-- ---- worked out once a minute, shared by everyone ----------------------------
-- The city charts and the map are the same whoever asks, so whoever asks first works them out and the rest get that
-- answer for a minute. Never put anything here that depends on who's asking.
create unlogged table if not exists app.shared (key text primary key, value jsonb not null, made_at bigint not null);
alter table app.shared enable row level security;

-- Null means: work it out yourself, then keep it with app.shared_put.
create or replace function app.shared_get(p_key text) returns jsonb
language plpgsql set search_path = '' as $$
declare s app.shared; at bigint := app.now_ms();
begin
  select * into s from app.shared where key = p_key;
  if s.made_at > at - 60000 then return s.value; end if;
  -- it's old: one request works out the new one, and anyone asking meanwhile gets the old one rather than joining in
  if not pg_try_advisory_xact_lock(hashtextextended('shared:' || p_key, 0)) and s.made_at > at - 600000 then return s.value; end if;
  return null;
end $$;

create or replace function app.shared_put(p_key text, p_value jsonb) returns void
language plpgsql set search_path = '' as $$
declare at bigint := app.now_ms();
begin
  if current_setting('transaction_read_only') = 'on' then return; end if;
  insert into app.shared (key, value, made_at) values (p_key, p_value, at)
    on conflict (key) do update set value = excluded.value, made_at = excluded.made_at;
  delete from app.shared where key in (select o.key from app.shared o where o.made_at < at - 3600000 for update skip locked);
end $$;

-- The city map: per area, how many are on air now and its number one song this week. Counts and songs
-- only, never who; an area shows people only with 2+ on air, and a song only once 2+ people played it.
create or replace function app.city_map() returns jsonb
language plpgsql stable set search_path = '' as $$
declare at bigint := app.now_ms(); result jsonb;
begin
  with live as (
    select pl.area_id, count(distinct pl.user_id)::int as n
    from app.plays pl join app.profiles u on u.id = pl.user_id
    where pl.area_id is not null and pl.started_at > at - 7200000 and u.sharing and not u.seeded
    group by pl.area_id having count(distinct pl.user_id) >= 2
  ), week as (
    select distinct on (pl.area_id) pl.area_id, count(distinct pl.user_id)::int as people,
      (array_agg(pl.track_id order by pl.track_id like 'lastfm:%', pl.started_at desc))[1] as track_id
    from app.plays pl join app.profiles u on u.id = pl.user_id join app.tracks s on s.id = pl.track_id
    where pl.area_id is not null and pl.started_at > at - 7 * 86400000::bigint and not u.seeded
    group by pl.area_id, app.song_key(s.artist, s.title) having count(distinct pl.user_id) >= 2
    order by pl.area_id, count(distinct pl.user_id) desc, max(pl.started_at) desc
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'areaId', coalesce(l.area_id, w.area_id), 'onAir', coalesce(l.n, 0),
      'top', case when w.track_id is null then null else jsonb_build_object('track', app.track_json(t), 'people', w.people) end)), '[]'::jsonb)
  into result
  from live l full join week w on w.area_id = l.area_id left join app.tracks t on t.id = w.track_id;
  return result;
end $$;

create or replace function public.get_city_map() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare result jsonb;
begin
  perform app.need_me();
  result := app.shared_get('map');
  if result is null then
    result := app.city_map();
    perform app.shared_put('map', result);
  end if;
  return result;
end $$;

-- Where people are on air right now, for when your own area is quiet: counts only, never who,
-- and only where at least two people are, so nobody can be singled out.
create or replace function public.get_busy_areas() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('areaId', area_id, 'onAir', n) order by n desc, area_id), '[]'::jsonb)
  from (
    select pl.area_id, count(distinct pl.user_id)::int as n
    from app.plays pl join app.profiles u on u.id = pl.user_id
    where pl.area_id is not null and pl.started_at > app.now_ms() - 7200000 and u.sharing and not u.seeded
      and pl.area_id is distinct from (select area_id from app.profiles where id = app.me())
      -- only people from your own patch (the GTA, or your state, province or region), so Austin isn't sent to Kensington
      and app.wider(u.home_city) = (select app.wider(home_city) from app.profiles where id = app.me())
    group by pl.area_id having count(distinct pl.user_id) >= 2
    order by n desc, pl.area_id limit 3
  ) busy
$$;

-- Who's on air in your area. When nobody is, the next place up that has someone, marked 'around': the GTA and then
-- Ontario from a GTA neighbourhood, otherwise your state or province (if the phone named one). The GTA counts as part
-- of Ontario. Its neighbourhoods are the only area ids without a colon ('to-annex').
-- 'around' is always 'country|region': apps up to 1.2.2 split it on the bar and show the second half.
create or replace function public.get_nearby() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v text := app.me(); a text; at bigint := app.now_ms(); result jsonb; region text; scopes text[] := array[null]; prefix text;
begin
  if v is null then return '[]'::jsonb; end if;
  select area_id into a from app.profiles where id = v;
  if a is null then return '[]'::jsonb; end if;
  if a !~ ':' then scopes := array[null, 'CA|GTA', 'CA|ON'];
  -- "nb:US|CT|Storrs Mansfield|" → "US|CT", only when the phone gave a region
  elsif a like 'nb:%' and split_part(a, '|', 2) <> '' then
    scopes := array[null, split_part(substr(a, 4), '|', 1) || '|' || split_part(a, '|', 2)];
  end if;

  foreach region in array scopes loop
  prefix := replace(replace('nb:' || region || '|', '%', '\%'), '_', '\_') || '%';
  select coalesce(jsonb_agg(
      jsonb_build_object(
        'id', x.user_id, 'person', x.person, 'track', x.track, 'status', x.status,
        'minutesAgo', case when x.status = 'playing' then 0 else greatest(0, round((at - x.moment) / 60000.0))::integer end,
        'note', case when x.kind = 'share' then x.note end,
        'saved', x.saved, 'link', app.link_json(v, x.user_id), 'around', region)
      order by (x.status = 'playing') desc, x.moment desc), '[]'::jsonb)
  into result
  from (
    -- each person's latest song first, then the 40 most active of them
    select latest.* from (
    select distinct on (pl.user_id)
      pl.user_id, pl.kind, pl.note,
      app.person_json(u) as person, app.track_json(t) as track,
      case when pl.kind = 'share' then 'shared' when pl.ended_at is null then 'playing' else 'played' end as status,
      case when pl.kind <> 'share' and pl.ended_at is not null then pl.ended_at else pl.started_at end as moment,
      exists (select 1 from app.saves s where s.user_id = v and s.track_id = t.id) as saved
    from app.plays pl
    join app.profiles u on u.id = pl.user_id
    join app.tracks t on t.id = pl.track_id
    where (case when region is null then pl.area_id = a
                else pl.area_id like prefix or (region in ('CA|GTA', 'CA|ON') and pl.area_id !~ ':') end)
      and pl.user_id <> v and pl.started_at > at - 7200000 and u.sharing and not app.blocked(v, pl.user_id)
    order by pl.user_id, pl.started_at desc, pl.id desc
    ) latest
    order by (latest.status = 'playing') desc, latest.moment desc
    limit 40
  ) x;
  exit when result <> '[]'::jsonb;
  end loop;
  return result;
end $$;

-- ---------------------------------------------------------------------------
-- the simulated neighbourhood
-- ---------------------------------------------------------------------------

create or replace function app.sim_play(uid text, area text, started bigint, ended bigint, not_track text) returns void
language plpgsql set search_path = '' as $$
declare tid text;
begin
  select track_id into tid from app.tastes
    where user_id = uid and kind = 'play' and (not_track is null or track_id <> not_track)
    order by random() limit 1;
  if tid is null then return; end if;
  insert into app.plays (user_id, track_id, kind, note, area_id, started_at, ended_at, on_air) values (uid, tid, 'play', null, area, started, ended, true);
end $$;

create or replace function app.sim_share(uid text, area text, at bigint) returns boolean
language plpgsql set search_path = '' as $$
declare s record;
begin
  -- something they haven't already pushed on people in the last twelve hours
  select t.track_id, t.note into s from app.tastes t
    where t.user_id = uid and t.kind = 'share'
      and not exists (select 1 from app.plays p where p.user_id = uid and p.kind = 'share' and p.track_id = t.track_id and p.started_at > at - 43200000)
    order by random() limit 1;
  if not found then return false; end if;
  insert into app.plays (user_id, track_id, kind, note, area_id, started_at, ended_at, on_air) values (uid, s.track_id, 'share', s.note, area, at, at, true);
  return true;
end $$;

-- Move the neighbourhood on, as seen from one area. Residents wander in and
-- out, put songs on, finish them, and now and then press one on strangers.
create or replace function app.tick(area text, at bigint) returns void
language plpgsql set search_path = '' as $$
declare
  r record; open_play record; len bigint; roll double precision;
  here_count integer; fresh boolean; target integer; want integer;
begin
  -- people whose time is up (anywhere) pack up and go
  for r in select p.user_id, p.until from app.presence p where p.until <= at loop
    update app.plays set ended_at = least(r.until, at) where user_id = r.user_id and ended_at is null;
    delete from app.presence where user_id = r.user_id;
  end loop;

  -- those already here get on with their listening
  for r in select p.user_id from app.presence p where p.area_id = area loop
    select pl.track_id, pl.started_at into open_play from app.plays pl
      where pl.user_id = r.user_id and pl.ended_at is null order by pl.started_at desc limit 1;
    roll := random();
    if found then
      len := app.track_length(open_play.track_id);
      if at - open_play.started_at >= len then
        update app.plays set ended_at = least(at, open_play.started_at + len) where user_id = r.user_id and ended_at is null;
        if roll < 0.5 then perform app.sim_play(r.user_id, area, at - floor(random() * 20000)::bigint, null, open_play.track_id);
        elsif roll < 0.6 then perform app.sim_share(r.user_id, area, at);
        end if; -- otherwise: headphones off for a bit
      end if;
    else
      -- a quiet spell lasts a few minutes on average, so the street is about half mid-song
      if roll < 0.04 then
        perform app.sim_play(r.user_id, area, at, null,
          (select pl.track_id from app.plays pl where pl.user_id = r.user_id order by pl.started_at desc, pl.id desc limit 1));
      elsif roll < 0.05 then perform app.sim_share(r.user_id, area, at);
      end if;
    end if;
  end loop;

  -- new arrivals: an empty street fills up at once; after that people drift in
  select count(*) into here_count from app.presence where area_id = area;
  fresh := here_count = 0;
  target := case when fresh then 9 + floor(random() * 4)::integer else 8 + ((at / 600000) % 5)::integer end;
  want := case when fresh then target else least(greatest(0, target - here_count), 2) end;

  for r in
    select u.id from app.profiles u
    where u.seeded and not exists (select 1 from app.presence p where p.user_id = u.id)
    order by random() limit want
  loop
    insert into app.presence (user_id, area_id, until) values (r.id, area, at + floor((10 + random() * 35) * 60000)::bigint);
    update app.plays set ended_at = at where user_id = r.id and ended_at is null;
    roll := random();
    if not fresh then
      perform app.sim_play(r.id, area, at - floor(random() * 60000)::bigint, null, null); -- walks in mid-song
    elsif roll < 0.4 then
      perform app.sim_play(r.id, area, at - floor(random() * 140000)::bigint, null, null);
    elsif roll < 0.8 or not app.sim_share(r.id, area, at - floor((3 + random() * 55) * 60000)::bigint) then
      len := at - floor((2 + random() * 48) * 60000)::bigint; -- when they finished
      perform app.sim_play(r.id, area, len - 200000, len, null);
    end if;
  end loop;
end $$;

-- Residents noticing you. If you're on air with a song, someone nearby will
-- eventually send you one; if you accept, they say one thing back. That is the
-- whole of their conversation: there is nobody actually there.
create or replace function app.social(v text, area text, at bigint) returns void
language plpgsql set search_path = '' as $$
declare r record; mine record; received integer; unanswered integer; last_at bigint; pick record;
begin
  for r in
    select q.id, q.from_id, o.after_accept from app.requests q
    join app.profiles u on u.id = q.from_id and u.seeded
    join app.openers o on o.user_id = q.from_id
    where q.to_id = v and q.status = 'accepted' and coalesce(q.answered_at, q.created_at) <= at - 6000
      and not exists (select 1 from app.messages m where m.request_id = q.id and m.from_id = q.from_id)
  loop
    insert into app.messages (request_id, from_id, body, created_at) values (r.id, r.from_id, r.after_accept, at);
    insert into app.chat_reads (request_id, user_id, read_at) values (r.id, r.from_id, at)
      on conflict (request_id, user_id) do update set read_at = excluded.read_at;
  end loop;

  select pl.started_at, t.title, t.artist into mine from app.plays pl join app.tracks t on t.id = pl.track_id
    where pl.user_id = v and pl.ended_at is null and pl.area_id is not null order by pl.started_at desc limit 1;
  if not found or at - mine.started_at < 40000 then return; end if; -- give them a moment to notice

  select count(*), count(*) filter (where q.status = 'pending'), max(q.created_at) into received, unanswered, last_at
    from app.requests q join app.profiles u on u.id = q.from_id and u.seeded where q.to_id = v;
  if unanswered > 0 or received >= 4 then return; end if; -- never a pile-up
  if last_at is not null and at - last_at < 1500000 then return; end if;

  select o.user_id, o.track_id, o.note into pick from app.openers o
    join app.presence p on p.user_id = o.user_id and p.area_id = area and p.until > at
    where not exists (select 1 from app.requests q where (q.from_id = v and q.to_id = o.user_id) or (q.from_id = o.user_id and q.to_id = v))
      and not app.blocked(v, o.user_id)
    order by random() limit 1;
  if not found then return; end if;
  perform app.insert_request(pick.user_id, v, pick.track_id, replace(replace(pick.note, '{title}', mine.title), '{artist}', mine.artist), at);
end $$;

-- Ask for anything new. Moves the simulated neighbourhood on for the caller's area.
create or replace function public.pulse() returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.me(); p app.profiles; at bigint := app.now_ms(); moved integer;
begin
  if v is null then return; end if;
  select * into p from app.profiles where id = v;
  if p.area_id is null then return; end if;
  -- Several phones in one area all ask; only one tick every few seconds actually runs.
  insert into app.sim_state as ss (area_id, ticked_at) values (p.area_id, at)
    on conflict (area_id) do update set ticked_at = excluded.ticked_at where ss.ticked_at <= excluded.ticked_at - 5000;
  get diagnostics moved = row_count;
  if moved > 0 then perform app.tick(p.area_id, at); end if;
  if not p.seeded then perform app.social(v, p.area_id, at); end if;
end $$;

-- ---------------------------------------------------------------------------
-- sending songs and the chats that follow
-- ---------------------------------------------------------------------------

create or replace function public.get_link(p_person text) returns jsonb
language sql stable security definer set search_path = '' as $$ select app.link_json(app.me(), p_person) $$;

-- With p_reply it answers their post or guestbook note: same request, same yes or no, but it needs words.
drop function if exists public.send_song(text, jsonb, text);
create or replace function public.send_song(p_to text, p_track jsonb, p_note text, p_reply text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); at bigint := app.now_ms(); note text := nullif(trim(coalesce(p_note, '')), ''); link jsonb; tid text; rid bigint;
begin
  perform app.need_member();
  if p_to = v then raise exception 'self'; end if;
  if not exists (select 1 from app.profiles where id = p_to) then raise exception 'unknown-person'; end if;
  -- Blocked, either way round, looks exactly like someone who isn't there.
  if app.blocked(v, p_to) then raise exception 'unknown-person'; end if;
  link := app.link_json(v, p_to);
  if link ->> 'kind' = 'sent' then raise exception 'already-sent'; end if;
  if link ->> 'kind' = 'incoming' then raise exception 'they-sent-first'; end if;
  tid := app.put_track(p_track);
  if link ->> 'kind' = 'chat' then
    -- already talking: the song goes into the conversation
    rid := (link ->> 'id')::bigint;
    insert into app.messages (request_id, from_id, body, track_id, created_at) values (rid, v, left(note, 1000), tid, at);
    insert into app.chat_reads (request_id, user_id, read_at) values (rid, v, at)
      on conflict (request_id, user_id) do update set read_at = excluded.read_at;
    return jsonb_build_object('kind', 'chat', 'id', rid::text);
  end if;
  if (select count(*) from app.requests where from_id = v and created_at > at - 86400000) >= 30 then raise exception 'too-many'; end if;
  rid := app.insert_request(v, p_to, tid, left(note, 280), at, case when note is not null and p_reply in ('post', 'guestbook') then p_reply end);
  return jsonb_build_object('kind', 'request', 'id', rid::text);
end $$;

create or replace function public.answer_song(p_request text, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); at bigint := app.now_ms(); rid bigint;
begin
  if p_request !~ '^\d+$' then raise exception 'not-waiting'; end if;
  update app.requests set status = case when p_accept then 'accepted' else 'declined' end, answered_at = at
    where id = p_request::bigint and to_id = v and status = 'pending' returning id into rid;
  if rid is null then raise exception 'not-waiting'; end if;
  if p_accept then
    delete from app.chat_hides where request_id = rid; -- they'd deleted it while it waited: a yes brings it back
    insert into app.chat_reads (request_id, user_id, read_at) values (rid, v, at)
      on conflict (request_id, user_id) do update set read_at = excluded.read_at;
  end if;
end $$;

create or replace function app.chat_summaries(v text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(
      jsonb_build_object(
        'id', c.id::text, 'other', app.person_by_id(c.other_id), 'opener', app.track_by_id(c.track_id),
        'last', case when c.last_at is null then null else jsonb_build_object('text', c.last_text, 'mine', c.last_from = v, 'at', c.last_at) end,
        -- a chat you've never opened is news in itself: they said yes
        'unread', case when c.read_at is null then greatest(1, c.fresh) else c.fresh end,
        'muted', exists (select 1 from app.chat_mutes cm where cm.request_id = c.id and cm.user_id = v))
      order by coalesce(c.last_at, c.answered_at, c.created_at) desc), '[]'::jsonb)
  from (
    select q.id, q.track_id, q.answered_at, q.created_at,
      case when q.from_id = v then q.to_id else q.from_id end as other_id,
      cr.read_at, lm.created_at as last_at, lm.from_id as last_from,
      coalesce(lm.body, 'Sent a song: ' || coalesce(lt.title, 'untitled')) as last_text,
      (select count(*)::integer from app.messages m where m.request_id = q.id and m.from_id <> v and m.created_at > greatest(coalesce(cr.read_at, 0), coalesce(ch.hidden_at, 0))) as fresh
    from app.requests q
    left join app.chat_reads cr on cr.request_id = q.id and cr.user_id = v
    left join app.chat_hides ch on ch.request_id = q.id and ch.user_id = v
    left join lateral (select m.* from app.messages m where m.request_id = q.id order by m.created_at desc, m.id desc limit 1) lm on true
    left join app.tracks lt on lt.id = lm.track_id
    where q.status = 'accepted' and (q.from_id = v or q.to_id = v)
      and not app.i_blocked(v, case when q.from_id = v then q.to_id else q.from_id end)
      and (ch.hidden_at is null or coalesce(lm.created_at, 0) > ch.hidden_at)
  ) c
$$;

create or replace function public.get_inbox() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v text := app.me();
begin
  if v is null then return jsonb_build_object('waiting', '[]'::jsonb, 'chats', '[]'::jsonb, 'sent', '[]'::jsonb); end if;
  return jsonb_build_object(
    'waiting', (select coalesce(jsonb_agg(app.request_json(q) order by q.created_at desc, q.id desc), '[]'::jsonb) from app.requests q where q.to_id = v and q.status = 'pending' and not app.i_blocked(v, q.from_id)),
    'chats', app.chat_summaries(v),
    'sent', (select coalesce(jsonb_agg(app.request_json(q) order by q.created_at desc, q.id desc), '[]'::jsonb) from app.requests q where q.from_id = v and q.status <> 'accepted' and not app.i_blocked(v, q.to_id)
      and not exists (select 1 from app.chat_hides ch where ch.request_id = q.id and ch.user_id = v)));
end $$;

create or replace function public.get_inbox_count() returns integer
language plpgsql stable security definer set search_path = '' as $$
declare v text := app.me();
begin
  if v is null then return 0; end if;
  -- The chats app.chat_summaries would call unread, counted without putting together what each one says.
  return (select count(*)::integer from app.requests q where q.to_id = v and q.status = 'pending' and not app.i_blocked(v, q.from_id))
       + (select count(*)::integer
          from app.requests q
          left join app.chat_reads cr on cr.request_id = q.id and cr.user_id = v
          left join app.chat_hides ch on ch.request_id = q.id and ch.user_id = v
          where q.status = 'accepted' and (q.from_id = v or q.to_id = v)
            and not app.i_blocked(v, case when q.from_id = v then q.to_id else q.from_id end)
            and case when cr.read_at is null and ch.hidden_at is null then true -- never opened
                else exists (select 1 from app.messages m where m.request_id = q.id and (cr.read_at is null or m.from_id <> v)
                             and m.created_at > greatest(coalesce(cr.read_at, 0), coalesce(ch.hidden_at, 0))) end);
end $$;

-- The number on the inbox tab. Friend requests count as one however many there are, so new messages still show. Apart
-- from get_inbox_count, because apps from before friends would show a number with nothing behind it.
create or replace function public.get_inbox_badge() returns integer
language sql stable security definer set search_path = '' as $$
  select public.get_inbox_count() + (exists (select 1 from app.friends f
    where f.to_id = app.me() and f.status = 'pending' and not f.withdrawn and not app.blocked(f.to_id, f.from_id)))::integer
$$;

-- The newest p_older messages; with p_since, everything from that moment on and p_older more before it. That's how the app
-- asks again for all it has on screen, so reactions and unsends in it are never out of date. Without p_older (apps from
-- before this) it's the whole chat. 'earlier' says whether there's more to load.
drop function if exists public.get_chat(text);
create or replace function public.get_chat(p_chat text, p_older integer default null, p_since bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v text := app.me(); q app.requests; hidden bigint; since bigint;
begin
  if v is null or p_chat !~ '^\d+$' then return null; end if;
  select * into q from app.requests where id = p_chat::bigint and status = 'accepted' and (from_id = v or to_id = v);
  if not found then return null; end if; -- not yours to read
  if app.i_blocked(v, case when q.from_id = v then q.to_id else q.from_id end) then return null; end if;
  hidden := coalesce((select ch.hidden_at from app.chat_hides ch where ch.request_id = q.id and ch.user_id = v), 0);
  if p_older is not null then
    select min(x.created_at) into since from (
      select m.created_at from app.messages m
      where m.request_id = q.id and m.created_at > hidden and (p_since is null or m.created_at < p_since)
      order by m.created_at desc limit greatest(p_older, 0)) x;
    since := coalesce(since, p_since);
  end if;
  since := greatest(since, hidden + 1);
  return jsonb_build_object(
    'id', q.id::text,
    'earlier', exists (select 1 from app.messages m where m.request_id = q.id and m.created_at > hidden and m.created_at < since),
    'other', app.person_by_id(case when q.from_id = v then q.to_id else q.from_id end),
    'opener', app.request_json(q),
    'muted', exists (select 1 from app.chat_mutes cm where cm.request_id = q.id and cm.user_id = v),
    'messages', (select coalesce(jsonb_agg(
        jsonb_build_object('id', m.id::text, 'fromId', m.from_id, 'body', m.body, 'track', app.track_by_id(m.track_id), 'sentAt', m.created_at,
          'replyTo', m.reply_to::text, 'clientId', case when m.from_id = v then m.client_id end,
          -- what it answers, if that's further back than this (never from before you deleted the chat)
          'quoted', (select jsonb_build_object('id', r.id::text, 'fromId', r.from_id, 'body', left(r.body, 200), 'track', app.track_by_id(r.track_id), 'sentAt', r.created_at)
                     from app.messages r where r.id = m.reply_to and r.created_at > hidden and r.created_at < since),
          'reactions', (select coalesce(jsonb_agg(jsonb_build_object('fromId', mr.user_id, 'emoji', mr.emoji) order by mr.created_at, mr.user_id), '[]'::jsonb)
                        from app.message_reactions mr where mr.message_id = m.id and mr.emoji is not null))
        order by m.created_at, m.id), '[]'::jsonb) from app.messages m where m.request_id = q.id and m.created_at >= since));
end $$;

drop function if exists public.send_message(text, text);
drop function if exists public.send_message(text, text, text);
create or replace function public.send_message(p_chat text, p_body text, p_reply_to text default null, p_id text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); at bigint := app.now_ms(); body text := trim(coalesce(p_body, ''));
begin
  perform app.need_member();
  if body = '' then return; end if;
  if length(p_id) > 64 then raise exception 'bad-id'; end if;
  if exists (select 1 from app.messages where from_id = v and client_id = p_id) then return; end if; -- it got here the first time
  -- no limit a person would notice: only a bot sends thirty a minute or three thousand a day
  if (select count(*) from app.messages where from_id = v and created_at > at - 60000) >= 30
     or (select count(*) from app.messages where from_id = v and created_at > at - 86400000) >= 3000 then
    raise exception 'too-many';
  end if;
  if p_chat !~ '^\d+$' or not exists (
    select 1 from app.requests where id = p_chat::bigint and status = 'accepted' and (from_id = v or to_id = v)) then
    raise exception 'not-your-chat';
  end if;
  -- If they have blocked you, the message is kept but they never see the chat. You are not told.
  if exists (select 1 from app.requests q where q.id = p_chat::bigint
             and app.i_blocked(v, case when q.from_id = v then q.to_id else q.from_id end)) then
    raise exception 'not-your-chat';
  end if;
  insert into app.messages (request_id, from_id, body, created_at, client_id, reply_to) values (p_chat::bigint, v, left(body, 1000), at, p_id,
    -- only a message from this same chat; one that's been unsent meanwhile just isn't pointed at
    (select m.id from app.messages m where p_reply_to ~ '^\d{1,18}$' and m.id = case when p_reply_to ~ '^\d{1,18}$' then p_reply_to::bigint end and m.request_id = p_chat::bigint for share))
    on conflict (from_id, client_id) where client_id is not null do nothing;
  insert into app.chat_reads (request_id, user_id, read_at) values (p_chat::bigint, v, at)
    on conflict (request_id, user_id) do update set read_at = excluded.read_at;
end $$;

-- How many web links a message has in it. Finds the same ones as src/data/chatLinks.ts.
create or replace function app.count_links(b text) returns integer
language sql immutable set search_path = '' as $$
  select count(*)::integer from regexp_matches(b, '(?:https?://|www\.|(?:[a-z0-9-]+\.)+[a-z]{2,}/)[^[:space:]<>"]+', 'gi')
$$;

-- Links are what a spam bot is for, so they have their own limit: ten a minute and fifty a day, over all your chats.
-- It's on the table, so a song sent into a chat with a note counts too.
create or replace function app.limit_links() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n integer := app.count_links(new.body);
begin
  if n = 0 then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('links:' || new.from_id, 0)); -- lots at once still count one by one
  if n + (select coalesce(sum(app.count_links(m.body)), 0) from app.messages m where m.from_id = new.from_id and m.created_at > new.created_at - 60000) > 10
     or n + (select coalesce(sum(app.count_links(m.body)), 0) from app.messages m where m.from_id = new.from_id and m.created_at > new.created_at - 86400000) > 50 then
    raise exception 'too-many-links';
  end if;
  return new;
end $$;
drop trigger if exists limit_links on app.messages;
create trigger limit_links before insert on app.messages for each row when (new.body is not null) execute function app.limit_links();

-- Whether this is exactly one emoji and nothing else, so a reaction can't carry words. The same rule as ONE_EMOJI in src/data/types.ts.
create or replace function app.one_emoji(e text) returns boolean
language sql immutable set search_path = '' as $$
  select length(e) <= 16 and e ~ ('^([\U0001F1E6-\U0001F1FF]{2}|[0-9#*]\uFE0F?\u20E3|[©®‼⁉™ℹ↔-↪⌚-⏿Ⓜ▪-◾☀-➿⤴⤵⬅-⭕〰〽㊗㊙\U0001F000-\U0001F1E5\U0001F200-\U0001FAFF]\uFE0F?[\U0001F3FB-\U0001F3FF]?[\U000E0020-\U000E007F]*'
    || '(\u200D[©®‼⁉™ℹ↔-↪⌚-⏿Ⓜ▪-◾☀-➿⤴⤵⬅-⭕〰〽㊗㊙\U0001F000-\U0001F1E5\U0001F200-\U0001FAFF]\uFE0F?[\U0001F3FB-\U0001F3FF]?)*)$')
$$;

-- React to a message in one of your chats, yours or theirs; null takes it back. It never counts as unread or moves the chat.
-- Whoever wrote the message hears once per message, and at most once a minute per chat, under the same rules as a message.
create or replace function public.react_to_message(p_message text, p_emoji text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); at bigint := app.now_ms(); m app.messages; q app.requests; other text; first_time boolean;
begin
  perform app.need_member();
  if p_emoji is not null and not app.one_emoji(p_emoji) then raise exception 'bad-emoji'; end if;
  if p_message ~ '^\d{1,18}$' then select * into m from app.messages where id = p_message::bigint; end if;
  select * into q from app.requests where id = m.request_id and status = 'accepted' and (from_id = v or to_id = v);
  if q.id is null then raise exception 'no-such-message'; end if;
  other := case when q.from_id = v then q.to_id else q.from_id end;
  if app.i_blocked(v, other) or m.created_at <= coalesce((select hidden_at from app.chat_hides where request_id = q.id and user_id = v), 0) then
    raise exception 'no-such-message'; -- you can't see it any more
  end if;
  if p_emoji is null then
    update app.message_reactions set emoji = null where message_id = m.id and user_id = v;
  else
    insert into app.message_reactions (message_id, user_id, emoji, created_at) values (m.id, v, p_emoji, at) on conflict do nothing;
    first_time := found;
    if not first_time then update app.message_reactions set emoji = p_emoji where message_id = m.id and user_id = v; end if;
    if first_time and m.from_id = other and not app.i_blocked(other, v)
       and m.created_at > coalesce((select hidden_at from app.chat_hides where request_id = q.id and user_id = other), 0)
       and (select notify_messages from app.profiles where id = other)
       and not exists (select 1 from app.chat_mutes where request_id = q.id and user_id = other)
       and not exists (select 1 from app.message_reactions mr join app.messages x on x.id = mr.message_id
                       where mr.user_id = v and mr.created_at > at - 60000 and mr.message_id <> m.id and x.request_id = q.id) then
      perform app.push(other, (select name from app.profiles where id = v),
        'Reacted ' || p_emoji || ' to ' || case when m.track_id is not null then 'your song' when length(m.body) > 80 then '“' || left(m.body, 79) || '…”' else '“' || m.body || '”' end,
        '/chat/' || q.id);
    end if;
  end if;
  perform app.tell('person:' || v, 'chat');
  perform app.tell('person:' || other, 'chat');
end $$;

-- Read up to p_seen, the newest message on their screen ('' for a chat with none), so one that lands meanwhile stays
-- unread. Without p_seen (apps up to 1.2.2 before this) it's everything so far. Never goes back to unread.
drop function if exists public.mark_chat_read(text);
create or replace function public.mark_chat_read(p_chat text, p_seen text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); q app.requests; at bigint := app.now_ms();
begin
  if p_chat !~ '^\d+$' then return; end if;
  select * into q from app.requests where id = p_chat::bigint and status = 'accepted' and (from_id = v or to_id = v);
  if not found then return; end if;
  if p_seen is not null then
    at := coalesce(case when p_seen ~ '^\d{1,18}$' then (select created_at from app.messages where id = p_seen::bigint and request_id = q.id) end,
                   q.answered_at, q.created_at);
  end if;
  insert into app.chat_reads as cr (request_id, user_id, read_at) values (q.id, v, at)
    on conflict (request_id, user_id) do update set read_at = greatest(cr.read_at, excluded.read_at);
end $$;

-- Delete a chat, for you only. Everything said so far disappears from your
-- side and the chat leaves your inbox; the other person keeps their copy and is
-- not told. You stay connected: if either of you writes again, the chat comes
-- back holding only what's new. Once both people have deleted it, the old
-- messages are removed from the database for good.
-- A song you sent that has no answer yet goes from your list the same way. It isn't unsent: a yes still opens the chat.
create or replace function public.delete_chat(p_chat text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); at bigint := app.now_ms(); rid bigint; seen_by_all bigint;
begin
  if p_chat !~ '^[0-9]+$' then raise exception 'not-your-chat'; end if;
  -- locked, so a yes arriving at the same moment can't leave the new chat hidden
  select id into rid from app.requests where id = p_chat::bigint and from_id = v and status <> 'accepted' for update;
  if rid is not null then
    insert into app.chat_hides (request_id, user_id, hidden_at) values (rid, v, at) on conflict do nothing;
    return;
  end if;
  select id into rid from app.requests where id = p_chat::bigint and status = 'accepted' and (from_id = v or to_id = v);
  if rid is null then raise exception 'not-your-chat'; end if;
  insert into app.chat_hides (request_id, user_id, hidden_at) values (rid, v, at)
    on conflict (request_id, user_id) do update set hidden_at = excluded.hidden_at;
  insert into app.chat_reads (request_id, user_id, read_at) values (rid, v, at)
    on conflict (request_id, user_id) do update set read_at = excluded.read_at;
  -- what neither person can see any more has no reason to exist
  select min(h.hidden_at) into seen_by_all from app.chat_hides h where h.request_id = rid having count(*) = 2;
  if seen_by_all is not null then delete from app.messages where request_id = rid and created_at <= seen_by_all; end if;
end $$;

-- Mute or unmute a chat for yourself. Only the buzz stops; the other person isn't told.
create or replace function public.set_chat_muted(p_chat text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); rid bigint;
begin
  if p_chat !~ '^[0-9]+$' then raise exception 'not-your-chat'; end if;
  select id into rid from app.requests where id = p_chat::bigint and status = 'accepted' and (from_id = v or to_id = v);
  if rid is null then raise exception 'not-your-chat'; end if;
  if coalesce(p_on, false) then
    insert into app.chat_mutes (request_id, user_id) values (rid, v) on conflict do nothing;
  else
    delete from app.chat_mutes where request_id = rid and user_id = v;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- crate
-- ---------------------------------------------------------------------------

-- p_saved: whether it should end up saved. Without it (apps up to 1.2.2) this flips whatever is there.
drop function if exists public.toggle_save(jsonb);
create or replace function public.toggle_save(p_track jsonb, p_saved boolean default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); tid text := p_track ->> 'id';
begin
  if p_saved is distinct from true then
    delete from app.saves where user_id = v and track_id = tid;
    if found or p_saved is not null then return false; end if;
  end if;
  tid := app.put_track(p_track);
  insert into app.saves (user_id, track_id, saved_at) values (v, tid, app.now_ms()) on conflict do nothing;
  return true;
end $$;

create or replace function public.get_crate() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(app.track_json(t) order by s.saved_at desc), '[]'::jsonb)
  from app.saves s join app.tracks t on t.id = s.track_id where s.user_id = app.me()
$$;

-- ---------------------------------------------------------------------------
-- rooms
-- ---------------------------------------------------------------------------

create or replace function public.get_room(p_person text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v text := app.me(); p app.profiles; doc jsonb; s jsonb; sections jsonb := '[]'::jsonb; recent jsonb;
  tids text[] := '{}'; pids text[] := '{}';
begin
  if v is null then return null; end if;
  select * into p from app.profiles where id = p_person;
  if not found or app.blocked(v, p_person) then return null; end if;
  select r.doc into doc from app.rooms r where r.user_id = p_person;
  if doc is null then
    -- everyone gets a room; new accounts start with the house look and empty furniture
    doc := app.starter_room(p_person);
    insert into app.rooms (user_id, doc, updated_at) values (p_person, doc, app.now_ms()) on conflict (user_id) do nothing;
  end if;

  -- "recently played" is what they really had on while on air, unless they keep it hidden
  select coalesce(jsonb_agg(x.track_id order by x.latest desc), '[]'::jsonb) into recent
    from (select pl.track_id, max(pl.started_at) as latest from app.plays pl where pl.user_id = p_person and pl.on_air group by pl.track_id order by latest desc limit 6) x;

  for s in select value from jsonb_array_elements(doc -> 'sections') loop
    if s ->> 'kind' = 'guestbook' then
      -- not from anyone you've blocked, or who blocked you, in someone else's room either
      -- each with how much has been said under it (shown, never stored: save_room keeps the stored entries)
      s := jsonb_set(s, '{entries}', (select coalesce(jsonb_agg(e.value || jsonb_build_object('talk',
            (select count(*) from app.bracket_talk t where t.guest_room = p_person and t.guest_signer = e.value ->> 'fromId' and not app.blocked(v, t.user_id)))
          order by e.ord), '[]'::jsonb)
        from jsonb_array_elements(coalesce(s -> 'entries', '[]'::jsonb)) with ordinality e(value, ord) where not app.blocked(v, e.value ->> 'fromId')));
    end if;
    if s ->> 'kind' = 'recent' then
      if s ->> 'visibility' = 'hidden' then s := jsonb_set(s, '{trackIds}', '[]'::jsonb);
      elsif jsonb_array_length(recent) > 0 then s := jsonb_set(s, '{trackIds}', recent);
      end if;
    end if;
    sections := sections || jsonb_build_array(s);

    if s ->> 'kind' = 'intro' then
      tids := tids || array(select x ->> 'trackId' from jsonb_array_elements(coalesce(s -> 'songs', '[]'::jsonb)) x);
    elsif s ->> 'kind' = 'pinned' then
      if s ->> 'trackId' is not null then tids := tids || (s ->> 'trackId'); end if;
    elsif s ->> 'kind' in ('wall', 'shelf', 'recent') then
      tids := tids || array(select jsonb_array_elements_text(coalesce(s -> 'trackIds', '[]'::jsonb)));
    elsif s ->> 'kind' = 'liner' then
      tids := tids || array(select x ->> 'trackId' from jsonb_array_elements(coalesce(s -> 'notes', '[]'::jsonb)) x where x ->> 'trackId' is not null);
    elsif s ->> 'kind' = 'guestbook' then
      tids := tids || array(select x ->> 'trackId' from jsonb_array_elements(coalesce(s -> 'entries', '[]'::jsonb)) x);
      pids := pids || array(select x ->> 'fromId' from jsonb_array_elements(coalesce(s -> 'entries', '[]'::jsonb)) x);
    end if;
  end loop;

  doc := jsonb_set(jsonb_set(doc, '{sections}', sections), '{personId}', to_jsonb(p_person));
  return jsonb_build_object(
    'person', app.person_json(p), 'room', doc,
    'tracks', (select coalesce(jsonb_object_agg(t.id, app.track_json(t)), '{}'::jsonb) from app.tracks t where t.id = any(tids)),
    'people', (select coalesce(jsonb_object_agg(q.id, app.person_json(q)), '{}'::jsonb) from app.profiles q where q.id = any(pids)),
    'mine', v = p_person);
end $$;

create or replace function public.save_room(p_room jsonb, p_tracks jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); stored jsonb; signed jsonb; s jsonb; t jsonb; sections jsonb := '[]'::jsonb;
  seen bigint := (p_room ->> 'signedUpTo')::bigint; -- the newest note the owner had seen when they started editing (older apps don't say)
begin
  if p_room ->> 'personId' is distinct from v then raise exception 'not-your-room'; end if;
  if jsonb_typeof(p_room -> 'sections') is distinct from 'array' or jsonb_typeof(p_room -> 'theme') is distinct from 'object' then raise exception 'bad-room'; end if;
  if length(p_room::text) > 120000 or jsonb_array_length(p_room -> 'sections') > 24 then raise exception 'room-too-big'; end if;

  if jsonb_typeof(p_tracks) = 'array' then
    for t in select value from jsonb_array_elements(p_tracks) loop perform app.put_track(t); end loop;
  end if;

  -- The guestbook belongs to its signers: keep what's stored, unless the owner tore an entry out.
  -- A note signed while they were editing wasn't torn out, just never seen, so it stays too.
  select r.doc into stored from app.rooms r where r.user_id = v for update;
  select coalesce(jsonb_agg(e.value), '[]'::jsonb) into signed
    from jsonb_array_elements(coalesce(stored -> 'sections', '[]'::jsonb)) sec, jsonb_array_elements(coalesce(sec.value -> 'entries', '[]'::jsonb)) e
    where sec.value ->> 'kind' = 'guestbook';

  for s in select value from jsonb_array_elements(p_room -> 'sections') loop
    if s ->> 'kind' = 'recent' then
      s := jsonb_set(s, '{trackIds}', '[]'::jsonb); -- derived from listening, never stored
    elsif s ->> 'kind' = 'guestbook' then
      s := jsonb_set(s, '{entries}', (
        select coalesce(jsonb_agg(k.value order by k.ord), '[]'::jsonb)
        from jsonb_array_elements(signed) with ordinality k(value, ord)
        where (k.value ->> 'at')::bigint > seen
           or exists (select 1 from jsonb_array_elements(coalesce(s -> 'entries', '[]'::jsonb)) sub where sub.value ->> 'fromId' = k.value ->> 'fromId')));
    end if;
    sections := sections || jsonb_build_array(s);
  end loop;

  insert into app.rooms (user_id, doc, updated_at)
  values (v, jsonb_build_object('personId', v, 'theme', p_room -> 'theme', 'sections', sections), app.now_ms())
  on conflict (user_id) do update set doc = excluded.doc, updated_at = excluded.updated_at;
end $$;

create or replace function public.sign_guestbook(p_person text, p_track jsonb, p_why text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); why text := trim(coalesce(p_why, '')); doc jsonb; s jsonb; sections jsonb := '[]'::jsonb; done boolean := false; tid text; entry jsonb;
  last_signed bigint; signer text;
begin
  perform app.need_member();
  if p_person = v then raise exception 'own-guestbook'; end if;
  if why = '' then raise exception 'say-why'; end if;
  if public.get_room(p_person) is null then raise exception 'no-such-room'; end if; -- also makes sure the room exists
  select r.doc into doc from app.rooms r where r.user_id = p_person for update;
  tid := app.put_track(p_track);
  entry := jsonb_build_object('fromId', v, 'trackId', tid, 'why', left(why, 280), 'at', app.now_ms());
  for s in select value from jsonb_array_elements(doc -> 'sections') loop
    if not done and s ->> 'kind' = 'guestbook' then
      select max((e.value ->> 'at')::bigint) into last_signed from jsonb_array_elements(coalesce(s -> 'entries', '[]'::jsonb)) e where e.value ->> 'fromId' = v;
      -- one entry per visitor: signing again replaces the last one
      s := jsonb_set(s, '{entries}', jsonb_build_array(entry) || (
        select coalesce(jsonb_agg(e.value), '[]'::jsonb) from jsonb_array_elements(coalesce(s -> 'entries', '[]'::jsonb)) e where e.value ->> 'fromId' <> v));
      done := true;
    end if;
    sections := sections || jsonb_build_array(s);
  end loop;
  if not done then raise exception 'no-guestbook'; end if;
  update app.rooms as r set doc = jsonb_set(r.doc, '{sections}', sections), updated_at = app.now_ms() where r.user_id = p_person;
  delete from app.bracket_talk where guest_room = p_person and guest_signer = v; -- a new note starts fresh
  -- tell the owner, unless they've turned it off; re-signing within the hour doesn't buzz again
  if (last_signed is null or last_signed < app.now_ms() - 3600000)
     and (select notify_guestbook from app.profiles where id = p_person) then
    select name into signer from app.profiles where id = v;
    perform app.push(p_person, coalesce(signer, 'Someone') || ' signed your guestbook',
      case when length(why) > 180 then left(why, 179) || '…' else why end,
      '/room/' || p_person || '?show=guestbook');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- city
-- ---------------------------------------------------------------------------

-- The two city charts. The same for everyone, so they're shared: don't leave anyone's blocked people out here.
create or replace function app.city_charts(p_scope text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare at bigint := app.now_ms(); trending jsonb; crowd jsonb;
begin
  -- Who's getting attention: a post counts for three plays. Last seven days, this scope only.
  select coalesce(jsonb_agg(
      jsonb_build_object('artist', h.artist, 'posts', h.posts, 'plays', h.plays, 'artworkUrl', h.artwork_url)
      order by h.score desc, h.artist), '[]'::jsonb)
  into trending
  from (
    select a.artist, sum(a.posts)::integer as posts, sum(a.plays)::integer as plays, min(a.artwork_url) as artwork_url,
           sum(a.posts) * 3 + sum(a.plays) as score
    from (
      select t.artist, 1 as posts, 0 as plays, t.artwork_url
        from app.posts p join app.tracks t on t.id = p.track_id
        where app.in_scope(p.city, p_scope) and p.created_at <= at and p.created_at > at - 604800000
      union all
      select t.artist, 0, 1, t.artwork_url
        from app.plays pl join app.profiles u on u.id = pl.user_id join app.tracks t on t.id = pl.track_id
        where app.in_scope(u.home_city, p_scope) and pl.area_id is not null and pl.started_at <= at and pl.started_at > at - 604800000
    ) a
    group by a.artist order by score desc, a.artist limit 6
  ) h;

  -- The same week by how many different people posted or played each artist. Two at least: "1 person" in a quiet town points at someone.
  select coalesce(jsonb_agg(
      jsonb_build_object('artist', h.artist, 'people', h.people, 'artworkUrl', h.artwork_url)
      order by h.people desc, h.artist), '[]'::jsonb)
  into crowd
  from (
    select a.artist, count(distinct a.user_id)::integer as people, min(a.artwork_url) as artwork_url
    from (
      select t.artist, p.user_id, t.artwork_url
        from app.posts p join app.tracks t on t.id = p.track_id
        where app.in_scope(p.city, p_scope) and p.created_at <= at and p.created_at > at - 604800000
      union all
      select t.artist, pl.user_id, t.artwork_url
        from app.plays pl join app.profiles u on u.id = pl.user_id join app.tracks t on t.id = pl.track_id
        where app.in_scope(u.home_city, p_scope) and pl.area_id is not null and pl.started_at <= at and pl.started_at > at - 604800000
    ) a
    group by a.artist having count(distinct a.user_id) >= 2 order by people desc, a.artist limit 6
  ) h;

  return jsonb_build_object('trending', trending, 'crowd', crowd);
end $$;

-- With p_newest, only that many posts and no charts: enough for the few the Nearby tab shows.
drop function if exists public.get_city_feed(text);
create or replace function public.get_city_feed(p_scope text, p_newest integer default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v text := app.me(); at bigint := app.now_ms(); posts jsonb; charts jsonb; k text := 'city:' || md5(coalesce(p_scope, ''));
begin
  if v is null then return jsonb_build_object('scope', p_scope, 'posts', '[]'::jsonb, 'trending', '[]'::jsonb, 'crowd', '[]'::jsonb); end if;

  select coalesce(jsonb_agg(
      jsonb_build_object(
        'id', x.id::text, 'person', app.person_json(u), 'track', app.track_json(t), 'note', x.note, 'city', x.city,
        'postedAt', x.created_at, 'saved', exists (select 1 from app.saves s where s.user_id = v and s.track_id = t.id),
        'link', app.link_json(v, x.user_id), 'mine', x.user_id = v,
        'likes', (select count(*) from app.post_likes l where l.post_id = x.id and l.liked),
        'liked', exists (select 1 from app.post_likes l where l.post_id = x.id and l.user_id = v and l.liked),
        'comments', (select count(*) from app.bracket_talk c where c.post_id = x.id and not app.blocked(v, c.user_id)))
      order by x.created_at desc, x.id desc), '[]'::jsonb)
  into posts
  from (select * from app.posts p where app.in_scope(p.city, p_scope) and p.created_at <= at and not app.blocked(v, p.user_id) order by p.created_at desc, p.id desc limit least(p_newest, 80)) x
  join app.profiles u on u.id = x.user_id
  join app.tracks t on t.id = x.track_id;

  if p_newest is not null then return jsonb_build_object('scope', p_scope, 'posts', posts, 'trending', '[]'::jsonb, 'crowd', '[]'::jsonb); end if;

  charts := app.shared_get(k);
  if charts is null then
    charts := app.city_charts(p_scope);
    perform app.shared_put(k, charts);
  end if;
  return jsonb_build_object('scope', p_scope, 'posts', posts) || charts;
end $$;

create or replace function public.post_to_city(p_track jsonb, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); note text := trim(coalesce(p_note, '')); tid text; pid bigint;
begin
  perform app.need_member();
  if note = '' then raise exception 'say-why'; end if;
  if (select count(*) from app.posts where user_id = v and created_at > app.now_ms() - 86400000) >= 10 then raise exception 'too-many'; end if;
  tid := app.put_track(p_track);
  insert into app.posts (user_id, track_id, note, city, created_at)
  values (v, tid, left(note, 280), (select home_city from app.profiles where id = v), app.now_ms()) returning id into pid;
  return pid::text;
end $$;

create or replace function public.remove_post(p_post text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  if p_post ~ '^\d+$' then delete from app.posts where id = p_post::bigint and user_id = v; end if;
end $$;

-- Like someone's post, or take it back. The author hears who: once per person per post, and at most five times an hour per post.
create or replace function public.like_post(p_post text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); at bigint := app.now_ms(); po app.posts; first_time boolean;
begin
  perform app.need_member();
  if p_post ~ '^\d{1,18}$' then select * into po from app.posts where id = p_post::bigint for update; end if; -- one like at a time, so the five holds
  if po.id is null or app.blocked(v, po.user_id) then raise exception 'no-such-post'; end if;
  if po.user_id = v then raise exception 'own-post'; end if;
  if not coalesce(p_on, false) then
    update app.post_likes set liked = false where post_id = po.id and user_id = v;
  else
    insert into app.post_likes (post_id, user_id, created_at) values (po.id, v, at) on conflict do nothing;
    first_time := found;
    if not first_time then update app.post_likes set liked = true where post_id = po.id and user_id = v; end if;
    if first_time and (select notify_likes from app.profiles where id = po.user_id)
       and (select count(*) from app.post_likes l where l.post_id = po.id and l.created_at > at - 3600000) <= 5 then
      perform app.push(po.user_id, (select name from app.profiles where id = v) || ' liked your post',
        (select t.title || ' by ' || t.artist from app.tracks t where t.id = po.track_id), '/city?post=' || po.id);
    end if;
  end if;
  perform app.tell('person:' || po.user_id, 'city'); -- only the author's screen updates at once
end $$;

-- One of your own posts and who likes it, latest first. Null for anyone else's: only the author gets to know who.
create or replace function public.get_post_likes(p_post text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v text := app.need_me(); po app.posts;
begin
  if p_post ~ '^\d{1,18}$' then select * into po from app.posts where id = p_post::bigint and user_id = v; end if;
  if po.id is null then return null; end if;
  return jsonb_build_object('note', po.note, 'city', po.city, 'postedAt', po.created_at,
    'track', (select app.track_json(t) from app.tracks t where t.id = po.track_id),
    -- shortcut: the latest 200, page it when a post gets more
    'people', (select coalesce(jsonb_agg(app.person_json(u) order by x.created_at desc, u.id), '[]'::jsonb)
               from (select * from app.post_likes l where l.post_id = po.id and l.liked and not app.blocked(v, l.user_id)
                     order by l.created_at desc, l.user_id limit 200) x
               join app.profiles u on u.id = x.user_id));
end $$;

-- ---------------------------------------------------------------------------
-- artists' local rooms
-- ---------------------------------------------------------------------------

create or replace function public.get_artist_space(p_artist text, p_scope text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v text := app.me(); at bigint := app.now_ms(); k text := lower(trim(p_artist));
  tracks jsonb; name text; threads jsonb; fans jsonb; elsewhere integer := 0;
begin
  if v is null then
    return jsonb_build_object('artist', trim(p_artist), 'scope', p_scope, 'tracks', '[]'::jsonb, 'listeners', '[]'::jsonb, 'threads', '[]'::jsonb, 'elsewhere', 0);
  end if;

  select coalesce(jsonb_agg(app.track_json(t) order by t.title), '[]'::jsonb), min(t.artist) into tracks, name
    from (select * from app.tracks where lower(artist) = k order by title limit 12) t;
  name := coalesce(name, trim(p_artist)); -- the spelling the music source uses, if we have one of their tracks

  select coalesce(jsonb_agg(
      jsonb_build_object(
        'id', th.id::text, 'artist', name, 'city', th.city, 'title', th.title, 'starter', app.person_by_id(th.user_id),
        'startedAt', th.created_at, 'replies', th.reply_count, 'lastAt', coalesce(th.last_at, th.created_at),
        'last', case when th.last_user is null then null else jsonb_build_object('person', app.person_by_id(th.last_user), 'text', th.last_text) end)
      order by coalesce(th.last_at, th.created_at) desc), '[]'::jsonb)
  into threads
  from (
    select t.*,
      (select count(*)::integer from app.replies r where r.thread_id = t.id and r.created_at <= at and not app.blocked(v, r.user_id)) as reply_count,
      lr.created_at as last_at, lr.user_id as last_user, lr.body as last_text
    from app.threads t
    left join lateral (select r.* from app.replies r where r.thread_id = t.id and r.created_at <= at and not app.blocked(v, r.user_id) order by r.created_at desc, r.id desc limit 1) lr on true
    where t.artist_key = k and app.in_scope(t.city, p_scope) and t.created_at <= at and not app.blocked(v, t.user_id)
  ) th;

  -- who around here has had them on lately (shared listening only), or posted them
  select coalesce(jsonb_agg(app.person_json(u) order by u.name), '[]'::jsonb) into fans
  from (
    select u.* from app.profiles u
    where app.in_scope(u.home_city, p_scope) and not app.blocked(v, u.id) and (
      exists (select 1 from app.plays pl join app.tracks t on t.id = pl.track_id
              where pl.user_id = u.id and lower(t.artist) = k and pl.area_id is not null and pl.started_at > at - 2592000000)
      or exists (select 1 from app.posts p join app.tracks t on t.id = p.track_id
                 where p.user_id = u.id and lower(t.artist) = k and p.created_at > at - 2592000000 and p.created_at <= at))
    order by u.name limit 12
  ) u;

  -- one city's room: how many threads the wider board around it has that this one doesn't
  if not (p_scope in ('GTA', 'World') or p_scope = any(app.regions()) or app.country_code(p_scope) is not null) then
    select count(*)::integer into elsewhere from app.threads t
      where t.artist_key = k and t.city <> p_scope and app.in_scope(t.city, app.wider(p_scope)) and t.created_at <= at;
  end if;

  return jsonb_build_object('artist', name, 'scope', p_scope, 'tracks', tracks, 'listeners', fans, 'threads', threads, 'elsewhere', elsewhere);
end $$;

-- Finding an artist's room: how many threads each named artist has on a board. With no names, a few to suggest:
-- the artists people on that board are talking about, then the ones you've played or saved lately.
create or replace function public.find_artists(p_scope text, p_names text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v text := app.me(); at bigint := app.now_ms();
begin
  if v is null then return '[]'::jsonb; end if;
  if coalesce(cardinality(p_names), 0) > 0 then
    return (select coalesce(jsonb_agg(jsonb_build_object('name', n.name, 'threads', (
        select count(*)::integer from app.threads t
        where t.artist_key = lower(n.name) and app.in_scope(t.city, p_scope) and t.created_at <= at and not app.blocked(v, t.user_id)),
      'artworkUrl', null) order by n.i), '[]'::jsonb)
      from (select trim(x) as name, i from unnest(p_names[1:12]) with ordinality as u(x, i) where trim(x) <> '') n);
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'threads', c.threads,
      'artworkUrl', (select max(tr.artwork_url) from app.tracks tr where lower(tr.artist) = c.k))
      order by c.mine, c.threads desc, c.recent desc), '[]'::jsonb)
    from (
      select * from (
        select distinct on (k) * from (
          select t.artist_key as k, min(t.artist) as name, count(*)::integer as threads, false as mine, max(t.created_at) as recent
            from app.threads t
            where app.in_scope(t.city, p_scope) and t.created_at <= at and not app.blocked(v, t.user_id)
            group by t.artist_key
          union all
          select lower(tr.artist), min(tr.artist), 0, true, max(m.w)
            from (select track_id, started_at as w from app.plays where user_id = v and started_at > at - 2592000000 and started_at <= at
                  union all select track_id, saved_at from app.saves where user_id = v and saved_at > at - 2592000000) m
            join app.tracks tr on tr.id = m.track_id
            group by lower(tr.artist)
        ) a order by k, mine
      ) d order by mine, threads desc, recent desc limit 8
    ) c);
end $$;

create or replace function public.get_thread(p_thread text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v text := app.me(); at bigint := app.now_ms(); t app.threads;
begin
  if v is null or p_thread !~ '^\d+$' then return null; end if;
  select * into t from app.threads where id = p_thread::bigint and created_at <= at;
  if not found or app.blocked(v, t.user_id) then return null; end if;
  return jsonb_build_object(
    'id', t.id::text, 'artist', t.artist, 'city', t.city, 'title', t.title, 'body', t.body,
    'starter', app.person_by_id(t.user_id), 'startedAt', t.created_at,
    'replies', (select coalesce(jsonb_agg(
        jsonb_build_object('id', r.id::text, 'person', app.person_by_id(r.user_id), 'body', r.body, 'track', app.track_by_id(r.track_id), 'at', r.created_at)
        order by r.created_at, r.id), '[]'::jsonb) from app.replies r where r.thread_id = t.id and r.created_at <= at and not app.blocked(v, r.user_id)));
end $$;

create or replace function public.start_thread(p_artist text, p_title text, p_body text) returns text
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); title text := trim(coalesce(p_title, '')); name text := trim(coalesce(p_artist, '')); tid bigint;
begin
  perform app.need_member();
  if title = '' or name = '' then raise exception 'needs-title'; end if;
  if (select count(*) from app.threads where user_id = v and created_at > app.now_ms() - 86400000) >= 5 then raise exception 'too-many'; end if;
  insert into app.threads (artist_key, artist, city, user_id, title, body, created_at)
  values (lower(name), left(name, 200), (select home_city from app.profiles where id = v), v, left(title, 120), left(trim(coalesce(p_body, '')), 600), app.now_ms())
  returning id into tid;
  return tid::text;
end $$;

create or replace function public.reply_to_thread(p_thread text, p_body text, p_track jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); body text := trim(coalesce(p_body, '')); tid text;
begin
  perform app.need_member();
  if body = '' and (p_track is null or jsonb_typeof(p_track) = 'null') then return; end if;
  if (select count(*) from app.replies where user_id = v and created_at > app.now_ms() - 86400000) >= 60 then raise exception 'too-many'; end if;
  if p_thread !~ '^\d+$' or not exists (select 1 from app.threads where id = p_thread::bigint) then raise exception 'thread-gone'; end if;
  if p_track is not null and jsonb_typeof(p_track) <> 'null' then tid := app.put_track(p_track); end if;
  insert into app.replies (thread_id, user_id, body, track_id, created_at) values (p_thread::bigint, v, left(body, 1000), tid, app.now_ms());
end $$;

-- ---------------------------------------------------------------------------
-- safety: block, report, delete your account
-- ---------------------------------------------------------------------------

-- Block someone. From then on neither of you sees the other anywhere: not
-- nearby, not in the city feed, not in threads, not in rooms. Their songs and
-- chat disappear from your inbox. They are not told, and nothing on their side
-- says it happened.
create or replace function public.block_person(p_person text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  if p_person = v then raise exception 'self'; end if;
  if not exists (select 1 from app.profiles where id = p_person) then raise exception 'unknown-person'; end if;
  insert into app.blocks (user_id, blocked_id, created_at) values (v, p_person, app.now_ms()) on conflict do nothing;
  perform app.unsign(v, p_person);
  perform app.unsign(p_person, v);
  delete from app.post_likes l using app.posts p
    where p.id = l.post_id and ((l.user_id = v and p.user_id = p_person) or (l.user_id = p_person and p.user_id = v));
  delete from app.tape_likes l using app.tapes p
    where p.id = l.tape_id and ((l.user_id = v and p.user_id = p_person) or (l.user_id = p_person and p.user_id = v));
  delete from app.friends where (from_id = v and to_id = p_person) or (from_id = p_person and to_id = v);
end $$;

create or replace function public.unblock_person(p_person text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  delete from app.blocks where user_id = v and blocked_id = p_person;
end $$;

-- The people you have blocked, newest first.
create or replace function public.get_blocked() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(app.person_json(p) order by b.created_at desc), '[]'::jsonb)
  from app.blocks b join app.profiles p on p.id = b.blocked_id where b.user_id = app.me()
$$;

-- Report someone. p_context says what it is about: {"kind": "chat" | "message" |
-- "post" | "thread" | "reply" | "room", "id": "..."} or null for the person in
-- general ("message" and "reply" point at one thing they wrote). The copy
-- that is kept is taken here, from the database, never from what the app sends.
create or replace function public.report_person(p_person text, p_reason text, p_note text, p_context jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v text := app.need_me(); at bigint := app.now_ms(); about app.profiles;
  kind text := p_context ->> 'kind'; cid text := p_context ->> 'id'; copy jsonb; chat_id bigint;
begin
  if p_person = v then raise exception 'self'; end if;
  select * into about from app.profiles where id = p_person;
  if not found then raise exception 'unknown-person'; end if;
  if p_reason is null or p_reason not in ('harassment', 'hate', 'sexual', 'spam', 'impersonation', 'underage', 'other') then raise exception 'bad-reason'; end if;
  if (select count(*) from app.reports where reporter_id = v and created_at > at - 86400000) >= 20 then raise exception 'too-many-reports'; end if;

  copy := jsonb_build_object('profile', jsonb_build_object('name', about.name, 'tagline', about.tagline, 'bio', about.bio));
  if kind = 'chat' and cid ~ '^[0-9]+$' then
    -- only a conversation the reporter is actually in
    if exists (select 1 from app.requests q where q.id = cid::bigint and (q.from_id = v or q.to_id = v) and (q.from_id = p_person or q.to_id = p_person)) then
      copy := copy || jsonb_build_object('kind', 'chat', 'id', cid, 'opener', (select q.note from app.requests q where q.id = cid::bigint),
        'messages', (select coalesce(jsonb_agg(jsonb_build_object('from', m.from_id, 'body', m.body, 'at', m.created_at) order by m.created_at, m.id), '[]'::jsonb)
                     from (select * from app.messages where request_id = cid::bigint order by created_at desc, id desc limit 30) m));
    end if;
  elsif kind = 'message' and cid ~ '^[0-9]+$' then
    -- one message of theirs, in a conversation the reporter is actually in, with what was said around it
    select m.request_id into chat_id from app.messages m join app.requests q on q.id = m.request_id
      where m.id = cid::bigint and m.from_id = p_person and (q.from_id = v or q.to_id = v);
    if chat_id is not null then
      copy := copy || jsonb_build_object('kind', 'message', 'id', cid, 'chat', chat_id::text,
        'reported', (select jsonb_build_object('body', m.body, 'track', m.track_id, 'at', m.created_at) from app.messages m where m.id = cid::bigint),
        'messages', (select coalesce(jsonb_agg(jsonb_build_object('from', m.from_id, 'body', m.body, 'at', m.created_at) order by m.created_at, m.id), '[]'::jsonb)
                     from (select * from app.messages where request_id = chat_id order by created_at desc, id desc limit 30) m));
    end if;
  elsif kind = 'reply' and cid ~ '^[0-9]+$' then
    copy := copy || coalesce((select jsonb_build_object('kind', 'reply', 'id', cid, 'thread', r.thread_id::text, 'title', t.title, 'body', r.body, 'track', r.track_id)
                              from app.replies r join app.threads t on t.id = r.thread_id
                              where r.id = cid::bigint and r.user_id = p_person), '{}'::jsonb);
  elsif kind = 'comment' and cid ~ '^[0-9]+$' then
    copy := copy || coalesce((select jsonb_build_object('kind', 'comment', 'id', cid, 'matchup', c.matchup_id::text, 'bracket', c.bracket_id::text, 'post', c.post_id::text, 'tape', c.tape_id::text, 'body', c.body, 'track', c.track_id)
                              from app.bracket_talk c where c.id = cid::bigint and c.user_id = p_person), '{}'::jsonb);
  elsif kind = 'jam' and cid ~ '^[0-9]+$' then
    -- one message of theirs in a jam, with what was said around it
    copy := copy || coalesce((select jsonb_build_object('kind', 'jam', 'id', cid, 'jam', m.jam_id::text, 'name', j.name, 'body', m.body,
                                'messages', (select coalesce(jsonb_agg(jsonb_build_object('from', x.user_id, 'body', x.body, 'at', x.created_at) order by x.created_at, x.id), '[]'::jsonb)
                                             from (select * from app.jam_messages where jam_id = m.jam_id and id <= m.id order by id desc limit 20) x))
                              from app.jam_messages m join app.jams j on j.id = m.jam_id where m.id = cid::bigint and m.user_id = p_person), '{}'::jsonb);
  elsif kind = 'post' and cid ~ '^[0-9]+$' then
    copy := copy || coalesce((select jsonb_build_object('kind', 'post', 'id', cid, 'note', p.note, 'track', p.track_id)
                              from app.posts p where p.id = cid::bigint and p.user_id = p_person), '{}'::jsonb);
  elsif kind = 'tape' and cid ~ '^[0-9]+$' then
    copy := copy || coalesce((select jsonb_build_object('kind', 'tape', 'id', cid, 'title', t.title, 'note', t.note, 'link', t.link, 'cover', t.cover)
                              from app.tapes t where t.id = cid::bigint and t.user_id = p_person), '{}'::jsonb);
  elsif kind = 'thread' and cid ~ '^[0-9]+$' then
    copy := copy || jsonb_build_object('kind', 'thread', 'id', cid,
      'title', (select t.title from app.threads t where t.id = cid::bigint),
      'theirs', (select coalesce(jsonb_agg(x.body), '[]'::jsonb) from (
          select t.body from app.threads t where t.id = cid::bigint and t.user_id = p_person
          union all
          select r.body from app.replies r where r.thread_id = cid::bigint and r.user_id = p_person) x));
  elsif kind = 'room' then
    copy := copy || jsonb_build_object('kind', 'room', 'room', (select r.doc from app.rooms r where r.user_id = p_person));
  end if;

  insert into app.reports (reporter_id, about_id, about_handle, reason, note, context, created_at)
  values (v, p_person, about.handle, p_reason, left(trim(coalesce(p_note, '')), 1000), copy, at);
end $$;

-- Delete your account and everything of yours: profile, room, crate, listening,
-- songs sent and received, chats (for both people), city posts, threads you
-- started (with their replies), replies, guestbook signatures, blocks, and the
-- login itself. It cannot be undone.
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); p app.profiles;
begin
  select * into p from app.profiles where id = v;
  if p.seeded then raise exception 'resident'; end if;
  perform app.unsign(null, v);
  delete from app.profiles where id = v;
  if p.auth_id is not null then delete from auth.users where id = p.auth_id; end if;
end $$;

-- ---------------------------------------------------------------------------
-- change notices (what makes updates arrive at once)
-- ---------------------------------------------------------------------------
-- When something changes, the database sends a tiny notice over Supabase
-- Realtime to the phones it concerns, and they ask for the new data the normal
-- way, through the functions above. A notice says only what KIND of thing
-- changed ("inbox", "nearby", "city", "artist", "room"). It never carries a
-- song, a message, a name or a place, so there is nothing in it to protect
-- beyond who may hear it. ("typing" is its own event and says only which chat:
-- see say_typing.)
--   person:<your id>   only you
--   area:<area id>     only people currently placed in that area
--   city:<city>        anyone signed in (the city feed is open to them anyway)

create or replace function app.slug(s text) returns text
language sql immutable set search_path = '' as $$
  select trim(both '-' from regexp_replace(lower(coalesce(s, '')), '[^a-z0-9]+', '-', 'g'))
$$;

-- Send one notice. The same notice is sent at most once per transaction, and a
-- failure to send never undoes the change that caused it.
create or replace function app.tell(topic text, what text) returns void
language plpgsql security definer set search_path = '' as $$
declare key text; told text := coalesce(current_setting('earshot.told', true), '');
begin
  if topic is null or what is null then return; end if;
  key := chr(10) || topic || '|' || what || chr(10);
  if position(key in told) > 0 then return; end if;
  perform set_config('earshot.told', told || key, true);
  begin
    -- 'chat' is said as an 'inbox' with a detail: apps from before it would reload everything on a kind they don't know
    perform realtime.send(case when what = 'chat' then '{"what":"inbox","only":"chat"}'::jsonb else jsonb_build_object('what', what) end, 'changed', topic, true);
  exception when others then null;
  end;
end $$;

-- Tell the other person in a chat that you're typing. Nothing is kept in earshot's own tables, and what you're typing isn't sent.
-- Its own event, not 'changed': apps from before this would reload every screen on a notice they don't know.
-- shortcut: no limit on how often; the app asks at most every 3 seconds. Add one if someone floods it.
create or replace function public.say_typing(p_chat text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); other text;
begin
  if p_chat !~ '^\d{1,18}$' then return; end if;
  select case when from_id = v then to_id else from_id end into other
    from app.requests where id = p_chat::bigint and status = 'accepted' and (from_id = v or to_id = v);
  if other is null or app.blocked(v, other) then return; end if;
  begin
    perform realtime.send(jsonb_build_object('chat', p_chat), 'typing', 'person:' || other, true);
  exception when others then null;
  end;
end $$;

create or replace function app.on_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.tell('person:' || new.to_id, 'inbox');
  -- Declining is silent. The sender is not sent so much as a blank "something changed".
  if tg_op = 'INSERT' or new.status <> 'declined' then
    perform app.tell('person:' || new.from_id, 'inbox');
  end if;
  return null;
end $$;

create or replace function app.on_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare q app.requests;
begin
  select * into q from app.requests where id = new.request_id;
  perform app.tell('person:' || q.from_id, 'chat');
  perform app.tell('person:' || q.to_id, 'chat');
  return null;
end $$;

create or replace function app.on_play() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' then perform app.tell('area:' || old.area_id, 'nearby'); end if;
  if tg_op <> 'DELETE' then perform app.tell('area:' || new.area_id, 'nearby'); end if;
  return null;
end $$;

create or replace function app.on_post() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then perform app.tell('city:' || app.slug(old.city), 'city');
  else perform app.tell('city:' || app.slug(new.city), 'city');
  end if;
  return null;
end $$;

create or replace function app.on_thread() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.tell('city:' || app.slug(new.city), 'artist');
  return null;
end $$;

create or replace function app.on_reply() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.tell('city:' || app.slug((select t.city from app.threads t where t.id = new.thread_id)), 'artist');
  return null;
end $$;

create or replace function app.on_room() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.tell('person:' || new.user_id, 'room');
  return null;
end $$;

drop trigger if exists tell_request on app.requests;
create trigger tell_request after insert or update on app.requests for each row execute function app.on_request();
drop trigger if exists tell_message on app.messages;
create trigger tell_message after insert on app.messages for each row execute function app.on_message();
drop trigger if exists tell_play on app.plays;
create trigger tell_play after insert or update or delete on app.plays for each row execute function app.on_play();
drop trigger if exists tell_post on app.posts;
create trigger tell_post after insert or delete on app.posts for each row execute function app.on_post();
drop trigger if exists tell_thread on app.threads;
create trigger tell_thread after insert on app.threads for each row execute function app.on_thread();
drop trigger if exists tell_reply on app.replies;
create trigger tell_reply after insert on app.replies for each row execute function app.on_reply();
drop trigger if exists tell_room on app.rooms;
create trigger tell_room after insert or update on app.rooms for each row execute function app.on_room();

-- Whether the caller may listen on a notice channel. Realtime asks this when a
-- phone joins one.
create or replace function public.may_listen(p_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select p_topic = 'person:' || p.id
        or (p.area_id is not null and p_topic = 'area:' || p.area_id)
        or p_topic like 'city:%'
    from app.profiles p where p.id = app.me()), false)
$$;

do $$
begin
  if to_regclass('realtime.messages') is not null then
    drop policy if exists "earshot: hear your own notices" on realtime.messages;
    create policy "earshot: hear your own notices" on realtime.messages
      for select to authenticated
      using (realtime.messages.extension = 'broadcast' and public.may_listen((select realtime.topic())));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- report alerts: an email for every new report
-- ---------------------------------------------------------------------------
-- Each new report is emailed to whoever runs earshot, through Resend. Nothing
-- is sent until two secrets exist in Supabase's encrypted store (Vault). Run
-- these once in the SQL editor, with your own values; never put them in a file:
--
--   select vault.create_secret('re_your_resend_key', 'resend_api_key');
--   select vault.create_secret('you@example.com', 'report_alert_to');
--
-- With no domain of your own, Resend only delivers to the address the Resend
-- account was made with, so report_alert_to must be that address.
-- It carries only the report's number and reason. Who said what stays in the
-- database, where deleting an account reaches it and a mailbox doesn't keep it.
-- The email is queued and sent after the report is saved: a slow or failed
-- email never stops a report. Failures show up in net._http_response.

do $$
begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net is not available here, so report emails are off: %', sqlerrm;
end $$;

create or replace function app.alert_report() returns trigger
language plpgsql security definer set search_path = '' as $$
declare key text; send_to text;
begin
  begin
    select decrypted_secret into key from vault.decrypted_secrets where name = 'resend_api_key';
    select decrypted_secret into send_to from vault.decrypted_secrets where name = 'report_alert_to';
    if coalesce(key, '') = '' or coalesce(send_to, '') = '' then return null; end if;
    perform net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || key, 'Content-Type', 'application/json'),
      body := jsonb_build_object(
        'from', 'earshot reports <onboarding@resend.dev>',
        'to', jsonb_build_array(send_to),
        'subject', 'earshot report ' || new.id || ' (' || new.reason || ')',
        'text',
          'There is a new report on earshot.' || chr(10) || chr(10)
          || 'Report number: ' || new.id || chr(10)
          || 'Reason: ' || new.reason || chr(10) || chr(10)
          || 'Read it in the Supabase SQL editor:' || chr(10)
          || 'select * from app.reports where id = ' || new.id || ';' || chr(10) || chr(10)
          || 'When it is dealt with, mark it there too:' || chr(10)
          || 'update app.reports set handled = true where id = ' || new.id || ';'));
  exception when others then
    raise warning 'report % was saved, but its email could not be queued: %', new.id, sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists alert_report on app.reports;
create trigger alert_report after insert on app.reports for each row execute function app.alert_report();

-- ---------------------------------------------------------------------------
-- push notifications
-- ---------------------------------------------------------------------------
-- A phone is told about a song sent to you, a yes to a song you sent, a new
-- message in a chat, a signed guestbook, and how the brackets you're in are
-- going (further down). Never who is nearby,
-- never a no. The text names the person and the song, but never quotes a
-- message, so nothing private shows on a locked screen.
-- Sending goes through Expo's push service, queued by pg_net after the change is
-- saved, so a failed notification never undoes anything. No secret is needed.

create or replace function public.register_push_token(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  if p_token is null or length(p_token) > 200 or not (p_token like 'ExponentPushToken[%]' or p_token like 'ExpoPushToken[%]') then
    raise exception 'bad-token';
  end if;
  insert into app.push_tokens (token, user_id, updated_at) values (p_token, v, app.now_ms())
    on conflict (token) do update set user_id = excluded.user_id, updated_at = excluded.updated_at;
end $$;

-- Logging out stops this phone being notified for that account.
create or replace function public.forget_push_token(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from app.push_tokens where token = p_token and user_id = app.me()
$$;

-- p_quiet: no sound, so it still shows on the lock screen but doesn't buzz.
drop function if exists app.push(text, text, text, text);
create or replace function app.push(p_to text, p_title text, p_body text, p_url text, p_quiet boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare messages jsonb;
begin
  begin
    select jsonb_agg(jsonb_build_object(
        'to', t.token, 'title', p_title, 'body', p_body, 'data', jsonb_build_object('url', p_url),
        'channelId', 'default', 'priority', 'high') || case when p_quiet then '{}'::jsonb else jsonb_build_object('sound', 'default') end)
      into messages from app.push_tokens t where t.user_id = p_to;
    if messages is null then return; end if;
    -- shortcut: tokens Expo reports as dead (DeviceNotRegistered) are not pruned; they're replaced when the phone registers again
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json'),
      body := messages);
  exception when others then
    raise warning 'a notification for % could not be queued: %', p_to, sqlerrm;
  end;
end $$;

create or replace function app.push_on_request() returns trigger
language plpgsql security definer set search_path = '' as $$
declare sender text; receiver text; song text;
begin
  select coalesce(t.title, 'a song') into song from app.tracks t where t.id = new.track_id;
  if tg_op = 'INSERT' then
    if not (select notify_songs from app.profiles where id = new.to_id) then return null; end if;
    select name into sender from app.profiles where id = new.from_id;
    perform app.push(new.to_id, coalesce(sender, 'Someone') || case new.reply when 'post' then ' messaged you about your post' when 'guestbook' then ' messaged you about your guestbook note' else ' sent you a song' end, coalesce(song, 'a song') || '. Yes, or let it pass.', '/inbox');
  elsif old.status = 'pending' and new.status = 'accepted' then
    -- a no is never announced; only a yes is
    if not (select notify_songs from app.profiles where id = new.from_id) or app.i_blocked(new.from_id, new.to_id) then return null; end if;
    select name into receiver from app.profiles where id = new.to_id;
    perform app.push(new.from_id, coalesce(receiver, 'They') || ' said yes', 'To ' || coalesce(song, 'your song') || '. Your chat is open.', '/chat/' || new.id);
  end if;
  return null;
end $$;

create or replace function app.push_on_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare q app.requests; other text; sender text;
begin
  select * into q from app.requests where id = new.request_id;
  other := case when new.from_id = q.from_id then q.to_id else q.from_id end;
  if app.i_blocked(other, new.from_id) then return null; end if; -- blocked people's messages are never shown, so never announced
  if not (select notify_messages from app.profiles where id = other) then return null; end if;
  if exists (select 1 from app.chat_mutes where request_id = new.request_id and user_id = other) then return null; end if;
  -- every message buzzes, however quickly they come; send_message refuses more than thirty a minute
  select name into sender from app.profiles where id = new.from_id;
  -- the message itself, cut short; iPhone's own "Show Previews" setting decides whether the lock screen shows it
  perform app.push(other, coalesce(sender, 'Someone'),
    case when new.track_id is not null then 'Sent you a song.'
         when length(new.body) > 180 then left(new.body, 179) || '…'
         else new.body end,
    '/chat/' || new.request_id);
  return null;
end $$;

drop trigger if exists push_request on app.requests;
create trigger push_request after insert or update on app.requests for each row execute function app.push_on_request();
drop trigger if exists push_message on app.messages;
create trigger push_message after insert on app.messages for each row execute function app.push_on_message();

-- Brackets: a matchup is settled, so everyone who voted in it hears how their pick did. Not when catching up on one
-- that closed a while ago, so a quiet spell never ends in a pile of them.
create or replace function app.push_on_result() returns trigger
language plpgsql security definer set search_path = '' as $$
declare br app.brackets; w text; l text; final boolean; tail text; v record;
begin
  if old.winner is not null or new.winner is null then return null; end if;
  select * into br from app.brackets where id = new.bracket_id;
  if app.now_ms() - (br.starts_at + app.matchup_play(br.rounds, new.round, new.slot) * br.round_ms) > 3600000 then return null; end if;
  select case br.kind when 'artist' then t.artist else t.title end into w
    from app.bracket_entries e join app.tracks t on t.id = e.track_id where e.id = new.winner;
  select case br.kind when 'artist' then t.artist else t.title end into l
    from app.bracket_entries e join app.tracks t on t.id = e.track_id where e.id = case when new.winner = new.a then new.b else new.a end;
  final := new.round = br.rounds;
  tail := case when final then '' else ' The next matchup is open.' end;
  for v in select bv.user_id, bv.pick from app.bracket_votes bv join app.profiles p on p.id = bv.user_id and p.notify_brackets
           where bv.matchup_id = new.id loop
    if v.pick = new.winner then
      perform app.push(v.user_id, case when final then 'Your pick won the bracket' else 'Your pick went through' end,
        coalesce(w, 'Yours') || ' beat ' || coalesce(l, 'the other one') || case when final then ' in the final.' else '.' end || tail, '/bracket');
    else
      perform app.push(v.user_id, case when final then 'Your pick lost the final' else 'Your pick is out' end,
        coalesce(l, 'Yours') || ' lost to ' || coalesce(w, 'the other one') || '.' || tail, '/bracket');
    end if;
  end loop;
  return null;
end $$;

-- Brackets: someone replied to your comment. One buzz per comment an hour, however many replies pile in.
-- City posts and tapes: someone commented on yours, or replied to your comment there (the "likes" switch covers both).
create or replace function app.push_on_talk() returns trigger
language plpgsql security definer set search_path = '' as $$
declare author text; sender text;
begin
  if new.post_id is not null or new.tape_id is not null then
    perform app.push_on_post_talk(new);
    return null;
  end if;
  if new.guest_room is not null then
    -- the other one of the two, under the Guestbook switch; one buzz every ten minutes for the same entry
    author := case when new.user_id = new.guest_room then new.guest_signer else new.guest_room end;
    if not (select notify_guestbook from app.profiles where id = author) then return null; end if;
    if exists (select 1 from app.bracket_talk t where t.guest_room = new.guest_room and t.guest_signer = new.guest_signer and t.id <> new.id
               and t.user_id = new.user_id and t.created_at > new.created_at - 600000 and t.created_at <= new.created_at) then
      return null;
    end if;
    select name into sender from app.profiles where id = new.user_id;
    perform app.push(author, coalesce(sender, 'Someone') || case when new.user_id = new.guest_room then ' replied to your guestbook note' else ' replied about their guestbook note' end,
      case when length(new.body) > 180 then left(new.body, 179) || '…' else new.body end, '/guestbook/' || new.guest_room || '?from=' || new.guest_signer);
    return null;
  end if;
  if new.parent_id is null then return null; end if;
  select user_id into author from app.bracket_talk where id = new.parent_id;
  if author is null or author = new.user_id or app.i_blocked(author, new.user_id) then return null; end if;
  if not (select notify_brackets from app.profiles where id = author) then return null; end if;
  if exists (select 1 from app.bracket_talk t where t.parent_id = new.parent_id and t.id <> new.id and t.user_id <> author
             and t.created_at > new.created_at - 3600000 and t.created_at <= new.created_at) then
    return null;
  end if;
  select name into sender from app.profiles where id = new.user_id;
  perform app.push(author, coalesce(sender, 'Someone') || ' replied to you',
    case when length(new.body) > 180 then left(new.body, 179) || '…' else new.body end, '/bracket');
  return null;
end $$;

create or replace function app.push_on_post_talk(c app.bracket_talk) returns void
language plpgsql security definer set search_path = '' as $$
declare who text; sender text; said text; asked boolean;
begin
  -- a comment buzzes the author of the post or tape; a reply buzzes whoever wrote the comment it's under
  if c.tape_id is not null then select user_id, asking into who, asked from app.tapes where id = c.tape_id; end if;
  if c.parent_id is null then
    if c.tape_id is null then select user_id into who from app.posts where id = c.post_id; end if;
  else select user_id into who from app.bracket_talk where id = c.parent_id;
  end if;
  if who is null or who = c.user_id or app.i_blocked(who, c.user_id) then return; end if;
  if not (select notify_likes from app.profiles where id = who) then return; end if;
  -- one buzz an hour for the same post or comment, however many pile in
  if exists (select 1 from app.bracket_talk t where (t.post_id = c.post_id or t.tape_id = c.tape_id) and t.id <> c.id and t.user_id <> who
             and t.parent_id is not distinct from c.parent_id
             and t.created_at > c.created_at - 3600000 and t.created_at <= c.created_at) then
    return;
  end if;
  select name into sender from app.profiles where id = c.user_id;
  said := case when length(c.body) > 180 then left(c.body, 179) || '…' when c.body <> '' then c.body
    else (select t.title || ' by ' || t.artist from app.tracks t where t.id = c.track_id) end;
  perform app.push(who, coalesce(sender, 'Someone') || case when c.parent_id is not null then ' replied to you' when asked then ' answered you'
      when c.tape_id is not null then ' replied to your tape' else ' commented on your post' end,
    said, case when c.tape_id is null then '/comments/' || c.post_id else '/tape/' || c.tape_id end);
end $$;

drop trigger if exists push_result on app.bracket_matchups;
create trigger push_result after update of winner on app.bracket_matchups for each row execute function app.push_on_result();
drop trigger if exists push_talk on app.bracket_talk;
create trigger push_talk after insert on app.bracket_talk for each row execute function app.push_on_talk();

-- ---------------------------------------------------------------------------
-- songs that found each other
-- ---------------------------------------------------------------------------
-- When two people in the same area play the same song within twelve hours,
-- both are told about the other: "Ben Ito near The Annex played Pink Moon this
-- afternoon. So did you." Tapping it opens their room.
-- Names are shown, so it only ever matches two people who have BOTH switched
-- it on, and only songs both of them played on air, which Nearby already
-- showed. The only place named is the area they share. Quiet by design: once
-- per song per day, three a day at most.

-- The names of the areas, the same list as src/data/areas.ts (a test checks they match).
create or replace function app.area_name(p_id text) returns text
language sql immutable set search_path = '' as $$
  select coalesce((select v.name from (values
    ('to-downtown', 'Downtown core'),
    ('to-queen-west', 'Queen West'),
    ('to-kensington', 'Kensington & Chinatown'),
    ('to-annex', 'The Annex'),
    ('to-yorkville', 'U of T & Yorkville'),
    ('to-little-italy', 'Little Italy'),
    ('to-liberty', 'Liberty Village'),
    ('to-parkdale', 'Parkdale'),
    ('to-roncy', 'Roncesvalles & High Park'),
    ('to-junction', 'The Junction'),
    ('to-st-clair', 'St. Clair West'),
    ('to-leslieville', 'Leslieville'),
    ('to-danforth', 'The Danforth'),
    ('to-east-york', 'East York'),
    ('to-beaches', 'The Beaches'),
    ('to-yonge-eg', 'Yonge & Eglinton'),
    ('to-north-york', 'North York Centre'),
    ('to-york-u', 'York University'),
    ('to-scarborough', 'Scarborough Town Centre'),
    ('to-etobicoke', 'Etobicoke lakeshore'),
    ('va-vmc', 'Vaughan Metropolitan Centre'),
    ('va-woodbridge', 'Woodbridge'),
    ('va-maple', 'Maple'),
    ('va-thornhill', 'Thornhill'),
    ('mi-square-one', 'Square One'),
    ('mi-port-credit', 'Port Credit'),
    ('br-downtown', 'Downtown Brampton'),
    ('br-bramalea', 'Bramalea'),
    ('ma-unionville', 'Unionville'),
    ('rh-centre', 'Richmond Hill Centre'),
    ('oa-downtown', 'Downtown Oakville')
  ) v(id, name) where v.id = p_id),
  -- named by the phone's geocoder: "nb:US|NY|Brooklyn|Williamsburg"
  case when p_id like 'nb:%' then coalesce(nullif(split_part(p_id, '|', 4), ''), nullif(split_part(p_id, '|', 3), '')) end, 'you')
$$;

-- The time zone an area is in, for saying "this evening". By country, and by state or province where a country has
-- several; the GTA and anything unknown is Toronto.
-- shortcut: one zone per state or province (most of Indiana, Idaho's north and so on are an hour off), split them if anyone notices.
create or replace function app.area_zone(p_id text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_id not like 'nb:%' then 'America/Toronto'
    -- outside North America first: the short forms repeat (WA is Western Australia there, Washington here)
    when p_id like 'nb:GB|%' then 'Europe/London'
    when p_id like 'nb:IE|%' then 'Europe/Dublin'
    when p_id like 'nb:SG|%' then 'Asia/Singapore'
    when p_id like 'nb:AE|%' then 'Asia/Dubai'
    when p_id like 'nb:DE|%' then 'Europe/Berlin'
    when p_id like 'nb:FR|%' then 'Europe/Paris'
    when p_id like 'nb:AT|%' then 'Europe/Vienna'
    when p_id like 'nb:NO|%' then 'Europe/Oslo'
    when p_id like 'nb:PL|%' then 'Europe/Warsaw'
    when p_id like 'nb:IN|%' then 'Asia/Kolkata'
    when p_id like 'nb:PK|%' then 'Asia/Karachi'
    when p_id like 'nb:PH|%' then 'Asia/Manila'
    when p_id like 'nb:NL|%' then 'Europe/Amsterdam'
    when p_id like 'nb:SE|%' then 'Europe/Stockholm'
    when p_id like 'nb:DK|%' then 'Europe/Copenhagen'
    when p_id like 'nb:FI|%' then 'Europe/Helsinki'
    when p_id like 'nb:MY|%' then 'Asia/Kuala_Lumpur'
    when p_id like 'nb:CO|%' then 'America/Bogota'
    when p_id like 'nb:IT|%' then 'Europe/Rome'
    when p_id like 'nb:BE|%' then 'Europe/Brussels'
    when p_id like 'nb:CH|%' then 'Europe/Zurich'
    when p_id like 'nb:CZ|%' then 'Europe/Prague'
    when p_id like 'nb:RO|%' then 'Europe/Bucharest'
    when p_id like 'nb:GR|%' then 'Europe/Athens'
    when p_id like 'nb:AR|%' then 'America/Argentina/Buenos_Aires'
    when p_id like 'nb:PE|%' then 'America/Lima'
    -- Aysén has its own zone since 2025, the same time as Punta Arenas, which every database knows
    when p_id like 'nb:CL|%' then case when split_part(p_id, '|', 2) in ('AI','MA') then 'America/Punta_Arenas' else 'America/Santiago' end
    -- shortcut: one zone a state; Ciudad Juárez and the Tamaulipas border keep US summer time, so they're an hour out for part of the year
    when p_id like 'nb:MX|%' then case split_part(p_id, '|', 2)
      when 'BCN' then 'America/Tijuana' when 'SON' then 'America/Hermosillo' when 'ROO' then 'America/Cancun'
      when 'BCS' then 'America/Mazatlan' when 'SIN' then 'America/Mazatlan' when 'NAY' then 'America/Mazatlan' else 'America/Mexico_City' end
    when p_id like 'nb:BR|%' then case split_part(p_id, '|', 2)
      when 'AM' then 'America/Manaus' when 'RR' then 'America/Boa_Vista' when 'RO' then 'America/Porto_Velho'
      when 'MT' then 'America/Cuiaba' when 'MS' then 'America/Campo_Grande' when 'AC' then 'America/Rio_Branco' else 'America/Sao_Paulo' end
    when p_id like 'nb:NZ|%' then 'Pacific/Auckland'
    when p_id like 'nb:ES|%' then case split_part(p_id, '|', 2) when 'CN' then 'Atlantic/Canary' else 'Europe/Madrid' end
    when p_id like 'nb:PT|%' then case split_part(p_id, '|', 2) when '20' then 'Atlantic/Azores' else 'Europe/Lisbon' end
    when p_id like 'nb:AU|%' then case split_part(p_id, '|', 2)
      when 'WA' then 'Australia/Perth' when 'SA' then 'Australia/Adelaide' when 'NT' then 'Australia/Darwin'
      when 'QLD' then 'Australia/Brisbane' when 'TAS' then 'Australia/Hobart' else 'Australia/Sydney' end
    when split_part(p_id, '|', 2) in ('BC','WA','OR','CA','NV') then 'America/Los_Angeles'
    when split_part(p_id, '|', 2) in ('AB','NT','MT','WY','CO','UT','NM','ID') then 'America/Edmonton'
    when split_part(p_id, '|', 2) in ('YT') then 'America/Whitehorse'
    when split_part(p_id, '|', 2) in ('AZ') then 'America/Phoenix'
    when split_part(p_id, '|', 2) in ('SK') then 'America/Regina'
    when split_part(p_id, '|', 2) in ('MB','NU','ND','SD','NE','KS','OK','TX','MN','IA','MO','AR','LA','WI','IL','MS','AL','TN') then 'America/Chicago'
    when split_part(p_id, '|', 2) in ('NS','NB','PE') then 'America/Halifax'
    when split_part(p_id, '|', 2) in ('NL') then 'America/St_Johns'
    when split_part(p_id, '|', 2) in ('AK') then 'America/Anchorage'
    when split_part(p_id, '|', 2) in ('HI') then 'Pacific/Honolulu'
    else 'America/Toronto' end
$$;

-- "just now", "this morning", "this afternoon", "this evening", "last night", in the area's own time (Toronto's by default).
drop function if exists app.when_words(bigint, bigint);
create or replace function app.when_words(p_at bigint, p_now bigint, p_zone text default 'America/Toronto') returns text
language sql immutable set search_path = '' as $$
  select case
    when p_now - p_at < 1800000 then 'just now'
    when (to_timestamp(p_at / 1000.0) at time zone p_zone)::date < (to_timestamp(p_now / 1000.0) at time zone p_zone)::date then 'last night'
    when extract(hour from to_timestamp(p_at / 1000.0) at time zone p_zone) < 5 then 'in the small hours'
    when extract(hour from to_timestamp(p_at / 1000.0) at time zone p_zone) < 12 then 'this morning'
    when extract(hour from to_timestamp(p_at / 1000.0) at time zone p_zone) < 17 then 'this afternoon'
    else 'this evening' end
$$;

create or replace function public.set_song_matches(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  update app.profiles set song_matches = coalesce(p_on, false) where id = v;
end $$;

-- Tell one person about one match with another, if they haven't heard enough today.
drop function if exists app.tell_match(text, text, text, bigint, bigint);
create or replace function app.tell_match(p_to text, p_other text, p_track text, p_area text, p_at bigint, p_now bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare song text; who text;
begin
  if exists (select 1 from app.song_matches where user_id = p_to and track_id = p_track and sent_at > p_now - 86400000) then return; end if;
  if (select count(*) from app.song_matches where user_id = p_to and sent_at > p_now - 86400000) >= 3 then return; end if;
  select title into song from app.tracks where id = p_track;
  select name into who from app.profiles where id = p_other;
  insert into app.song_matches (user_id, track_id, sent_at) values (p_to, p_track, p_now);
  perform app.push(p_to, 'songs that found each other',
    coalesce(who, 'Someone') || ' near ' || app.area_name(p_area) || ' played ' || coalesce(song, 'the same song') || ' ' || app.when_words(p_at, p_now, app.area_zone(p_area)) || '. So did you.',
    '/room/' || p_other);
end $$;

create or replace function app.match_on_play() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me app.profiles; other record; told_me boolean := false;
begin
  begin
    select * into me from app.profiles where id = new.user_id;
    -- you have to want this, and be on air, to be matched at all
    if new.area_id is null or not me.sharing or not me.song_matches then return null; end if;

    -- everyone here who wants it too and had the same song on air in the last twelve hours, latest first
    for other in
      select * from (
        select distinct on (pl.user_id) pl.user_id, pl.started_at from app.plays pl join app.profiles u on u.id = pl.user_id
        where pl.track_id = new.track_id and pl.area_id = new.area_id and pl.user_id <> new.user_id
          and u.sharing and u.song_matches
          and pl.started_at > new.started_at - 43200000 and pl.started_at <= new.started_at
          and not app.blocked(new.user_id, pl.user_id)
          and not app.jammed_together(new.user_id, pl.user_id) -- in a jam, the same song is the point
        order by pl.user_id, pl.started_at desc
      ) x order by x.started_at desc
    loop
      -- they hear about you, and you hear about the most recent of them
      perform app.tell_match(other.user_id, new.user_id, new.track_id, new.area_id, new.started_at, new.started_at);
      if not told_me then
        perform app.tell_match(new.user_id, other.user_id, new.track_id, new.area_id, other.started_at, new.started_at);
        told_me := true;
      end if;
    end loop;
  exception when others then
    raise warning 'song match for play % skipped: %', new.id, sqlerrm; -- a match is a nicety; the play must always save
  end;
  return null;
end $$;

drop trigger if exists match_play on app.plays;
create trigger match_play after insert on app.plays for each row execute function app.match_on_play();

-- ---------------------------------------------------------------------------
-- Last.fm, checked by the server
-- ---------------------------------------------------------------------------
-- The phone can only follow Last.fm while earshot is open. So the phone tells
-- the server the username you linked, and the lastfm-sync Edge Function asks
-- Last.fm every minute for everyone who is sharing, and puts on or takes off
-- their song here. Only that function (the service role) may call the two below.

create or replace function public.set_lastfm(p_user text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); u text := nullif(trim(coalesce(p_user, '')), '');
begin
  if u is not null and u !~ '^[A-Za-z][A-Za-z0-9_-]{1,14}$' then raise exception 'bad-username'; end if;
  update app.profiles set lastfm_user = u, lastfm_key = null, lastfm_track = null, lastfm_top = null, lastfm_top_all = null, lastfm_month = null, lastfm_top_at = 0, lastfm_live_at = 0
    where id = v and lastfm_user is distinct from u;
  if found then delete from app.twin_tastes where user_id = v; end if;
end $$;

-- The username being followed, so every phone on the account agrees and unlinking on one unlinks them all.
create or replace function public.get_lastfm() returns text
language sql security definer set search_path = '' as $$
  select lastfm_user from app.profiles where id = app.need_me()
$$;

-- The songs someone shows in earshot: their room (not the guestbook: those are visitors' picks) and, while
-- their room's "recently played" is showing, what they played on air in the last 90 days. Never off-air listening.
create or replace function app.shown_tracks(p text) returns setof text
language sql stable set search_path = '' as $$
  with doc as (select r.doc from app.rooms r where r.user_id = p),
  secs as (select s.value as s from doc, jsonb_array_elements(doc.doc -> 'sections') s)
  select e.value ->> 'trackId' from secs, jsonb_array_elements(case when s ->> 'kind' = 'intro' then s -> 'songs' else '[]'::jsonb end) e
  union select s ->> 'trackId' from secs where s ->> 'kind' = 'pinned'
  union select t.value #>> '{}' from secs, jsonb_array_elements(case when s ->> 'kind' in ('wall', 'shelf') then s -> 'trackIds' else '[]'::jsonb end) t
  union select n.value ->> 'trackId' from secs, jsonb_array_elements(case when s ->> 'kind' = 'liner' then s -> 'notes' else '[]'::jsonb end) n
  union select pl.track_id from app.plays pl
    where pl.user_id = p and pl.on_air and pl.started_at > app.now_ms() - 90 * 86400000::bigint
      and not exists (select 1 from secs where s ->> 'kind' = 'recent' and s ->> 'visibility' = 'hidden')
      and (not exists (select 1 from doc) or exists (select 1 from secs where s ->> 'kind' = 'recent'))
$$;

-- Their artists that are also in yours (any case), in their order: their most-played first with Last.fm.
create or replace function app.shared_artists(mine text[], theirs text[]) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(x.name order by x.i), '{}')
  from (select distinct on (lower(t.name)) t.name, t.i from unnest(theirs) with ordinality t(name, i)
        where lower(t.name) in (select lower(m) from unnest(mine) m) order by lower(t.name), t.i) x
$$;

-- The overlap sum: shared artists over the shorter list, square-rooted so a handful in common already reads
-- as something (0..1). Null when either side has fewer than 3 artists.
create or replace function app.overlap(mine text[], theirs text[]) returns numeric
language sql immutable set search_path = '' as $$
  select case when s >= 3 then sqrt(cardinality(app.shared_artists(mine, theirs))::numeric / s) end
  from (select least((select count(distinct lower(x)) from unnest(mine) x), (select count(distinct lower(x)) from unnest(theirs) x)) as s) z
$$;

-- The number people see for an overlap (0..1). Comparing two top-50 lists misses a lot of common ground, so the middle is
-- lifted most (50 reads as 65) and the ends hardly at all; it never changes who's closer, and never says 100.
create or replace function app.match_percent(s numeric) returns integer
language sql immutable strict set search_path = '' as $$ select least(99, round(100 * (s + 0.6 * s * (1 - s))))::integer $$;

-- How much your taste and theirs overlap. With Last.fm on both sides (10+ artists each): 70% the past year's
-- top artists, 30% all-time, so long-time favourites count without old phases taking over. Otherwise the
-- artists each person shows in earshot (or their past year on Last.fm, if only one of you linked it).
-- confidence: none (fewer than 3 artists on a side, no score), thin (under 20) or solid.
create or replace function public.get_taste_match(p_person text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v text := app.need_me(); me app.profiles; them app.profiles; a text[]; b text[]; fm boolean;
  score numeric; all_score numeric; shared text[]; roots text[] := '{}'; small int; same text;
begin
  select * into them from app.profiles where id = p_person;
  if not found or p_person = v or app.blocked(v, p_person) then return null; end if;
  select * into me from app.profiles where id = v;
  a := case when coalesce(cardinality(me.lastfm_top), 0) >= 10 then me.lastfm_top
            else array(select distinct t.artist from app.shown_tracks(v) s join app.tracks t on t.id = s) end;
  b := case when coalesce(cardinality(them.lastfm_top), 0) >= 10 then them.lastfm_top
            else array(select distinct t.artist from app.shown_tracks(p_person) s join app.tracks t on t.id = s) end;
  fm := coalesce(cardinality(me.lastfm_top), 0) >= 10 and coalesce(cardinality(them.lastfm_top), 0) >= 10;
  score := app.overlap(a, b);
  shared := app.shared_artists(a, b);
  if fm then
    all_score := app.overlap(me.lastfm_top_all, them.lastfm_top_all);
    if all_score is not null then
      score := 0.7 * score + 0.3 * all_score;
      -- long-time favourites you share that aren't in this year's shared list
      roots := array(select r from unnest(app.shared_artists(me.lastfm_top_all, them.lastfm_top_all)) r
                     where lower(r) not in (select lower(x) from unnest(shared) x));
    end if;
  end if;
  small := least((select count(distinct lower(x)) from unnest(a) x), (select count(distinct lower(x)) from unnest(b) x));
  select t.title into same from app.tracks t
    where t.id in (select * from app.shown_tracks(v)) and t.id in (select * from app.shown_tracks(p_person)) limit 1;
  return jsonb_build_object(
    'score', app.match_percent(score),
    'basis', case when fm then 'lastfm' else 'earshot' end,
    'confidence', case when score is null then 'none' when small < 20 then 'thin' else 'solid' end,
    'shared', to_jsonb(coalesce(shared[1:3], '{}'::text[])),
    'roots', to_jsonb(coalesce(roots[1:2], '{}'::text[])),
    'sameSong', same);
end $$;

-- Whether a room is worth stopping at: three things hung up, or its look changed and one thing hung up.
create or replace function app.decorated(doc jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select n >= 3 or (n >= 1 and doc -> 'theme' is distinct from app.starter_room('') -> 'theme')
  from (select coalesce(sum(case s.value ->> 'kind'
      when 'intro' then jsonb_array_length(coalesce(s.value -> 'songs', '[]'::jsonb))
      when 'pinned' then (s.value ->> 'trackId' is not null)::int
      when 'wall' then jsonb_array_length(coalesce(s.value -> 'trackIds', '[]'::jsonb))
      when 'shelf' then jsonb_array_length(coalesce(s.value -> 'trackIds', '[]'::jsonb))
      when 'liner' then jsonb_array_length(coalesce(s.value -> 'notes', '[]'::jsonb))
      else 0 end), 0) as n from jsonb_array_elements(doc -> 'sections') s) c
$$;

-- The next rooms to hop to, as profile ids: up to 4 closest to your taste (out of 30 picked at random), 4 changed
-- lately and 4 at random, shuffled. Never yours, one you've seen this time (p_seen), or anyone who opted out or is blocked.
-- shortcut: reads every room, and "changed" counts a new guestbook note; keep a decorated_at column past a few thousand rooms
create or replace function public.get_room_hops(p_seen text[]) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v text := app.need_me(); result jsonb;
begin
  with doors as materialized (
    select r.user_id as id, r.updated_at, random() as dice
    from app.rooms r join app.profiles p on p.id = r.user_id
    where p.id <> v and p.hoppable and p.onboarded and not p.seeded
      and not (p.id = any(coalesce(p_seen, '{}'))) and not app.blocked(v, p.id) and app.decorated(r.doc)
  ), picks as (
    (select id from (select id from doors order by dice limit 30) pool
      order by (public.get_taste_match(id) ->> 'score')::int desc nulls last limit 4)
    union (select id from doors order by updated_at desc limit 4)
    union (select id from doors order by dice desc limit 4)
  )
  select coalesce(jsonb_agg(id order by random()), '[]'::jsonb) into result from picks;
  return result;
end $$;

create or replace function public.set_hoppable(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  update app.profiles set hoppable = coalesce(p_on, true) where id = v;
end $$;

-- ---- taste twins --------------------------------------------------------------

create or replace function public.set_twinnable(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  update app.profiles set twinnable = coalesce(p_on, true) where id = v;
end $$;

-- Each name once (any case), in order.
create or replace function app.one_each(names text[]) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(x.name order by x.i), '{}')
  from (select distinct on (lower(t.name)) t.name, t.i from unnest(names) with ordinality t(name, i) order by lower(t.name), t.i) x
$$;

create or replace function app.note_tastes(p_id text) returns void
language sql set search_path = '' as $$
  insert into app.twin_tastes (user_id, lately, ever, monthly, made_at)
  select p.id,
    app.one_each(case when cardinality(p.lastfm_month) >= 10 then p.lastfm_month when cardinality(p.lastfm_top) >= 10 then p.lastfm_top
      else array(select distinct t.artist from app.shown_tracks(p.id) s join app.tracks t on t.id = s) end),
    app.one_each(case when cardinality(p.lastfm_top_all) >= 10 then p.lastfm_top_all end),
    coalesce(cardinality(p.lastfm_month), 0) >= 10, app.now_ms()
  from app.profiles p where p.id = p_id
  on conflict (user_id) do update set lately = excluded.lately, ever = excluded.ever, monthly = excluded.monthly, made_at = excluded.made_at
$$;

-- Keeps everyone's artists under a day old, a few people a minute.
-- shortcut: rides lastfm_due, as brackets do; 50 a minute is enough for 72,000 people
create or replace function app.twin_tick() returns void
language plpgsql set search_path = '' as $$
declare who text;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('twin_tick', 0)) then return; end if;
  for who in select p.id from app.profiles p left join app.twin_tastes t on t.user_id = p.id
    where p.onboarded and not p.seeded and (t.made_at is null or t.made_at < app.now_ms() - 86400000)
    order by t.made_at nulls first limit 50
  loop
    perform app.note_tastes(who);
  end loop;
exception when others then raise warning 'tastes could not be noted: %', sqlerrm; -- songs still have to be followed
end $$;

-- Somebody who can be shown, as a twin.
create or replace function app.twin_json(v text, other text, p_kind text, p_percent integer) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('person', app.person_json(p), 'link', app.link_json(v, p.id), 'percent', p_percent,
    'shared', to_jsonb((case when p_kind = 'life' then app.shared_artists(m.ever, t.ever) else app.shared_artists(m.lately, t.lately) end)[1:3]),
    'monthly', coalesce(m.monthly and t.monthly, false))
  from app.profiles p left join app.twin_tastes t on t.user_id = p.id left join app.twin_tastes m on m.user_id = v
  where p.id = other
$$;

-- Where a twin who doesn't want to be found is: their country, and their city if at least 20 people here call it home.
-- Fewer, and it could give them away.
create or replace function app.vague_place(home text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'city', case when (select count(*) from app.profiles p where p.home_city = home and p.onboarded and not p.seeded) >= 20 then home end,
    'country', app.city_country(home))
$$;

-- Your twin: 'week', a new one every Monday (Toronto time), or 'life', from all-time artists. Picked the first
-- time you look, then the same until it runs out; the one for life is checked again once a month, and only changes if
-- somebody closer has turned up. The closest taste wins, people who've opened earshot this month first,
-- and nobody from your last four weeks. Someone who turned twins off can still be yours, but you only hear roughly where
-- they are, and get the closest person who can be shown as well. Turned off yourself, you don't get one.
-- shortcut: compares you with everyone here; past some tens of thousands of people, narrow it to those who share an artist first
create or replace function public.get_twin(p_kind text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v text := app.need_me(); at bigint := app.now_ms(); me app.profiles; w app.twins; twin app.profiles; mine text[]; wk bigint := 0;
begin
  if p_kind is null or p_kind not in ('week', 'life') then raise exception 'bad-kind'; end if;
  select * into me from app.profiles where id = v;
  if not me.twinnable then return jsonb_build_object('state', 'off'); end if;
  if p_kind = 'week' then
    wk := (extract(epoch from date_trunc('week', to_timestamp(at / 1000.0) at time zone 'America/Toronto') at time zone 'America/Toronto') * 1000)::bigint;
  end if;

  -- the one for life is replaced if they've gone, or either of you blocked the other
  delete from app.twins t where t.user_id = v and t.kind = 'life' and p_kind = 'life' and (t.twin_id is null or app.blocked(v, t.twin_id));
  select * into w from app.twins t where t.user_id = v and t.kind = p_kind and t.week = wk;
  if not found or (p_kind = 'life' and w.made_at < at - 30 * 86400000::bigint) then
    perform app.note_tastes(v);
    select case when p_kind = 'life' then t.ever else t.lately end into mine from app.twin_tastes t where t.user_id = v;
    if cardinality(mine) < 3 and w.user_id is null then return jsonb_build_object('state', 'thin', 'linked', me.lastfm_user is not null); end if;
    with alike as (
      select t.user_id as id, count(*) as same, cardinality(case when p_kind = 'life' then t.ever else t.lately end) as n
      from app.twin_tastes t cross join lateral unnest(case when p_kind = 'life' then t.ever else t.lately end) x
      where t.user_id <> v and lower(x) in (select lower(m) from unnest(mine) m)
      group by t.user_id having count(*) >= 3
    ), scored as ( -- as in a room, but a list of three counts as ten, or three songs in common would beat everybody
      select a.id, sqrt(a.same::numeric / greatest(least(a.n, cardinality(mine)), 10)) as score from alike a
    ), able as (
      select s.id, s.score, p.twinnable,
        coalesce(p.id in (w.twin_id, w.around_id), false) as already,
        -- a phone renews its login as the app is used
        exists (select 1 from auth.sessions c where c.user_id = p.auth_id and c.updated_at > to_timestamp(at / 1000.0) - interval '30 days') as active
      from scored s join app.profiles p on p.id = s.id
      where s.score >= 0.35 and p.onboarded and not p.seeded and not app.blocked(v, p.id)
        and not exists (select 1 from app.twins o where p_kind = 'week' and o.user_id = v and o.kind = 'week' and o.week > wk - 29 * 86400000::bigint
          and p.id in (o.twin_id, o.around_id))
        -- so nobody's flooded with songs from strangers; someone who can't be found can't be
        and (not p.twinnable or (select count(*) from app.twins o where o.kind = p_kind and o.week = wk and o.twin_id = p.id and o.user_id <> v)
          + (select count(*) from app.twins o where o.kind = p_kind and o.week = wk and o.around_id = p.id and o.user_id <> v) < case p_kind when 'week' then 5 else 20 end)
    ), best as (
      select * from able order by active or already desc, score desc, already desc, id limit 1
    ), near as (
      select a.* from able a, best b where not b.twinnable and a.twinnable order by a.active or a.already desc, a.score desc, a.already desc, a.id limit 1
    )
    insert into app.twins (user_id, kind, week, twin_id, percent, around_id, around_percent, made_at)
    select v, p_kind, wk, b.id, app.match_percent(b.score), n.id, app.match_percent(n.score), at from best b left join near n on true
    on conflict (user_id, kind, week) do update set twin_id = excluded.twin_id, percent = excluded.percent, around_id = excluded.around_id,
      around_percent = excluded.around_percent, made_at = excluded.made_at where excluded.kind = 'life';
    if not found then update app.twins t set made_at = at where t.user_id = v and t.kind = 'life' and p_kind = 'life'; end if; -- nobody: keep the one you had
    select * into w from app.twins t where t.user_id = v and t.kind = p_kind and t.week = wk;
    if not found then return jsonb_build_object('state', 'none'); end if;
  end if;

  if w.twin_id is null or app.blocked(v, w.twin_id) then return jsonb_build_object('state', 'gone'); end if;
  select * into twin from app.profiles where id = w.twin_id;
  if twin.twinnable then return jsonb_build_object('state', 'found', 'twin', app.twin_json(v, twin.id, p_kind, w.percent)); end if;
  return jsonb_build_object('state', 'hidden', 'percent', w.percent, 'place', app.vague_place(twin.home_city),
    'around', (select app.twin_json(v, p.id, p_kind, w.around_percent) from app.profiles p where p.id = w.around_id and p.twinnable and not app.blocked(v, p.id)));
end $$;

-- People whose Last.fm top artists are over a day old, oldest first, marked so overlapping runs split them.
create or replace function public.lastfm_top_due(p_limit integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  with due as (
    select id from app.profiles
    where lastfm_user is not null and not seeded and lastfm_top_at < app.now_ms() - 86400000
    order by lastfm_top_at limit greatest(1, least(coalesce(p_limit, 20), 100))
    for update skip locked
  ), stamped as (
    update app.profiles p set lastfm_top_at = app.now_ms() from due where p.id = due.id
    returning p.id, p.lastfm_user
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'user', lastfm_user)), '[]'::jsonb) into result from stamped;
  return result;
end $$;

-- Store someone's Last.fm top artists (at most 50, each trimmed).
drop function if exists public.lastfm_set_top(text, text[]);
-- For lastfm-sync: Apple songs whose details haven't been checked against Apple yet, newest first.
create or replace function public.tracks_to_check(p_limit integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'tries', t.check_tries)), '[]'::jsonb)
  from (select id, check_tries from app.tracks
        where checked_at is null and (id like 'itunes:%' or id like 'itunes-album:%')
        order by added_at desc nulls last, id
        limit least(greatest(coalesce(p_limit, 0), 0), 200)) t
$$;

-- For lastfm-sync: what Apple says about them. p_found replaces each song's details with Apple's; p_missing weren't
-- in the store it looked in (it tries the next store next time); p_gone weren't in any (a made-up id: stop looking).
create or replace function public.tracks_checked(p_found jsonb, p_missing text[], p_gone text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare j jsonb; at bigint := app.now_ms();
begin
  for j in select value from jsonb_array_elements(coalesce(p_found, '[]'::jsonb)) loop
    if coalesce(j ->> 'title', '') = '' or coalesce(j ->> 'artist', '') = '' then continue; end if;
    update app.tracks set
      title = left(j ->> 'title', 300),
      artist = left(j ->> 'artist', 300),
      album = left(coalesce(j ->> 'album', ''), 300),
      year = case when j ->> 'year' ~ '^[0-9]{4}$' then (j ->> 'year')::integer else null end,
      genre = left(coalesce(j ->> 'genre', ''), 80),
      artwork_url = case when app.trusted_artwork(j ->> 'artworkUrl') then left(j ->> 'artworkUrl', 600) else artwork_url end,
      -- Apple's clip or none: a made-up one could be any other song's
      preview_url = case when app.trusted_preview(nullif(j ->> 'previewUrl', '')) then left(nullif(j ->> 'previewUrl', ''), 600) else null end,
      checked_at = at
    where id = j ->> 'id' and (id like 'itunes:%' or id like 'itunes-album:%');
  end loop;
  update app.tracks set check_tries = check_tries + 1 where id = any(coalesce(p_missing, '{}'::text[])) and checked_at is null;
  update app.tracks set checked_at = at where id = any(coalesce(p_gone, '{}'::text[])) and checked_at is null;
end $$;

-- p_user, here and in lastfm_set: whose Last.fm this came from. If they've unlinked or switched since it was asked, it's dropped.
drop function if exists public.lastfm_set_top(text, text[], text[]);
drop function if exists public.lastfm_set_top(text, text[], text[], text);
create or replace function public.lastfm_set_top(p_id text, p_artists text[], p_all text[] default null, p_user text default null, p_month text[] default null) returns void
language sql security definer set search_path = '' as $$
  update app.profiles set
    lastfm_month = case when p_month is null then lastfm_month -- it wouldn't say
      else (select array_agg(left(trim(a), 200) order by n) from unnest(p_month[1:50]) with ordinality as x(a, n) where trim(a) <> '') end,
    lastfm_top = (select array_agg(left(trim(a), 200) order by n) from unnest(p_artists[1:50]) with ordinality as x(a, n) where trim(a) <> ''),
    lastfm_top_all = (select array_agg(left(trim(a), 200) order by n) from unnest(p_all[1:50]) with ordinality as x(a, n) where trim(a) <> '')
  where id = p_id and lastfm_user = coalesce(p_user, lastfm_user);
  select app.note_tastes(p_id);
$$;

-- The next people to check, longest-waiting first, marked as checked so overlapping runs split the work.
create or replace function public.lastfm_due(p_limit integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb; at bigint := app.now_ms();
begin
  -- shortcut: brackets have no timer of their own; riding this once-a-minute call settles matchups (and sends their
  -- notifications) on time even when nobody has the app open. Give brackets their own cron job if this one ever stops.
  perform app.bracket_tick(app.now_ms());
  perform app.twin_tick();
  -- Once a clock minute for anyone listening (a song on, or one started in the last half hour); every tenth minute for
  -- everyone else, spread out by id so they don't all come due together. Eleven minutes unchecked is always due.
  with due as (
    select q.id from app.profiles q
    where q.lastfm_user is not null and q.sharing and q.area_id is not null and not q.seeded
      and (q.lastfm_checked_at < at - 660000
        or (q.lastfm_checked_at / 60000 < at / 60000
          and (q.lastfm_key is not null
            or (hashtext(q.id)::bigint & 2147483647) % 10 = at / 60000 % 10
            or exists (select 1 from app.plays l where l.user_id = q.id and l.started_at > at - 1800000))))
    order by q.lastfm_checked_at limit greatest(1, least(coalesce(p_limit, 100), 500))
    for update of q skip locked
  ), stamped as (
    update app.profiles p set lastfm_checked_at = at from due where p.id = due.id
    returning p.id, p.lastfm_user, p.lastfm_key, p.home_city, p.lastfm_live_at, p.lastfm_loop_at
  )
  -- country: which iTunes store to look their songs up in
  -- finished: Last.fm never shows what they have on right now, so go by the song they just finished
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'user', lastfm_user, 'key', lastfm_key, 'country', app.city_country(home_city), 'finished', lastfm_live_at < at - 1209600000, 'since', lastfm_loop_at)), '[]'::jsonb) into result from stamped;
  return result;
end $$;

-- What Last.fm said for one person. p_key is the song Last.fm has on (null: nothing);
-- p_track is earshot's copy of it, or null when there's no cover for it anywhere. p_live: false for a song they've just finished,
-- and p_started is when they started it.
drop function if exists public.lastfm_set(text, text, jsonb);
drop function if exists public.lastfm_set(text, text, jsonb, text);
drop function if exists public.lastfm_set(text, text, jsonb, text, boolean);
create or replace function public.lastfm_set(p_id text, p_key text, p_track jsonb, p_user text default null, p_live boolean default true, p_started bigint default null) returns void
language plpgsql security definer set search_path = '' as $$
declare p app.profiles;
begin
  select * into p from app.profiles where id = p_id for update; -- so unlinking waits its turn
  if not found or p.lastfm_user is null or p.lastfm_user <> coalesce(p_user, p.lastfm_user) then return; end if;
  if p_key is null then
    -- Last.fm went quiet: take the song off, but only if Last.fm put it on. A song picked by hand stays.
    update app.plays set ended_at = app.now_ms() where user_id = p_id and ended_at is null and track_id = p.lastfm_track;
    update app.profiles set lastfm_key = null, lastfm_track = null where id = p_id;
    return;
  end if;
  if p_live then update app.profiles set lastfm_live_at = app.now_ms() where id = p_id; end if;
  if jsonb_typeof(p_track) = 'object' then
    begin
      perform app.play(p_id, p_track, null);
      update app.profiles set lastfm_key = p_key, lastfm_track = left(p_track ->> 'id', 120), lastfm_loop_at = coalesce(p_started, app.now_ms()) where id = p_id;
      update app.tracks set lastfm_key = left(p_key, 300) where id = p_track ->> 'id' and id like 'itunes:%' and lastfm_key is null;
      return;
    exception when others then
      raise warning 'Last.fm song for % not put on: %', p_id, sqlerrm;
    end;
  end if;
  update app.profiles set lastfm_key = p_key, lastfm_loop_at = 0 where id = p_id; -- don't try this song again until it changes
end $$;

-- The song that's on started again (p_starts: when, each time, from Last.fm): a play for each.
create or replace function public.lastfm_again(p_id text, p_key text, p_user text, p_starts bigint[]) returns void
language plpgsql security definer set search_path = '' as $$
declare p app.profiles; s bigint; at bigint := app.now_ms(); counted bigint; mine boolean;
begin
  select * into p from app.profiles where id = p_id for update; -- so unlinking waits its turn
  if not found or p.lastfm_user is distinct from p_user or p.lastfm_key is distinct from p_key or p.lastfm_loop_at = 0 then return; end if;
  counted := p.lastfm_loop_at;
  -- not when they've since picked a song by hand, or taken this one off
  mine := exists (select 1 from app.plays where user_id = p_id and ended_at is null and kind = 'play' and track_id = p.lastfm_track);
  for s in select x from unnest(p_starts) x where x <= at + 60000 order by x loop
    if s <= counted + 30000 then continue; end if; -- the same play sent twice, by two apps
    counted := s;
    if mine then
      update app.plays set ended_at = at where user_id = p_id and ended_at is null;
      insert into app.plays (user_id, track_id, kind, area_id, started_at, on_air)
      values (p_id, p.lastfm_track, 'play', case when p.sharing then p.area_id end, at, p.sharing and p.area_id is not null);
    end if;
  end loop;
  update app.profiles set lastfm_loop_at = counted where id = p_id;
end $$;

-- For lastfm-sync: the Apple song someone else's Last.fm already matched this one to, or null.
create or replace function public.lastfm_known(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select app.track_json(t) from app.tracks t where t.lastfm_key = p_key order by t.id limit 1
$$;

-- ---------------------------------------------------------------------------
-- invites
-- ---------------------------------------------------------------------------

create or replace function app.invite_only() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select value = 'true'::jsonb from app.config where key = 'invite_only'), false)
$$;

create or replace function app.is_member(p text) returns boolean
language sql stable set search_path = '' as $$
  select not app.invite_only() or coalesce((select member or seeded from app.profiles where id = p), false)
$$;

-- The doorman on going on air, sending songs, chatting, posting and signing guestbooks.
create or replace function app.need_member() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_member(app.need_me()) then raise exception 'invite-only'; end if;
end $$;

create or replace function app.new_code() returns text
language sql volatile set search_path = '' as $$
  select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
$$;

-- Run in the SQL editor. On: everyone who has an account right now becomes a member, so nobody is locked out.
create or replace function app.set_invite_only(p_on boolean) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_on then update app.profiles set member = true where not member; end if;
  insert into app.config (key, value) values ('invite_only', to_jsonb(coalesce(p_on, false)))
    on conflict (key) do update set value = excluded.value;
  return case when p_on then 'invite-only is on' else 'invite-only is off: everyone gets straight in' end;
end $$;

-- Run in the SQL editor to make codes of your own, for friends, DJs, clubs or the waitlist.
create or replace function app.make_founder_invites(p_count integer) returns setof text
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  for i in 1 .. greatest(1, least(coalesce(p_count, 1), 500)) loop
    c := app.new_code();
    insert into app.invites (code, created_at) values (c, app.now_ms());
    return next c;
  end loop;
end $$;

-- Your invite codes: three each, made the first time you look. Members only, and none while invite-only is off:
-- the app hides its invite card when there are none.
create or replace function public.get_my_invites() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); have int;
begin
  if not app.invite_only() or not app.is_member(v) then return '[]'::jsonb; end if;
  select count(*) into have from app.invites where owner_id = v;
  for i in 1 .. greatest(0, 3 - have) loop
    insert into app.invites (code, owner_id, created_at) values (app.new_code(), v, app.now_ms());
  end loop;
  return (select coalesce(jsonb_agg(jsonb_build_object('code', code, 'used', used_by is not null) order by created_at, code), '[]'::jsonb)
          from app.invites where owner_id = v);
end $$;

-- Use an invite code: answers 'ok', 'bad-code' or 'too-many'. It answers rather than raising an error,
-- because an error would also undo the record of the wrong try. Ten wrong codes an hour at most.
drop function if exists public.redeem_invite(text);
create or replace function public.redeem_invite(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')); found_code text;
begin
  if app.is_member(v) then return 'ok'; end if;
  if (select count(*) from app.invite_tries where user_id = v and tried_at > app.now_ms() - 3600000) >= 10 then return 'too-many'; end if;
  select code into found_code from app.invites where code = c and used_by is null and owner_id is distinct from v for update;
  if found_code is null then
    insert into app.invite_tries (user_id, tried_at) values (v, app.now_ms());
    return 'bad-code';
  end if;
  update app.invites set used_by = v, used_at = app.now_ms() where code = found_code;
  update app.profiles set member = true where id = v;
  return 'ok';
end $$;

-- ---------------------------------------------------------------------------
-- brackets
-- ---------------------------------------------------------------------------
-- A bracket takes nominations until starts_at. Then the most-backed ones (16, say) are seeded 1 to 16
-- by backing and play head to head, one matchup at a time, each open for round_ms: round 1 in order,
-- then round 2, and so on to the final. One vote per matchup, the most votes go through, a tie goes to
-- the better seed. Each matchup has its own talk underneath. Nominations for the next bracket run alongside.
-- There's no timer: every bracket call first catches up on whatever has come due (app.bracket_tick).
--
-- In the SQL editor:
--   select app.make_bracket('Tyler, the Creator songs', 'song', now() + interval '1 day');
--   select app.make_bracket('2026 albums', 'album', now() + interval '8 days', 8, 24, 2026);  -- 8 albums, a matchup a day: 7 days
--   select app.remove_bracket_talk(<id>);           -- take down a comment (and its replies)
--   select app.make_bracket_host('yourhandle');   -- no limit on your own nominations

-- Hosts nominate as much as they like, to fill a bracket themselves.
create or replace function app.is_bracket_host(p text) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select value ? p from app.config where key = 'bracket_hosts'), false)
$$;

create or replace function app.make_bracket_host(p_handle text) returns text
language plpgsql security definer set search_path = '' as $$
declare pid text;
begin
  select id into pid from app.profiles where handle = lower(trim(p_handle));
  if pid is null then return 'no one has that handle'; end if;
  insert into app.config (key, value) values ('bracket_hosts', jsonb_build_array(pid))
    on conflict (key) do update set value = case when app.config.value ? pid then app.config.value else app.config.value || jsonb_build_array(pid) end;
  return 'host: ' || lower(trim(p_handle));
end $$;

-- p_year keeps it to one year's releases; with p_year_to, to a stretch of them (1990, 1999).
drop function if exists app.make_bracket(text, text, timestamptz, integer, numeric);
create or replace function app.make_bracket(p_title text, p_kind text, p_starts timestamptz, p_size integer default 8, p_round_hours numeric default 24,
  p_year integer default null, p_year_to integer default null)
returns bigint
language sql security definer set search_path = '' as $$
  insert into app.brackets (title, kind, size, starts_at, round_ms, created_at, year_from, year_to)
  values (trim(p_title), p_kind, p_size, (extract(epoch from p_starts) * 1000)::bigint, (p_round_hours * 3600000)::bigint, app.now_ms(), p_year, case when p_year is not null then coalesce(p_year_to, p_year) end)
  returning id
$$;

-- p_round_hours is how long each matchup is open. A bracket of n takes n - 1 of them.
-- Take a nomination out (it can't be undone), e.g. a joke entry.
create or replace function app.remove_nomination(p_nom bigint) returns void
language sql security definer set search_path = '' as $$
  delete from app.bracket_noms where id = p_nom
$$;

-- Seeds in bracket order, so 1 meets 16, 8 meets 9, and 1 and 2 can only meet in the final.
create or replace function app.seed_order(n integer) returns integer[]
language plpgsql immutable as $$
declare o integer[] := array[1]; nxt integer[]; s integer; len integer;
begin
  while array_length(o, 1) < n loop
    len := array_length(o, 1) * 2;
    nxt := '{}';
    foreach s in array o loop nxt := nxt || s || (len + 1 - s); end loop;
    o := nxt;
  end loop;
  return o;
end $$;

-- Nominations close: seed the bracket from the most-backed (earliest first on a tie), and open round 1.
-- Fewer than 4 nominations: give it another day.
create or replace function app.bracket_build(br app.brackets, p_now bigint) returns void
language plpgsql set search_path = '' as $$
declare have integer; n integer := 4; r integer := 2; ord integer[]; who text; made integer;
begin
  select count(*) into have from app.bracket_noms where bracket_id = br.id;
  if have < 4 then
    update app.brackets set starts_at = p_now + 86400000 where id = br.id;
    return;
  end if;
  while n * 2 <= least(have, br.size) loop n := n * 2; r := r + 1; end loop;
  insert into app.bracket_entries (bracket_id, seed, track_id)
    select br.id, row_number() over (order by x.backers desc, x.created_at, x.id), x.track_id
    from (select nm.id, nm.track_id, nm.created_at, (select count(*) from app.bracket_backers bb where bb.nom_id = nm.id) as backers
          from app.bracket_noms nm where nm.bracket_id = br.id
          order by backers desc, nm.created_at, nm.id limit n) x;
  ord := app.seed_order(n);
  insert into app.bracket_matchups (bracket_id, round, slot, a, b)
    select br.id, 1, i, ea.id, eb.id
    from generate_series(1, n / 2) i
    join app.bracket_entries ea on ea.bracket_id = br.id and ea.seed = ord[2 * i - 1]
    join app.bracket_entries eb on eb.bracket_id = br.id and eb.seed = ord[2 * i];
  update app.brackets set rounds = r where id = br.id;
  -- tell whoever nominated what made it in, once each however many made it; not when catching up on something old
  if p_now - br.starts_at < 3600000 then
    for who, made in
      select nm.nominated_by, count(*) from app.bracket_noms nm
      join app.bracket_entries e on e.bracket_id = br.id and e.track_id = nm.track_id
      join app.profiles p on p.id = nm.nominated_by and p.notify_brackets
      where nm.bracket_id = br.id
      group by nm.nominated_by
    loop
      perform app.push(who, case when made = 1 then 'Your nomination made the bracket' else made || ' of your nominations made the bracket' end,
        br.title || '. Voting starts now.', '/bracket');
    end loop;
  end if;
end $$;

-- Where a matchup falls in the order of play, from 1: round 1's in slot order, then round 2's, up to the final.
create or replace function app.matchup_play(p_rounds integer, p_round integer, p_slot integer) returns integer
language sql immutable as $$
  select (1 << p_rounds) - (1 << (p_rounds - p_round + 1)) + p_slot
$$;

-- Catch up: build brackets whose nominations have closed, and settle every matchup whose time is up.
create or replace function app.bracket_tick(p_now bigint) returns void
language plpgsql set search_path = '' as $$
declare br app.brackets; k integer; r integer; s integer; m integer;
begin
  perform pg_advisory_xact_lock(7240411); -- one catch-up at a time
  for br in select * from app.brackets where champion is null and starts_at <= p_now order by id loop
    if br.rounds is null then
      perform app.bracket_build(br, p_now);
      select * into br from app.brackets where id = br.id;
      if br.rounds is null then continue; end if;
    end if;
    for k in 1 .. (1 << br.rounds) - 1 loop
      exit when br.starts_at + k * br.round_ms > p_now; -- this one is still open
      r := 1; s := k; m := 1 << (br.rounds - 1);
      while s > m loop s := s - m; r := r + 1; m := m / 2; end loop;
      update app.bracket_matchups mu set winner = (
        select case when c.va > c.vb then mu.a when c.vb > c.va then mu.b
                    when (select seed from app.bracket_entries where id = mu.a) < (select seed from app.bracket_entries where id = mu.b) then mu.a
                    else mu.b end
        from (select count(*) filter (where v.pick = mu.a) as va, count(*) filter (where v.pick = mu.b) as vb
              from app.bracket_votes v where v.matchup_id = mu.id) c)
      where mu.bracket_id = br.id and mu.round = r and mu.slot = s and mu.winner is null;
      if r = br.rounds then
        update app.brackets set champion = (select winner from app.bracket_matchups where bracket_id = br.id and round = r and slot = 1)
          where id = br.id;
      elsif s % 2 = 0 then
        -- both halves of a pair are settled: their winners meet in the next round
        insert into app.bracket_matchups (bracket_id, round, slot, a, b)
          select br.id, r + 1, s / 2, e.winner, o.winner
          from app.bracket_matchups e
          join app.bracket_matchups o on o.bracket_id = e.bracket_id and o.round = r and o.slot = s
          where e.bracket_id = br.id and e.round = r and e.slot = s - 1
          on conflict (bracket_id, round, slot) do nothing;
      end if;
    end loop;
  end loop;
end $$;

create or replace function app.entry_json(e app.bracket_entries) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', e.id::text, 'seed', e.seed, 'track', app.track_by_id(e.track_id))
$$;

-- One matchup. The split shows once you've voted in it, or once it's over; never as numbers of people.
drop function if exists app.matchup_json(app.bracket_matchups, text, boolean);
create or replace function app.matchup_json(mu app.bracket_matchups, br app.brackets, v text) returns jsonb
language sql stable set search_path = '' as $$
  with c as (
    select count(*) filter (where pick = mu.a) as va, count(*) filter (where pick = mu.b) as vb,
           max(pick) filter (where user_id = v) as mine
    from app.bracket_votes where matchup_id = mu.id),
  p as (select app.matchup_play(br.rounds, mu.round, mu.slot) as n)
  select jsonb_build_object(
    'id', mu.id::text, 'round', mu.round, 'slot', mu.slot, 'play', p.n,
    'opensAt', br.starts_at + (p.n - 1) * br.round_ms, 'closesAt', br.starts_at + p.n * br.round_ms,
    'a', (select app.entry_json(e) from app.bracket_entries e where e.id = mu.a),
    'b', (select app.entry_json(e) from app.bracket_entries e where e.id = mu.b),
    'picked', c.mine::text, 'winner', mu.winner::text, 'closed', mu.winner is not null,
    'talk', (select count(*) from app.bracket_talk t where t.matchup_id = mu.id and not app.blocked(v, t.user_id)),
    'aPct', case when (mu.winner is not null or c.mine is not null) and c.va + c.vb > 0 then round(100.0 * c.va / (c.va + c.vb))::int end)
  from c, p
$$;

-- playing: which matchup is open now, counted from 1 in order of play; total + 1 once it's over.
create or replace function app.bracket_json(br app.brackets, v text, p_now bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', br.id::text, 'title', br.title, 'kind', br.kind, 'startsAt', br.starts_at, 'roundMs', br.round_ms,
    'rounds', br.rounds, 'total', (1 << br.rounds) - 1,
    'playing', least((1 << br.rounds), greatest(1, ((p_now - br.starts_at) / br.round_ms)::int + 1)),
    'champion', (select app.entry_json(e) from app.bracket_entries e where e.id = br.champion),
    'matchups', coalesce((
      select jsonb_agg(app.matchup_json(mu, br, v) order by mu.round, mu.slot)
      from app.bracket_matchups mu where mu.bracket_id = br.id), '[]'::jsonb))
$$;

-- The bracket taking nominations: the top 48, most backed first. No counts: just the order, and where the cut is.
create or replace function app.noms_json(br app.brackets, v text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', br.id::text, 'title', br.title, 'kind', br.kind, 'size', br.size, 'startsAt', br.starts_at,
    'years', case when br.year_from is not null then jsonb_build_array(br.year_from, br.year_to) end,
    'talk', (select count(*) from app.bracket_talk t where t.bracket_id = br.id and not app.blocked(v, t.user_id)),
    'nomsLeft', case when app.is_bracket_host(v) then null
                     else greatest(0, 3 - (select count(*) from app.bracket_noms where bracket_id = br.id and nominated_by = v))::int end,
    'noms', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id::text, 'track', app.track_by_id(x.track_id), 'mine', x.mine, 'backed', x.backed)
                       order by x.backers desc, x.created_at, x.id)
      from (select nm.id, nm.track_id, nm.created_at, coalesce(nm.nominated_by = v, false) as mine,
                   (select count(*) from app.bracket_backers bb where bb.nom_id = nm.id) as backers,
                   exists (select 1 from app.bracket_backers bb where bb.nom_id = nm.id and bb.user_id = v) as backed
            from app.bracket_noms nm where nm.bracket_id = br.id
            order by backers desc, nm.created_at, nm.id limit 48) x), '[]'::jsonb))
$$;

-- The bracket on now (or the one that just finished, for three days) and the next one taking nominations.
create or replace function public.get_brackets() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); t bigint := app.now_ms(); cur app.brackets; nxt app.brackets;
begin
  perform app.bracket_tick(t);
  select * into cur from app.brackets
    where rounds is not null and (champion is null or starts_at + ((1 << rounds) - 1) * round_ms > t - 3 * 86400000)
    order by champion is null desc, starts_at desc limit 1;
  select * into nxt from app.brackets where rounds is null order by starts_at, id limit 1;
  return jsonb_build_object(
    'current', case when cur.id is not null then app.bracket_json(cur, v, t) end,
    'next', case when nxt.id is not null then app.noms_json(nxt, v) end,
    -- the last few finished brackets, newest first: there to read, no new talk
    'past', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id::text, 'title', p.title, 'kind', p.kind, 'startsAt', p.starts_at,
        'champion', (select app.entry_json(e) from app.bracket_entries e where e.id = p.champion)) order by p.starts_at desc), '[]'::jsonb)
      from (select * from app.brackets where champion is not null and id is distinct from cur.id order by starts_at desc limit 5) p));
end $$;

-- Any bracket that has been drawn, current or past, by id. Null for one still taking nominations.
create or replace function public.get_bracket(p_bracket text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); t bigint := app.now_ms(); br app.brackets;
begin
  if p_bracket !~ '^\d+$' then return null; end if;
  perform app.bracket_tick(t);
  select * into br from app.brackets where id = p_bracket::bigint and rounds is not null;
  return case when found then app.bracket_json(br, v, t) end;
end $$;

-- One vote per matchup, only while it's the one open, and it can't be changed. Answers 'ok', 'already', 'not-yet' or 'closed'.
create or replace function public.vote_bracket(p_matchup bigint, p_pick bigint) returns text
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); t bigint := app.now_ms(); mu app.bracket_matchups; br app.brackets;
begin
  perform app.need_member();
  perform app.bracket_tick(t);
  select * into mu from app.bracket_matchups where id = p_matchup;
  if not found or p_pick is null or p_pick not in (mu.a, mu.b) then raise exception 'bad-vote'; end if;
  select * into br from app.brackets where id = mu.bracket_id;
  if mu.winner is not null or t >= br.starts_at + app.matchup_play(br.rounds, mu.round, mu.slot) * br.round_ms then return 'closed'; end if;
  if t < br.starts_at + (app.matchup_play(br.rounds, mu.round, mu.slot) - 1) * br.round_ms then return 'not-yet'; end if;
  insert into app.bracket_votes (matchup_id, user_id, pick) values (mu.id, v, p_pick) on conflict do nothing;
  return case when found then 'ok' else 'already' end;
end $$;

-- Nominate a song, album or artist (whichever the bracket is) for the bracket taking nominations.
-- Answers 'ok'; 'backed' if someone got there first (your nomination backs theirs); 'too-many' after three; 'closed'.
create or replace function public.nominate(p_bracket bigint, p_track jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); t bigint := app.now_ms(); br app.brackets; tid text; k text; nid bigint;
begin
  perform app.need_member();
  select * into br from app.brackets where id = p_bracket;
  if not found then raise exception 'bad-bracket'; end if;
  if br.rounds is not null or br.starts_at <= t then return 'closed'; end if;
  tid := app.put_track(p_track);
  if (br.kind = 'album') <> (tid like 'itunes-album:%') and br.kind <> 'artist' then raise exception 'bad-track'; end if;
  k := case br.kind when 'artist' then 'artist:' || lower(trim(p_track ->> 'artist')) else tid end;
  select id into nid from app.bracket_noms where bracket_id = br.id and item_key = k;
  if nid is not null then
    insert into app.bracket_backers (nom_id, user_id) values (nid, v) on conflict do nothing;
    return 'backed';
  end if;
  -- One with no year saved gets in, for a host to judge.
  if (select year not between br.year_from and br.year_to from app.tracks where id = tid) then raise exception 'wrong-year'; end if;
  if not app.is_bracket_host(v) and (select count(*) from app.bracket_noms where bracket_id = br.id and nominated_by = v) >= 3 then
    return 'too-many';
  end if;
  insert into app.bracket_noms (bracket_id, item_key, track_id, nominated_by, created_at) values (br.id, k, tid, v, t) returning id into nid;
  insert into app.bracket_backers (nom_id, user_id) values (nid, v);
  return 'ok';
end $$;

-- Back a nomination, or stop backing it, while nominations are open.
create or replace function public.back_nomination(p_nom bigint, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); t bigint := app.now_ms(); br app.brackets;
begin
  perform app.need_member();
  select b.* into br from app.brackets b join app.bracket_noms nm on nm.bracket_id = b.id where nm.id = p_nom;
  if not found then raise exception 'bad-nomination'; end if;
  if br.rounds is not null or br.starts_at <= t then raise exception 'closed'; end if;
  if p_on then
    insert into app.bracket_backers (nom_id, user_id) values (p_nom, v) on conflict do nothing;
  else
    delete from app.bracket_backers where nom_id = p_nom and user_id = v;
  end if;
end $$;

-- The talk under a matchup, or about a bracket's nominations: comments oldest first, each with its replies.
-- Nothing from people you've blocked or who blocked you.
drop function if exists app.talk_json(text, bigint, bigint);
drop function if exists app.talk_json(text, bigint, bigint, bigint);
drop function if exists app.talk_json(text, bigint, bigint, bigint, text, text);
create or replace function app.talk_json(v text, p_matchup bigint, p_bracket bigint, p_post bigint default null, p_room text default null, p_signer text default null, p_tape bigint default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id::text, 'person', app.person_by_id(c.user_id), 'body', c.body, 'track', app.track_by_id(c.track_id), 'at', c.created_at,
      'replies', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id::text, 'person', app.person_by_id(r.user_id), 'body', r.body, 'track', app.track_by_id(r.track_id), 'at', r.created_at)
                    order by r.created_at, r.id), '[]'::jsonb)
                  from app.bracket_talk r where r.parent_id = c.id and not app.blocked(v, r.user_id)))
    order by c.created_at, c.id), '[]'::jsonb)
  from (select * from app.bracket_talk
        where (matchup_id = p_matchup or bracket_id = p_bracket or post_id = p_post or tape_id = p_tape or (guest_room = p_room and guest_signer = p_signer))
          and parent_id is null and not app.blocked(v, user_id)
        order by created_at, id limit 300) c
$$;

create or replace function public.get_matchup_talk(p_matchup bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  return app.talk_json(app.need_me(), p_matchup, null);
end $$;

create or replace function public.get_nomination_talk(p_bracket bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  return app.talk_json(app.need_me(), null, p_bracket);
end $$;

-- Say something under a matchup, or reply to a comment (a reply to a reply goes under the same comment).
create or replace function public.talk_on_matchup(p_matchup bigint, p_body text, p_parent bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); body text := trim(coalesce(p_body, '')); parent bigint;
begin
  perform app.need_member();
  if body = '' then return; end if;
  if (select count(*) from app.bracket_talk where user_id = v and created_at > app.now_ms() - 86400000) >= 60 then raise exception 'too-many'; end if;
  if not exists (select 1 from app.bracket_matchups where id = p_matchup) then raise exception 'bad-matchup'; end if;
  -- talk stays open on every matchup until the bracket has a champion; after that it's read-only
  perform app.bracket_tick(app.now_ms());
  if exists (select 1 from app.bracket_matchups m join app.brackets br on br.id = m.bracket_id where m.id = p_matchup and br.champion is not null) then
    raise exception 'bracket-over';
  end if;
  if p_parent is not null then
    select coalesce(t.parent_id, t.id) into parent from app.bracket_talk t where t.id = p_parent and t.matchup_id = p_matchup;
    if parent is null then raise exception 'comment-gone'; end if;
  end if;
  insert into app.bracket_talk (matchup_id, user_id, parent_id, body, created_at) values (p_matchup, v, parent, left(body, 500), app.now_ms());
end $$;

-- Say something about the nominations for the next bracket, or reply to a comment there. Open until it's drawn.
create or replace function public.talk_on_nominations(p_bracket bigint, p_body text, p_parent bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); body text := trim(coalesce(p_body, '')); parent bigint;
begin
  perform app.need_member();
  if body = '' then return; end if;
  if (select count(*) from app.bracket_talk where user_id = v and created_at > app.now_ms() - 86400000) >= 60 then raise exception 'too-many'; end if;
  if not exists (select 1 from app.brackets where id = p_bracket) then raise exception 'bad-bracket'; end if;
  perform app.bracket_tick(app.now_ms());
  if (select rounds from app.brackets where id = p_bracket) is not null then raise exception 'closed'; end if;
  if p_parent is not null then
    select coalesce(t.parent_id, t.id) into parent from app.bracket_talk t where t.id = p_parent and t.bracket_id = p_bracket;
    if parent is null then raise exception 'comment-gone'; end if;
  end if;
  insert into app.bracket_talk (bracket_id, user_id, parent_id, body, created_at) values (p_bracket, v, parent, left(body, 500), app.now_ms());
end $$;

-- A city post with the comments under it. Gone if it's been taken down, or either of you blocked the other.
create or replace function public.get_post_talk(p_post bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v text := app.need_me(); po app.posts;
begin
  select * into po from app.posts where id = p_post;
  if po.id is null or app.blocked(v, po.user_id) then raise exception 'no-such-post'; end if;
  return jsonb_build_object(
    'post', (select jsonb_build_object('id', po.id::text, 'person', app.person_by_id(po.user_id), 'track', app.track_json(t), 'note', po.note,
                                       'city', po.city, 'postedAt', po.created_at, 'mine', po.user_id = v)
             from app.tracks t where t.id = po.track_id),
    'comments', app.talk_json(v, null, null, po.id));
end $$;

-- Comment on a city post, or reply to a comment there (a reply to a reply goes under the same comment).
create or replace function public.talk_on_post(p_post bigint, p_body text, p_parent bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); body text := trim(coalesce(p_body, '')); author text; parent bigint;
begin
  perform app.need_member();
  if body = '' then return; end if;
  if (select count(*) from app.bracket_talk where user_id = v and created_at > app.now_ms() - 86400000) >= 60 then raise exception 'too-many'; end if;
  select user_id into author from app.posts where id = p_post;
  if author is null or app.blocked(v, author) then raise exception 'no-such-post'; end if;
  if p_parent is not null then
    select coalesce(t.parent_id, t.id) into parent from app.bracket_talk t where t.id = p_parent and t.post_id = p_post;
    if parent is null then raise exception 'comment-gone'; end if;
  end if;
  insert into app.bracket_talk (post_id, user_id, parent_id, body, created_at) values (p_post, v, parent, left(body, 500), app.now_ms());
  perform app.tell('person:' || author, 'city');
end $$;

-- ---------------------------------------------------------------------------
-- tapes: playlists people share, and people asking for one
-- ---------------------------------------------------------------------------

-- A playlist on Spotify or Apple Music, with nothing extra on the end. Must match tapeLink in src/data/tapes.ts.
-- shortcut: a spotify.link short link could be any Spotify share, as in jam_link_ok.
create or replace function app.tape_link_ok(l text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(length(l) <= 400 and l ~ '^https://(open\.spotify\.com/playlist/[A-Za-z0-9]{10,40}|spotify\.link/[A-Za-z0-9]{6,32}|music\.apple\.com/[a-z]{2}/playlist/([A-Za-z0-9%._~-]{1,250}/)?pl\.[A-Za-z0-9._-]{4,80})$', false)
$$;

-- The cover comes from the app, so only from where those services keep theirs.
create or replace function app.trusted_cover(u text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(length(u) <= 600 and u ~ '^https://((i|mosaic)\.scdn\.co|image-cdn-[a-z0-9-]+\.spotifycdn\.com|[a-z0-9.-]+\.mzstatic\.com)/[^[:space:]]+$', false)
$$;

create or replace function app.tape_json(v text, x app.tapes) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', x.id::text, 'person', app.person_by_id(x.user_id), 'asking', x.asking, 'title', x.title, 'note', x.note, 'link', x.link, 'cover', x.cover,
    'postedAt', x.created_at, 'mine', x.user_id = v,
    'likes', (select count(*) from app.tape_likes l where l.tape_id = x.id and l.liked),
    'liked', exists (select 1 from app.tape_likes l where l.tape_id = x.id and l.user_id = v and l.liked),
    'replies', (select count(*) from app.bracket_talk c where c.tape_id = x.id and not app.blocked(v, c.user_id)))
$$;

-- The newest tapes, from everywhere. p_asking: only the asks, or only the playlists; null for both.
-- shortcut: the latest 40, page it once that's less than a few days' worth
create or replace function public.get_tapes(p_asking boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  return (select coalesce(jsonb_agg(app.tape_json(v, x) order by x.created_at desc, x.id desc), '[]'::jsonb)
    from (select * from app.tapes t where (p_asking is null or t.asking = p_asking) and not app.blocked(v, t.user_id)
          order by t.created_at desc, t.id desc limit 40) x);
end $$;

-- For the card on City: how many this week, and what the newest is called.
create or replace function public.get_tape_news() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  return jsonb_build_object(
    'week', (select count(*) from app.tapes t where t.created_at > app.now_ms() - 604800000 and not app.blocked(v, t.user_id)),
    'newest', (select t.title from app.tapes t where not app.blocked(v, t.user_id) order by t.created_at desc, t.id desc limit 1));
end $$;

-- One tape and the replies under it. Gone if it's been taken down, or either of you blocked the other.
create or replace function public.get_tape(p_tape bigint) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v text := app.need_me(); x app.tapes;
begin
  select * into x from app.tapes where id = p_tape;
  if x.id is null or app.blocked(v, x.user_id) then raise exception 'no-such-tape'; end if;
  return jsonb_build_object('tape', app.tape_json(v, x), 'comments', app.talk_json(v, null, null, p_tape => x.id));
end $$;

-- Post a playlist, or (no link) ask for one. Three a day, both together. A cover from anywhere odd is left off. Answers its id.
drop function if exists public.post_tape(text, text, text, jsonb);
create or replace function public.post_tape(p_title text, p_note text, p_link text, p_cover text) returns text
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); title text := trim(coalesce(p_title, '')); at bigint := app.now_ms(); tid bigint;
begin
  perform app.need_member();
  if title = '' then raise exception 'no-name'; end if;
  if (select count(*) from app.tapes where user_id = v and created_at > at - 86400000) >= 3 then raise exception 'too-many'; end if;
  if p_link is not null and not app.tape_link_ok(p_link) then raise exception 'bad-link'; end if;
  insert into app.tapes (user_id, asking, title, note, link, cover, created_at)
  values (v, p_link is null, left(title, 60), left(trim(coalesce(p_note, '')), 160), p_link, case when p_link is not null and app.trusted_cover(p_cover) then p_cover end, at) returning id into tid;
  return tid::text;
end $$;

create or replace function public.remove_tape(p_tape bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  delete from app.tapes where id = p_tape and user_id = v;
end $$;

-- Like someone's tape, or take it back. The author hears who, as in like_post.
create or replace function public.like_tape(p_tape bigint, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); at bigint := app.now_ms(); x app.tapes; first_time boolean;
begin
  perform app.need_member();
  select * into x from app.tapes where id = p_tape for update; -- one like at a time, so the five holds
  if x.id is null or app.blocked(v, x.user_id) then raise exception 'no-such-tape'; end if;
  if x.user_id = v then raise exception 'own-tape'; end if;
  if not coalesce(p_on, false) then
    update app.tape_likes set liked = false where tape_id = x.id and user_id = v;
  else
    insert into app.tape_likes (tape_id, user_id, created_at) values (x.id, v, at) on conflict do nothing;
    first_time := found;
    if not first_time then update app.tape_likes set liked = true where tape_id = x.id and user_id = v; end if;
    if first_time and (select notify_likes from app.profiles where id = x.user_id)
       and (select count(*) from app.tape_likes l where l.tape_id = x.id and l.created_at > at - 3600000) <= 5 then
      perform app.push(x.user_id, (select name from app.profiles where id = v) || ' liked your tape', x.title, '/tape/' || x.id);
    end if;
  end if;
  perform app.tell('person:' || x.user_id, 'city');
end $$;

-- Reply to a tape, or to a reply there, with words, a song or both.
create or replace function public.talk_on_tape(p_tape bigint, p_body text, p_parent bigint, p_track jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); body text := trim(coalesce(p_body, '')); author text; parent bigint; tid text; song boolean := coalesce(jsonb_typeof(p_track), 'null') <> 'null';
begin
  perform app.need_member();
  if body = '' and not song then return; end if;
  if (select count(*) from app.bracket_talk where user_id = v and created_at > app.now_ms() - 86400000) >= 60 then raise exception 'too-many'; end if;
  select user_id into author from app.tapes where id = p_tape;
  if author is null or app.blocked(v, author) then raise exception 'no-such-tape'; end if;
  if p_parent is not null then
    select coalesce(t.parent_id, t.id) into parent from app.bracket_talk t where t.id = p_parent and t.tape_id = p_tape;
    if parent is null then raise exception 'comment-gone'; end if;
  end if;
  if song then tid := app.put_track(p_track); end if;
  insert into app.bracket_talk (tape_id, user_id, parent_id, body, track_id, created_at) values (p_tape, v, parent, left(body, 500), tid, app.now_ms());
  perform app.tell('person:' || author, 'city');
end $$;

-- For whoever runs earshot: take down a comment, and the replies under it.
create or replace function app.remove_bracket_talk(p_id bigint) returns void
language sql security definer set search_path = '' as $$
  delete from app.bracket_talk where id = p_id
$$;

-- ---------------------------------------------------------------------------
-- who may call what
-- ---------------------------------------------------------------------------
-- Only signed-in people may call the app's functions. The exceptions are
-- handle_available, which the sign-up screen needs before anyone has logged in,
-- get_session, which simply answers "nobody" to someone who isn't, and
-- join_testers, which earshot.lol/android calls for people who don't have the app yet.

-- ---------------------------------------------------------------------------
-- taking back what you said: only ever your own. A comment or a thread goes with the replies under it.
-- ---------------------------------------------------------------------------

create or replace function public.delete_talk(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  if p_id ~ '^\d+$' then delete from app.bracket_talk where id = p_id::bigint and user_id = v; end if;
end $$;

create or replace function public.delete_thread(p_thread text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  if p_thread ~ '^\d+$' then delete from app.threads where id = p_thread::bigint and user_id = v; end if;
end $$;

create or replace function public.delete_reply(p_reply text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  if p_reply ~ '^\d+$' then delete from app.replies where id = p_reply::bigint and user_id = v; end if;
end $$;

-- Unsend: gone for both of you.
create or replace function public.unsend_message(p_message text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); q app.requests;
begin
  if p_message !~ '^\d+$' then return; end if;
  delete from app.messages m using app.requests r where m.id = p_message::bigint and m.from_id = v and r.id = m.request_id returning r.* into q;
  perform app.tell('person:' || q.from_id, 'chat'); -- nobody, if there was nothing to unsend
  perform app.tell('person:' || q.to_id, 'chat');
end $$;

-- Take your entry out of someone's guestbook.
create or replace function public.unsign_guestbook(p_person text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  perform app.unsign(p_person, v);
  delete from app.bracket_talk where guest_room = p_person and guest_signer = v;
end $$;

-- One guestbook entry and the talk under it. Anyone who can see the room can read it; only its two people can talk.
-- shortcut: an entry the owner tears out keeps its talk in the table, unreachable; clear it in save_room if that grows.
create or replace function public.get_guestbook_talk(p_person text, p_signer text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); e jsonb;
begin
  select x.value into e
    from app.rooms r, jsonb_array_elements(r.doc -> 'sections') sec, jsonb_array_elements(coalesce(sec.value -> 'entries', '[]'::jsonb)) x
    where r.user_id = p_person and sec.value ->> 'kind' = 'guestbook' and x.value ->> 'fromId' = p_signer limit 1;
  if e is null or app.blocked(v, p_person) or app.blocked(v, p_signer) then raise exception 'no-such-entry'; end if;
  return jsonb_build_object(
    'entry', jsonb_build_object('owner', app.person_by_id(p_person), 'person', app.person_by_id(p_signer),
                                'track', (select app.track_json(t) from app.tracks t where t.id = e ->> 'trackId'), 'why', e ->> 'why', 'at', (e ->> 'at')::bigint),
    'canTalk', v in (p_person, p_signer),
    'comments', app.talk_json(v, null, null, null, p_person, p_signer));
end $$;

-- Say something under a guestbook entry, or reply there: the room's owner and the signer only.
create or replace function public.talk_on_guestbook(p_person text, p_signer text, p_body text, p_parent bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); body text := trim(coalesce(p_body, '')); parent bigint;
begin
  perform app.need_member();
  if body = '' then return; end if;
  if v not in (p_person, p_signer) then raise exception 'not-yours'; end if;
  if app.blocked(p_person, p_signer) or not exists (
    select 1 from app.rooms r, jsonb_array_elements(r.doc -> 'sections') sec, jsonb_array_elements(coalesce(sec.value -> 'entries', '[]'::jsonb)) x
    where r.user_id = p_person and sec.value ->> 'kind' = 'guestbook' and x.value ->> 'fromId' = p_signer) then raise exception 'no-such-entry'; end if;
  if (select count(*) from app.bracket_talk where user_id = v and created_at > app.now_ms() - 86400000) >= 60 then raise exception 'too-many'; end if;
  if p_parent is not null then
    select coalesce(t.parent_id, t.id) into parent from app.bracket_talk t where t.id = p_parent and t.guest_room = p_person and t.guest_signer = p_signer;
    if parent is null then raise exception 'comment-gone'; end if;
  end if;
  insert into app.bracket_talk (guest_room, guest_signer, user_id, parent_id, body, created_at) values (p_person, p_signer, v, parent, left(body, 500), app.now_ms());
  perform app.tell('person:' || case when v = p_person then p_signer else p_person end, 'room');
end $$;

-- ---------------------------------------------------------------------------
-- friends
-- ---------------------------------------------------------------------------
-- A friend sees what you have on from anywhere, but only what you play while sharing, and never where you are.

create or replace function app.friends_of(v text) returns setof text
language sql stable set search_path = '' as $$
  select x.id from (
    select case when f.from_id = v then f.to_id else f.from_id end as id from app.friends f
    where f.status = 'accepted' and (f.from_id = v or f.to_id = v)) x
  where not app.blocked(v, x.id)
$$;

-- Whether someone lets people see what they played lately: their room's "recently played" is there and not hidden.
create or replace function app.shows_recent(p text) returns boolean
language sql stable set search_path = '' as $$
  select not exists (select 1 from app.rooms where user_id = p)
      or exists (select 1 from app.rooms r, jsonb_array_elements(r.doc -> 'sections') s
                 where r.user_id = p and s.value ->> 'kind' = 'recent' and s.value ->> 'visibility' is distinct from 'hidden')
$$;

-- Where you stand with someone: 'none', 'sent', 'asked' (they asked you) or 'friends'. A no reads as 'sent' to whoever asked.
create or replace function public.get_friendship(p_person text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v text := app.need_me(); f app.friends;
begin
  if app.blocked(v, p_person) then return 'none'; end if;
  select * into f from app.friends where (from_id = v and to_id = p_person) or (from_id = p_person and to_id = v);
  if not found then return 'none'; end if;
  if f.status = 'accepted' then return 'friends'; end if;
  if f.withdrawn then return 'none'; end if;
  if f.from_id = v then return 'sent'; end if;
  return case when f.status = 'pending' then 'asked' else 'none' end;
end $$;

-- Ask to be friends. If they've already asked you, this is the yes. Returns where you stand now.
create or replace function public.ask_friend(p_person text) returns text
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); at bigint := app.now_ms(); f app.friends;
begin
  perform app.need_member();
  if p_person = v then raise exception 'self'; end if;
  if not exists (select 1 from app.profiles where id = p_person and not seeded) or app.blocked(v, p_person) then raise exception 'unknown-person'; end if;
  -- one at a time: your own asks (for the daily limit), then this pair (you might both be asking right now)
  perform pg_advisory_xact_lock(hashtextextended('friend-asks:' || v, 0));
  perform pg_advisory_xact_lock(hashtextextended('friends:' || least(v, p_person) || ' ' || greatest(v, p_person), 0));
  select * into f from app.friends where (from_id = v and to_id = p_person) or (from_id = p_person and to_id = v);
  if f.status = 'accepted' then return 'friends'; end if;
  if f.from_id = p_person and not f.withdrawn then
    update app.friends set status = 'accepted', answered_at = at where from_id = p_person and to_id = v;
    return 'friends';
  end if;
  if f.from_id = v then
    -- asked before: it's back if it was still waiting, and if they'd said no it only looks that way
    update app.friends set withdrawn = false where from_id = v and to_id = p_person and withdrawn;
    return 'sent';
  end if;
  if (select count(*) from app.friends where from_id = v and created_at > at - 86400000) >= 20 then raise exception 'too-many'; end if;
  if f.from_id is not null then -- they asked once and took it back: now it's you asking
    update app.friends set from_id = v, to_id = p_person, status = 'pending', withdrawn = false, created_at = at, answered_at = null
      where from_id = p_person and to_id = v;
  else
    insert into app.friends (from_id, to_id, created_at) values (v, p_person, at);
  end if;
  return 'sent';
end $$;

-- Say yes or no to someone who asked. A no is never announced.
create or replace function public.answer_friend(p_person text, p_yes boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  update app.friends set status = case when p_yes then 'accepted' else 'declined' end, answered_at = app.now_ms()
    where from_id = p_person and to_id = v and status = 'pending' and not withdrawn and not app.blocked(v, p_person);
  if not found then raise exception 'not-waiting'; end if;
end $$;

-- Take back your ask, or stop being friends. They aren't told. After you've stopped being friends, them asking again
-- doesn't reach you (it's kept as a no from you); you asking them does.
create or replace function public.end_friend(p_person text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  update app.friends set from_id = p_person, to_id = v, status = 'declined', withdrawn = true, answered_at = app.now_ms()
    where status = 'accepted' and ((from_id = v and to_id = p_person) or (from_id = p_person and to_id = v));
  if not found then
    update app.friends set withdrawn = true where from_id = v and to_id = p_person and status <> 'accepted';
  end if;
end $$;

-- People who've asked to be your friend, latest first.
-- shortcut: the latest 200, and answering some brings up the rest. Page it if anyone ever gets near that.
create or replace function public.get_friend_asks() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.person order by x.created_at desc), '[]'::jsonb) from (
    select app.person_json(p) as person, f.created_at
    from app.friends f join app.profiles p on p.id = f.from_id
    where f.to_id = app.me() and f.status = 'pending' and not f.withdrawn and not app.blocked(f.to_id, f.from_id)
    order by f.created_at desc limit 200) x
$$;

-- Your friends, whoever has something on first, then by when they last did. The song is what they have on while sharing,
-- or the last one they played while sharing (unless they hide those). Timed from when it went on, so a song left
-- running after someone went off air says nothing about when they stopped.
create or replace function public.get_friends() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v text := app.me(); at bigint := app.now_ms();
begin
  if v is null then return '[]'::jsonb; end if;
  return (
    select coalesce(jsonb_agg(
        jsonb_build_object('person', x.person, 'link', app.link_json(v, x.id), 'song', case when x.track is not null then jsonb_build_object(
          'track', x.track, 'status', case when x.live then 'playing' when x.kind = 'share' then 'shared' else 'played' end,
          'minutesAgo', case when x.live then 0 else greatest(0, round((at - x.started_at) / 60000.0))::integer end,
          'note', x.note, 'saved', x.saved) end)
        order by coalesce(x.live, false) desc, x.started_at desc nulls last, x.name), '[]'::jsonb)
    from (
      select u.id, u.name, app.person_json(u) as person, l.live, l.kind, l.note, l.started_at,
        case when t.id is not null then app.track_json(t) end as track,
        exists (select 1 from app.saves s where s.user_id = v and s.track_id = t.id) as saved
      from app.friends_of(v) fr(id)
      join app.profiles u on u.id = fr.id
      left join lateral (
        select pl.track_id, pl.kind, pl.note, pl.started_at,
          pl.ended_at is null and pl.area_id is not null and u.sharing and pl.started_at > at - 7200000 as live
        from app.plays pl
        where pl.user_id = u.id and (pl.on_air or pl.area_id is not null) and pl.started_at > at - 30 * 86400000::bigint
        order by pl.started_at desc, pl.id desc limit 1) l on l.live or app.shows_recent(u.id)
      left join app.tracks t on t.id = l.track_id
    ) x);
end $$;

-- Which of your friends have played an artist while sharing in the last 90 days, and the song they played most.
create or replace function public.get_artist_friends(p_artist text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('person', app.person_by_id(x.user_id), 'track', app.track_by_id(x.top)) order by x.n desc, x.user_id), '[]'::jsonb)
  from (
    select pl.user_id, count(*) as n, mode() within group (order by pl.track_id) as top
    from app.friends_of(app.me()) fr(id)
    join app.plays pl on pl.user_id = fr.id
    join app.tracks t on t.id = pl.track_id
    where lower(t.artist) = lower(trim(p_artist)) and (pl.on_air or pl.area_id is not null)
      and pl.started_at > app.now_ms() - 90 * 86400000::bigint and app.shows_recent(pl.user_id)
    group by pl.user_id) x
$$;

create or replace function app.on_friend() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.tell('person:' || new.to_id, 'inbox');
  if tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'declined' then return null; end if; -- a no is silent
  perform app.tell('person:' || new.from_id, 'inbox');
  return null;
end $$;
create or replace trigger tell_friend after insert or update on app.friends for each row execute function app.on_friend();

-- One notification every three hours at most, however many people ask. It covers everyone who's asked since the last one.
-- A yes tells the one who asked, every time (a no never does).
create or replace function app.push_on_friend() returns trigger
language plpgsql security definer set search_path = '' as $$
declare sender text; at bigint := app.now_ms(); told bigint; n integer;
begin
  if tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    if (select notify_friends from app.profiles where id = new.from_id) then
      perform app.push(new.from_id, coalesce((select name from app.profiles where id = new.to_id), 'They') || ' said yes',
        'You''re friends now.', '/room/' || new.to_id);
    end if;
    return null;
  end if;
  if new.status <> 'pending' or new.withdrawn then return null; end if;
  if tg_op = 'UPDATE' and new.from_id = old.from_id then return null; end if; -- taken back and asked again: they've heard
  select friends_told_at into told from app.profiles where id = new.to_id and notify_friends;
  update app.profiles set friends_told_at = at where id = new.to_id and notify_friends and friends_told_at <= at - 10800000;
  if not found then return null; end if; -- turned off, or told lately
  select count(*)::integer into n from app.friends
    where to_id = new.to_id and status = 'pending' and not withdrawn and created_at > told;
  select name into sender from app.profiles where id = new.from_id;
  perform app.push(new.to_id, case when n > 1 then n || ' people want' else coalesce(sender, 'Someone') || ' wants' end || ' to be friends',
    'Yes, or let it pass.', '/inbox');
  return null;
end $$;
create or replace trigger push_friend after insert or update on app.friends for each row execute function app.push_on_friend();

-- ---- hand-me-downs ----------------------------------------------------------

-- What someone's friends have played while sharing since a moment, leaving out anyone who hides their recently played.
create or replace function app.friend_plays(v text, since bigint) returns table (user_id text, track_id text, artist text)
language sql stable set search_path = '' as $$
  select pl.user_id, pl.track_id, lower(t.artist)
  from (select f.id from app.friends_of(v) f(id) where app.shows_recent(f.id)) fr
  join app.plays pl on pl.user_id = fr.id
  join app.tracks t on t.id = pl.track_id
  where (pl.on_air or pl.area_id is not null) and pl.started_at > since
$$;

-- The five artists most of someone's friends have had on since a moment, leaving out the ones in skip (lower case).
-- By how many friends, then by plays, counting at most 10 from each so nobody's loop takes over.
create or replace function app.friend_chart(v text, since bigint, skip text[]) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('track', app.track_by_id(c.top), 'friends', c.friends,
      'people', (select jsonb_agg(app.person_by_id(x.id) order by x.i) from unnest(c.who[1:3]) with ordinality x(id, i)))
      order by c.friends desc, c.n desc, c.artist), '[]'::jsonb)
  from (
    select a.artist, count(*)::integer as friends, sum(least(a.n, 10)) as n,
      array_agg(a.user_id order by a.n desc, a.user_id) as who, (array_agg(a.top order by a.n desc, a.user_id))[1] as top
    from (select fp.artist, fp.user_id, count(*) as n, mode() within group (order by fp.track_id) as top
          from app.friend_plays(v, since) fp where fp.artist <> all (skip) group by fp.artist, fp.user_id) a
    group by a.artist order by friends desc, n desc, a.artist limit 5) c
$$;

-- For the You page: one artist a week that a friend keeps playing and you never have, the five artists most of your
-- friends have had on in the last two weeks, and the five of those (going further down) that are new to you.
--   pick: they've played it 3+ times in two weeks, and you share at least one other artist. Closer taste and more plays win.
--   fresh: never played, saved, in your room, in your Last.fm top, or picked for you before (this week's pick included).
create or replace function public.get_hand_me_downs() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); at bigint := app.now_ms(); fortnight bigint := at - 14 * 86400000::bigint;
  week bigint := at - 7 * 86400000::bigint; mine text[]; known text[]; pick app.hand_me_downs; chart jsonb; fresh jsonb := '[]';
begin
  chart := app.friend_chart(v, fortnight, '{}');

  -- opening the page twice at once shouldn't make two picks
  perform pg_advisory_xact_lock(hashtextextended('hand-me-downs:' || v, 0));
  select h.* into pick from app.hand_me_downs h
    where h.user_id = v and h.picked_at > week
      and h.friend_id in (select app.friends_of(v)) and app.shows_recent(h.friend_id) -- still friends, still showing
    order by h.picked_at desc limit 1;
  if chart <> '[]'::jsonb then
    mine := array(select distinct lower(t.artist) from app.plays pl join app.tracks t on t.id = pl.track_id where pl.user_id = v
      union select lower(x) from app.profiles p, unnest(p.lastfm_top || p.lastfm_top_all) x where p.id = v);
    known := mine || array(select lower(t.artist) from app.saves s join app.tracks t on t.id = s.track_id where s.user_id = v
      union select lower(t.artist) from app.shown_tracks(v) s join app.tracks t on t.id = s
      union select h.artist from app.hand_me_downs h where h.user_id = v);
  end if;
  if pick.user_id is null and chart <> '[]'::jsonb then
    insert into app.hand_me_downs (user_id, artist, friend_id, track_id, because, picked_at)
    select v, c.artist, c.user_id, c.top, b.because, at
    from (select fp.user_id, fp.artist, count(*) as n, mode() within group (order by fp.track_id) as top
          from app.friend_plays(v, fortnight) fp
          where fp.artist <> '' and fp.artist <> all (known) group by fp.user_id, fp.artist having count(*) >= 3) c
    join (select a.user_id, count(*) filter (where a.both)::numeric / count(*) as close,
            (array_agg(a.name order by a.n desc, a.name) filter (where a.both))[1] as because
          from (select fp.user_id, count(*) as n, max(t.artist) as name, fp.artist = any (mine) as both
                from app.friend_plays(v, at - 90 * 86400000::bigint) fp join app.tracks t on t.id = fp.track_id
                where fp.artist <> '' group by fp.user_id, fp.artist) a
          group by a.user_id) b on b.user_id = c.user_id and b.because is not null
    order by least(c.n, 20) * sqrt(b.close) desc, c.n desc, c.artist, c.user_id limit 1
    returning * into pick;
  end if;
  if chart <> '[]'::jsonb then fresh := app.friend_chart(v, fortnight, known || array['', coalesce(pick.artist, '')]); end if;

  return jsonb_build_object('chart', chart, 'fresh', fresh, 'pick', case when pick.user_id is not null then jsonb_build_object(
    'track', app.track_by_id(pick.track_id), 'person', app.person_by_id(pick.friend_id), 'because', pick.because) end);
end $$;

-- ---- jams ---------------------------------------------------------------------
-- A jam: a room anyone in the world can walk into, around a host's Spotify Jam. Spotify plays the music in sync for those
-- who join the Jam through its link; earshot is the room: the link, what the host has on (if they're on air) and a chat.
-- A jam is over when the host ends it, or after 30 minutes with nobody opening it, nobody saying anything and the host
-- playing nothing. Earshot can't see the Spotify Jam itself, so it can't tell when that ends.
create table if not exists app.jams (
  id bigint generated always as identity primary key,
  host_id text not null references app.profiles (id) on delete cascade,
  name text not null,
  link text not null,
  created_at bigint not null,
  ended_at bigint
);
create index if not exists jams_open on app.jams (created_at) where ended_at is null;
create index if not exists jams_by_host on app.jams (host_id, created_at);
-- Who's been in, when they last had it open, and whether the host put them out.
create table if not exists app.jam_people (
  jam_id bigint not null references app.jams (id) on delete cascade,
  user_id text not null references app.profiles (id) on delete cascade,
  seen_at bigint not null,
  removed boolean not null default false,
  primary key (jam_id, user_id)
);
create table if not exists app.jam_messages (
  id bigint generated always as identity primary key,
  jam_id bigint not null references app.jams (id) on delete cascade,
  user_id text not null references app.profiles (id) on delete cascade,
  body text not null,
  created_at bigint not null
);
create index if not exists jam_messages_by_jam on app.jam_messages (jam_id, created_at);
create index if not exists jam_messages_by_user on app.jam_messages (user_id, created_at);
-- the message this one answers, in the same jam
alter table app.jam_messages add column if not exists reply_to bigint references app.jam_messages (id) on delete set null;
-- when they were last notified about this jam's chat, and how many in a row since a five-minute gap
alter table app.jam_people add column if not exists told_at bigint not null default 0;
alter table app.jam_people add column if not exists told_n integer not null default 0;
alter table app.jams enable row level security;
alter table app.jam_people enable row level security;
alter table app.jam_messages enable row level security;
revoke all on app.jams, app.jam_people, app.jam_messages from public, anon, authenticated;

-- A Spotify Jam invite: the short link Spotify's Share button gives, or the long one it opens.
-- shortcut: checks the shape only; a spotify.link short link could be any Spotify share. Resolve it on the server if people paste the wrong thing.
create or replace function app.jam_link_ok(l text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(length(l) <= 200 and l ~ '^https://(open\.spotify\.com/socialsession/[A-Za-z0-9]{6,64}|spotify\.link/[A-Za-z0-9]{6,32})/?(\?[A-Za-z0-9=&_.-]*)?$', false)
$$;

-- What the host has on, only while they're on air.
create or replace function app.jam_playing(host text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select app.track_json(t) from app.plays pl join app.tracks t on t.id = pl.track_id join app.profiles u on u.id = pl.user_id
  where pl.user_id = host and u.sharing and pl.ended_at is null and pl.started_at > app.now_ms() - 7200000
  order by pl.started_at desc, pl.id desc limit 1
$$;

create or replace function app.jam_live(j app.jams) returns boolean
language sql stable security definer set search_path = '' as $$
  select j.ended_at is null and greatest(
    j.created_at,
    (select max(p.seen_at) from app.jam_people p where p.jam_id = j.id and not p.removed),
    (select max(m.created_at) from app.jam_messages m where m.jam_id = j.id),
    (select max(pl.started_at) from app.plays pl where pl.user_id = j.host_id)
  ) > app.now_ms() - 1800000
$$;

-- In the jam right now: had it open in the last ten minutes, or is playing what the host has on (app closed, still listening).
create or replace function app.jam_in(p app.jam_people) returns boolean
language sql stable security definer set search_path = '' as $$
  select not p.removed and (p.seen_at > app.now_ms() - 600000 or exists (
    select 1 from app.jams j
    join app.plays hp on hp.user_id = j.host_id and hp.ended_at is null and hp.started_at > app.now_ms() - 7200000
    join app.plays mp on mp.user_id = p.user_id and mp.ended_at is null and mp.started_at > app.now_ms() - 7200000 and mp.track_id = hp.track_id
    where j.id = p.jam_id))
$$;

-- Everyone in it (see jam_in), less anyone either of you blocked.
create or replace function app.jam_here(j bigint, v text) returns setof text
language sql stable security definer set search_path = '' as $$
  select p.user_id from app.jam_people p
  where p.jam_id = j and app.jam_in(p) and not app.blocked(v, p.user_id)
$$;

-- Both in the same jam today (and neither left nor was put out).
create or replace function app.jammed_together(a text, b text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.jam_people x join app.jam_people y on y.jam_id = x.jam_id join app.jams j on j.id = x.jam_id
    where x.user_id = a and y.user_id = b and not x.removed and not y.removed and j.created_at > app.now_ms() - 86400000)
$$;

-- A jam holds 30 at a time. The host and anyone already in always get in; a spot frees when someone leaves, or ten minutes after they close it and stop playing along.
-- shortcut: two people walking in at the same moment can take it to 31. Lock the jam row if that ever matters.
create or replace function app.jam_full(j app.jams, v text) returns boolean
language sql stable security definer set search_path = '' as $$
  select v <> j.host_id
    and not exists (select 1 from app.jam_people p where p.jam_id = j.id and p.user_id = v and app.jam_in(p))
    and (select count(*) from app.jam_people p where p.jam_id = j.id and app.jam_in(p)) >= 30
$$;

-- The jams on now, anywhere in the world: the busiest first.
create or replace function public.get_jams() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  return (select coalesce(jsonb_agg(x.j order by x.here desc, x.at desc), '[]'::jsonb) from (
    select jsonb_build_object('id', j.id::text, 'name', j.name, 'host', app.person_by_id(j.host_id), 'startedAt', j.created_at,
             'here', (select count(*) from app.jam_here(j.id, v)), 'playing', app.jam_playing(j.host_id)) as j,
           (select count(*) from app.jam_here(j.id, v)) as here, j.created_at as at
    from app.jams j
    where j.ended_at is null and j.created_at > app.now_ms() - 86400000 * 2 and app.jam_live(j) and not app.blocked(v, j.host_id)
      and not exists (select 1 from app.jam_people p where p.jam_id = j.id and p.user_id = v and p.removed)
    order by 2 desc, 3 desc limit 50) x);
end $$;

-- A jam, with you counted as in it. Its chat leaves out people either of you blocked.
create or replace function public.get_jam(p_jam bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); j app.jams; at bigint := app.now_ms();
begin
  select * into j from app.jams where id = p_jam;
  if j.id is null or app.blocked(v, j.host_id) then raise exception 'no-such-jam'; end if;
  if exists (select 1 from app.jam_people p where p.jam_id = j.id and p.user_id = v and p.removed) then raise exception 'removed'; end if;
  if not app.jam_live(j) then raise exception 'jam-over'; end if;
  if app.jam_full(j, v) then raise exception 'jam-full'; end if;
  insert into app.jam_people (jam_id, user_id, seen_at) values (j.id, v, at)
    on conflict (jam_id, user_id) do update set seen_at = excluded.seen_at;
  return jsonb_build_object('id', j.id::text, 'name', j.name, 'link', j.link, 'host', app.person_by_id(j.host_id), 'mine', j.host_id = v,
    'startedAt', j.created_at, 'playing', app.jam_playing(j.host_id),
    'here', (select coalesce(jsonb_agg(app.person_by_id(h)), '[]'::jsonb) from (select h from app.jam_here(j.id, v) h limit 30) x),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id::text, 'person', app.person_by_id(m.user_id), 'body', m.body, 'at', m.created_at, 'mine', m.user_id = v,
                     -- what it answers, unless that was someone you've blocked
                     'replyTo', (select jsonb_build_object('id', r.id::text, 'person', app.person_by_id(r.user_id), 'body', left(r.body, 140), 'mine', r.user_id = v)
                                 from app.jam_messages r where r.id = m.reply_to and not app.blocked(v, r.user_id)))
                   order by m.created_at, m.id), '[]'::jsonb)
                 from (select * from app.jam_messages where jam_id = j.id and not app.blocked(v, user_id) order by created_at desc, id desc limit 200) m));
end $$;

-- Start a jam around your Spotify Jam link. Any jam you had going ends. Answers its id.
create or replace function public.start_jam(p_name text, p_link text) returns text
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); nm text := trim(coalesce(p_name, '')); lk text := trim(coalesce(p_link, '')); at bigint := app.now_ms(); jid bigint;
begin
  perform app.need_member();
  if nm = '' then raise exception 'no-name'; end if;
  if not app.jam_link_ok(lk) then raise exception 'bad-link'; end if;
  if (select count(*) from app.jams where host_id = v and created_at > at - 86400000) >= 10 then raise exception 'too-many'; end if;
  update app.jams set ended_at = at where host_id = v and ended_at is null;
  insert into app.jams (host_id, name, link, created_at) values (v, left(nm, 60), lk, at) returning jams.id into jid;
  insert into app.jam_people (jam_id, user_id, seen_at) values (jid, v, at);
  return jid::text;
end $$;

-- Tell everyone who's in it that something changed.
create or replace function app.tell_jam(j bigint) returns void
language sql security definer set search_path = '' as $$
  select app.tell('person:' || p.user_id, 'jam') from app.jam_people p
  where p.jam_id = j and not p.removed and p.seen_at > app.now_ms() - 600000
$$;

create or replace function public.end_jam(p_jam bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  update app.jams set ended_at = app.now_ms() where id = p_jam and host_id = v and ended_at is null;
  if found then perform app.tell_jam(p_jam); end if;
end $$;

-- Leave a jam: off the list of who's here straight away, and a spot frees for someone else.
create or replace function public.leave_jam(p_jam bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  delete from app.jam_people where jam_id = p_jam and user_id = v and not removed;
  if found then perform app.tell_jam(p_jam); end if;
end $$;

-- Tell everyone in a jam who isn't looking at it about each thing said there. The first three in a row buzz; after that
-- they come quietly, until five minutes pass with none. Not if they've turned jam notifications off or either has blocked
-- the other. In until they leave, or the jam ends.
create or replace function app.push_jam(j app.jams, v text, said text) returns void
language plpgsql security definer set search_path = '' as $$
declare at bigint := app.now_ms(); who text := coalesce((select name from app.profiles where id = v), 'Someone'); r record;
begin
  for r in
    update app.jam_people p set told_n = case when p.told_at <= at - 300000 then 1 else p.told_n + 1 end, told_at = at
    from app.profiles pr
    where p.jam_id = j.id and pr.id = p.user_id and p.user_id <> v and not p.removed and pr.notify_jams
      and p.seen_at < at - 45000  -- on the screen, it asks every 20 seconds: they've seen it
      and not app.blocked(p.user_id, v)
    returning p.user_id, p.told_n
  loop
    perform app.push(r.user_id, j.name, who || ': ' || left(said, 120), '/jam/' || j.id, r.told_n > 3);
  end loop;
end $$;

-- Say something in a jam, maybe in answer to one of its messages. Up to 20 a minute and 1,000 a day.
drop function if exists public.say_in_jam(bigint, text);
create or replace function public.say_in_jam(p_jam bigint, p_body text, p_reply_to text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me(); said text := trim(coalesce(p_body, '')); j app.jams; at bigint := app.now_ms();
begin
  perform app.need_member();
  if said = '' then return; end if;
  select * into j from app.jams where id = p_jam;
  if j.id is null or app.blocked(v, j.host_id) then raise exception 'no-such-jam'; end if;
  if exists (select 1 from app.jam_people p where p.jam_id = j.id and p.user_id = v and p.removed) then raise exception 'removed'; end if;
  if not app.jam_live(j) then raise exception 'jam-over'; end if;
  if app.jam_full(j, v) then raise exception 'jam-full'; end if;
  if (select count(*) from app.jam_messages where user_id = v and created_at > at - 60000) >= 20
     or (select count(*) from app.jam_messages where user_id = v and created_at > at - 86400000) >= 1000 then raise exception 'too-many'; end if;
  insert into app.jam_messages (jam_id, user_id, body, created_at, reply_to) values (j.id, v, left(said, 500), at,
    (select r.id from app.jam_messages r where p_reply_to ~ '^\d{1,18}$' and r.id = case when p_reply_to ~ '^\d{1,18}$' then p_reply_to::bigint end and r.jam_id = j.id));
  insert into app.jam_people (jam_id, user_id, seen_at) values (j.id, v, at)
    on conflict (jam_id, user_id) do update set seen_at = excluded.seen_at;
  perform app.tell_jam(j.id);
  perform app.push_jam(j, v, left(said, 500));
end $$;

-- The host puts someone out. They can't see it, find it or talk in it again.
create or replace function public.remove_from_jam(p_jam bigint, p_person text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := app.need_me();
begin
  if p_person = v or not exists (select 1 from app.jams where id = p_jam and host_id = v) then raise exception 'not-yours'; end if;
  insert into app.jam_people (jam_id, user_id, seen_at, removed) values (p_jam, p_person, app.now_ms(), true)
    on conflict (jam_id, user_id) do update set removed = true;
  perform app.tell('person:' || p_person, 'jam');
  perform app.tell_jam(p_jam);
end $$;

-- ---- a limit on requests -----------------------------------------------------
-- Supabase's API runs limit_requests before every request. More than 300 a minute or 20,000 a day from one person is a
-- script, not a phone, so it's refused until the next minute or day. If the counting itself ever breaks, requests go through.
-- To switch it off: alter role authenticator reset pgrst.db_pre_request; notify pgrst, 'reload config';
-- shortcut: doesn't count people who aren't logged in (all they can reach is tiny) or requests that end in an error, and
-- many accounts each get their own limit; if that's abused, it takes a limit in front of the database.

-- Someone can have a few rows: requests at the same moment each take a free one, so none waits for another.
create unlogged table if not exists app.request_counts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  minute bigint not null,
  this_minute integer not null,
  day bigint not null,
  today integer not null
) with (fillfactor = 50);
create index if not exists request_counts_by_user on app.request_counts (user_id);
alter table app.request_counts enable row level security;

create or replace function public.limit_requests() returns void
language plpgsql security definer set search_path = '' as $$
declare
  who uuid; mi bigint := app.now_ms() / 60000; da bigint := app.now_ms() / 86400000;
  lately bigint := 0; so_far bigint := 0; not_post boolean := false;
begin
  begin
    who := auth.uid();
    if who is null then return; end if; -- nobody logged in, or our own server
    if current_setting('transaction_read_only') = 'on' then
      -- can't count here. The app only ever asks with POST, and what it asks for is made countable below
      not_post := current_setting('request.method', true) in ('GET', 'HEAD') and current_setting('request.path', true) like '%rpc/%';
    else
      select coalesce(sum(c.this_minute) filter (where c.minute = mi), 0), coalesce(sum(c.today) filter (where c.day = da), 0)
        into lately, so_far from app.request_counts c where c.user_id = who;
      if lately < 300 and so_far < 20000 then
        update app.request_counts c set
            this_minute = case when c.minute = mi then c.this_minute + 1 else 1 end, minute = mi,
            today = case when c.day = da then c.today + 1 else 1 end, day = da
          where c.id = (select f.id from app.request_counts f where f.user_id = who limit 1 for update skip locked);
        if not found then
          insert into app.request_counts (user_id, minute, this_minute, day, today) values (who, mi, 1, da, 1);
        end if;
      end if;
    end if;
  exception when others then
    raise warning 'a request could not be counted: %', sqlerrm;
    return;
  end;
  if not_post then
    raise sqlstate 'PGRST' using message = '{"code":"not-post","message":"not-post"}', detail = '{"status":405,"headers":{}}';
  elsif lately >= 300 or so_far >= 20000 then
    raise sqlstate 'PGRST' using message = '{"code":"too-many","message":"too-many"}', detail = '{"status":429,"headers":{}}';
  end if;
end $$;

revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.handle_new_user() from authenticated;
grant execute on function public.handle_available(text) to anon, authenticated;
grant execute on function public.get_session() to anon, authenticated;
grant execute on function public.join_testers(text, text, text) to anon, authenticated;
revoke execute on function public.lastfm_due(integer) from authenticated;
revoke execute on function public.lastfm_set(text, text, jsonb, text, boolean, bigint), public.lastfm_again(text, text, text, bigint[]) from authenticated;
grant execute on function public.lastfm_due(integer), public.lastfm_set(text, text, jsonb, text, boolean, bigint), public.lastfm_again(text, text, text, bigint[]) to service_role;
revoke execute on function public.lastfm_top_due(integer) from authenticated;
revoke execute on function public.lastfm_set_top(text, text[], text[], text, text[]) from authenticated;
grant execute on function public.lastfm_top_due(integer), public.lastfm_set_top(text, text[], text[], text, text[]) to service_role;
revoke execute on function public.lastfm_known(text) from public, anon, authenticated;
grant execute on function public.lastfm_known(text) to service_role;
revoke execute on function public.tracks_to_check(integer) from authenticated;
revoke execute on function public.tracks_checked(jsonb, text[], text[]) from authenticated;
grant execute on function public.tracks_to_check(integer), public.tracks_checked(jsonb, text[], text[]) to service_role;

grant execute on function public.limit_requests() to anon, authenticated, service_role;

-- The API runs a "stable" function in a read-only transaction, where a request can't be counted. So everything the app can
-- call is "volatile", except two that answer yes or no. A script that replaces one of them has to run this again after.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.provolatile <> 'v'
             and p.proname not in ('may_listen', 'handle_available') and has_function_privilege('authenticated', p.oid, 'execute') loop
    execute format('alter function %s volatile', f);
  end loop;
end $$;

-- Switch the limit on (the role is Supabase's own; the tests don't have it).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    alter role authenticator set pgrst.db_pre_request = 'public.limit_requests';
  end if;
end $$;
notify pgrst, 'reload schema';
notify pgrst, 'reload config';
