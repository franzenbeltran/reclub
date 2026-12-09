-- smoke-test.sql
-- Read-only check that migrations 0019-0027 are installed in this database.
-- Paste into the Supabase SQL Editor and run. It changes nothing.
-- Every line of the result says PASS or FAIL; fix FAIL rows by running the named migration.

with checks(migration, what, ok) as (
  values
  ('0019', 'function end_meet', exists (select 1 from pg_proc where proname = 'end_meet')),
  ('0020', 'table message_reactions', to_regclass('public.message_reactions') is not null),
  ('0020', 'table message_hidden', to_regclass('public.message_hidden') is not null),
  ('0020', 'messages.deleted_at', exists (select 1 from information_schema.columns where table_schema='public' and table_name='messages' and column_name='deleted_at')),
  ('0020', 'thread_members.archived', exists (select 1 from information_schema.columns where table_schema='public' and table_name='thread_members' and column_name='archived')),
  ('0020', 'function create_club', exists (select 1 from pg_proc where proname = 'create_club')),
  ('0020', 'function delete_message_for_everyone', exists (select 1 from pg_proc where proname = 'delete_message_for_everyone')),
  ('0021', 'kudos unique index per giver', exists (select 1 from pg_indexes where schemaname='public' and tablename='kudos' and indexdef ilike '%given_by%' and indexdef ilike '%unique%')),
  ('0023', 'function thread_last_messages', exists (select 1 from pg_proc where proname = 'thread_last_messages')),
  ('0024', 'function send_meet_reminders', exists (select 1 from pg_proc where proname = 'send_meet_reminders')),
  ('0025', 'meets.join_mode', exists (select 1 from information_schema.columns where table_schema='public' and table_name='meets' and column_name='join_mode')),
  ('0025', 'table meet_join_requests', to_regclass('public.meet_join_requests') is not null),
  ('0025', 'function request_join_meet', exists (select 1 from pg_proc where proname = 'request_join_meet')),
  ('0025', 'function respond_join_request', exists (select 1 from pg_proc where proname = 'respond_join_request')),
  ('0025', 'function message_meet_participants', exists (select 1 from pg_proc where proname = 'message_meet_participants')),
  ('0026', 'players.is_admin', exists (select 1 from information_schema.columns where table_schema='public' and table_name='players' and column_name='is_admin')),
  ('0026', 'reports.status', exists (select 1 from information_schema.columns where table_schema='public' and table_name='reports' and column_name='status')),
  ('0026', 'function admin_action_report', exists (select 1 from pg_proc where proname = 'admin_action_report')),
  ('0026', 'function admin_list_reports', exists (select 1 from pg_proc where proname = 'admin_list_reports')),
  ('0027', 'messages.image_url', exists (select 1 from information_schema.columns where table_schema='public' and table_name='messages' and column_name='image_url')),
  ('0027', 'storage bucket chat-media', exists (select 1 from storage.buckets where id = 'chat-media')),
  ('0027', 'storage bucket avatars', exists (select 1 from storage.buckets where id = 'avatars')),
  ('0027', 'storage policy chat_media_insert_own', exists (select 1 from pg_policies where schemaname='storage' and policyname='chat_media_insert_own')),
  ('realtime', 'message_reactions published', exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='message_reactions')),
  ('safety', 'is_admin cannot be self-edited (trigger)', exists (select 1 from pg_trigger where tgname='protect_player_profile'))
)
select case when ok then 'PASS' else 'FAIL' end as result, migration, what
from checks
order by ok, migration, what;
