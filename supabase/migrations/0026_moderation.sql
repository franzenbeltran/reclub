-- 0026_moderation.sql
-- Reporting messages, meets and players, plus a small admin queue.
-- Safe to re-run. Run after 0025.
--
-- To make someone an admin, run this once in the SQL Editor (it cannot be done
-- from the app):  update public.players set is_admin = true where email = 'you@example.com';

-- ---------------------------------------------------------------------------
-- 1) Admin flag, protected from self-service edits.
-- ---------------------------------------------------------------------------
alter table public.players
  add column if not exists is_admin boolean not null default false;

create or replace function public.protect_player_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- auth.uid() is null for service-role / admin maintenance updates.
  if auth.uid() is not null then
    new.id := old.id;
    new.auth_user_id := old.auth_user_id;
    new.email := old.email;
    new.dupr := old.dupr;
    new.kudos_base := old.kudos_base;
    new.initials := old.initials;
    new.avatar_color := old.avatar_color;
    new.created_at := old.created_at;
    new.is_admin := old.is_admin;
  end if;
  return new;
end;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select p.is_admin from public.players p where p.id = public.current_player_id()), false);
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- 2) Reports: meets can be reported, status tracking, one open report per
--    reporter and target.
-- ---------------------------------------------------------------------------
alter table public.reports drop constraint if exists reports_target_type_check;
alter table public.reports
  add constraint reports_target_type_check check (target_type in ('player', 'message', 'post', 'meet'));

alter table public.reports add column if not exists status text not null default 'open';
alter table public.reports add column if not exists resolved_by text references public.players(id) on delete set null;
alter table public.reports add column if not exists resolved_at timestamptz;

alter table public.reports drop constraint if exists reports_status_check;
alter table public.reports
  add constraint reports_status_check check (status in ('open', 'actioned', 'dismissed'));

create unique index if not exists reports_one_open_per_target
  on public.reports (reporter_id, target_type, target_id)
  where status = 'open';

-- ---------------------------------------------------------------------------
-- 3) Admin queue. Reads and actions go through these two functions only.
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_reports(p_status text default 'open')
returns table (
  id bigint,
  target_type text,
  target_id text,
  reason text,
  details text,
  status text,
  created_at timestamptz,
  reporter_name text,
  preview text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only.';
  end if;
  return query
  select
    r.id, r.target_type, r.target_id, r.reason, r.details, r.status, r.created_at,
    coalesce(rp.display_name, 'Someone'),
    case r.target_type
      when 'message' then (select left(coalesce(nullif(m.body, ''), '(removed or image)'), 200) from public.messages m where m.id::text = r.target_id)
      when 'meet'    then (select mt.title from public.meets mt where mt.id = r.target_id)
      when 'player'  then (select pl.display_name from public.players pl where pl.id = r.target_id)
      when 'post'    then (select left(fp.title, 200) from public.feed_posts fp where fp.id = r.target_id)
    end
  from public.reports r
  left join public.players rp on rp.id = r.reporter_id
  where p_status = 'all' or r.status = p_status
  order by r.created_at desc
  limit 200;
end;
$$;

revoke all on function public.admin_list_reports(text) from public, anon;
grant execute on function public.admin_list_reports(text) to authenticated;

create or replace function public.admin_action_report(p_report_id bigint, p_action text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_report public.reports%rowtype;
  v_me text := public.current_player_id();
begin
  if not public.is_admin() then
    raise exception 'Admins only.';
  end if;
  select * into v_report from public.reports where id = p_report_id for update;
  if not found then
    raise exception 'Report not found.';
  end if;
  if v_report.status <> 'open' then
    raise exception 'This report was already handled.';
  end if;

  if p_action = 'dismiss' then
    update public.reports set status = 'dismissed', resolved_by = v_me, resolved_at = now() where id = p_report_id;
    return 'dismissed';
  elsif p_action = 'remove_content' then
    if v_report.target_type = 'message' then
      update public.messages set deleted_at = coalesce(deleted_at, now()), body = '' where id::text = v_report.target_id;
      delete from public.message_reactions where message_id::text = v_report.target_id;
    elsif v_report.target_type = 'post' then
      delete from public.feed_posts where id = v_report.target_id;
    else
      raise exception 'Only messages and posts can be removed.';
    end if;
  elsif p_action = 'cancel_meet' then
    if v_report.target_type <> 'meet' then
      raise exception 'Only meets can be cancelled.';
    end if;
    update public.meets set status = 'cancelled' where id = v_report.target_id;
  else
    raise exception 'Unknown action.';
  end if;

  update public.reports set status = 'actioned', resolved_by = v_me, resolved_at = now() where id = p_report_id;
  return 'actioned';
end;
$$;

revoke all on function public.admin_action_report(bigint, text) from public, anon;
grant execute on function public.admin_action_report(bigint, text) to authenticated;
