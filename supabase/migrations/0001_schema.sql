-- Reclub schema (text IDs for app entities to match existing frontend; UUID for auth)
create extension if not exists pgcrypto;

create table if not exists public.clubs (
  id text primary key,
  name text not null,
  logo_text text not null default '',
  logo_bg text not null default '#ffffff',
  logo_color text not null default '#111827',
  created_at timestamptz not null default now()
);

create table if not exists public.players (
  id text primary key,
  auth_user_id uuid unique references auth.users(id) on delete set null,
  email text unique,
  display_name text not null,
  initials text not null,
  avatar_color text not null default '#3b38f2',
  club_id text references public.clubs(id) on delete set null,
  club_name text not null default '',
  location text not null default '',
  dupr numeric(4,2) not null default 0,
  kudos_base jsonb not null default '{"driving":0,"serve":0,"dinking":0,"volley":0,"dropShot":0,"sportsmanship":0}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.meets (
  id text primary key,
  club_id text references public.clubs(id) on delete set null,
  organizer_id text references public.players(id) on delete set null,
  title text not null,
  description text not null default '',
  sport text not null default 'Pickleball',
  tag text not null default 'Social',
  venue text not null default '',
  location text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz,
  time_label text not null default '',
  date_label text not null default '',
  fee numeric(10,2) not null default 0,
  max_players int not null default 0,
  distance_km numeric(6,2) not null default 0,
  status text not null default 'open', -- open/ended/full/cancelled
  logo_text text not null default '',
  logo_bg text not null default '#ffffff',
  logo_color text not null default '#111827',
  source text not null default 'app', -- discover/past
  created_at timestamptz not null default now()
);

create table if not exists public.meet_participants (
  meet_id text not null references public.meets(id) on delete cascade,
  player_id text not null references public.players(id) on delete cascade,
  is_joined boolean not null default true,
  is_waitlisted boolean not null default false,
  payment_status text not null default 'unpaid' check (payment_status in ('paid','unpaid','waived')),
  joined_at timestamptz not null default now(),
  primary key (meet_id, player_id)
);

create table if not exists public.matches (
  id text primary key,
  meet_id text not null references public.meets(id) on delete cascade,
  round int not null default 1,
  court text not null default '',
  winner text not null check (winner in ('A','B')),
  games jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.match_players (
  match_id text not null references public.matches(id) on delete cascade,
  player_id text not null references public.players(id) on delete cascade,
  team text not null check (team in ('A','B')),
  primary key (match_id, player_id)
);

create table if not exists public.kudos (
  id bigserial primary key,
  meet_id text not null references public.meets(id) on delete cascade,
  player_id text not null references public.players(id) on delete cascade,
  category text not null check (category in ('driving','serve','dinking','volley','dropShot','sportsmanship')),
  given_by text not null references public.players(id) on delete cascade,
  created_at timestamptz not null default now(),
  -- one total across all users, per player/category/meet
  unique (meet_id, player_id, category)
);

create table if not exists public.threads (
  id text primary key,
  type text not null check (type in ('direct','club','activity')),
  title text not null,
  meet_id text references public.meets(id) on delete set null,
  club_id text references public.clubs(id) on delete set null,
  avatar_type text not null default 'person',
  avatar_text text not null default '',
  avatar_color text not null default '#4b5563',
  created_at timestamptz not null default now()
);

create table if not exists public.thread_members (
  thread_id text not null references public.threads(id) on delete cascade,
  player_id text not null references public.players(id) on delete cascade,
  muted boolean not null default false,
  unread boolean not null default false,
  last_read_at timestamptz,
  primary key (thread_id, player_id)
);

create table if not exists public.messages (
  id bigserial primary key,
  thread_id text not null references public.threads(id) on delete cascade,
  sender_id text references public.players(id) on delete set null,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.feed_posts (
  id text primary key,
  club_id text references public.clubs(id) on delete set null,
  club_name text not null default '',
  club_badge text not null default '',
  author_id text references public.players(id) on delete set null,
  author_name text not null default '',
  is_announcement boolean not null default false,
  title text not null,
  body text not null,
  rsvp_link text not null default '',
  embedded_meet jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.post_reactions (
  post_id text not null references public.feed_posts(id) on delete cascade,
  player_id text not null references public.players(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, player_id)
);

create table if not exists public.post_comments (
  id bigserial primary key,
  post_id text not null references public.feed_posts(id) on delete cascade,
  author_id text references public.players(id) on delete set null,
  author_name text not null default '',
  body text not null,
  created_at timestamptz not null default now()
);

-- Helpful indexes
create index if not exists idx_meets_starts_at on public.meets(starts_at);
create index if not exists idx_meet_participants_meet on public.meet_participants(meet_id);
create index if not exists idx_messages_thread_created on public.messages(thread_id, created_at);
create index if not exists idx_kudos_meet on public.kudos(meet_id);
create index if not exists idx_post_comments_post on public.post_comments(post_id, created_at);

-- Current player helper
create or replace function public.current_player_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select id from public.players where auth_user_id = auth.uid() limit 1;
$$;

create or replace function public.is_meet_organizer(p_meet_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from public.meets m
    where m.id = p_meet_id and m.organizer_id = public.current_player_id()
  );
$$;

create or replace function public.is_thread_member(p_thread_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from public.thread_members tm
    where tm.thread_id = p_thread_id and tm.player_id = public.current_player_id()
  );
$$;
