-- 0016_profile_me.sql
-- "My Profile" view data. Safe to re-run.
--
-- profile-me.html shows the signed-in player's own header and sport cards.
-- Identity already lives in public.players (0015 added username/gender/
-- age_group/avatar_url). This migration adds the one missing header field
-- (bio) and the per-sport ratings/stat counters used by the card:
--   DUPR 2.531 NR  +  Drive / Serve / Returning pills
--
-- Keep using players + player_sports rather than introducing parallel
-- profiles/user_sports tables; auth and club membership already key off
-- public.players.

alter table public.players
  add column if not exists bio text not null default '';

alter table public.player_sports
  add column if not exists dupr_rating numeric(5,3),
  add column if not exists dupr_rank   text not null default '',
  add column if not exists drive       integer not null default 0,
  add column if not exists serve       integer not null default 0,
  add column if not exists returning_count integer not null default 0;

-- Seed the per-sport rating from the player's existing DUPR where it is blank.
update public.player_sports ps
set dupr_rating = p.dupr
from public.players p
where ps.player_id = p.id
  and ps.sport_name = 'Pickleball'
  and ps.dupr_rating is null;

-- Existing tables already have grants and RLS from 0015; new columns inherit
-- both, so nothing else to change here.
