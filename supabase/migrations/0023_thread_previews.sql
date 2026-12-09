-- 0023_thread_previews.sql
-- Faster chat list: one row per chat (its latest message) instead of
-- downloading every message of every chat. Safe to re-run. Run after 0022.
-- The app still works without it (it falls back to a limited query).

create or replace function public.thread_last_messages(p_thread_ids text[])
returns setof public.messages
language sql
stable
security invoker
set search_path = public
as $$
  select distinct on (m.thread_id) m.*
  from public.messages m
  where m.thread_id = any (p_thread_ids)
  order by m.thread_id, m.created_at desc, m.id desc;
$$;

grant execute on function public.thread_last_messages(text[]) to authenticated;
