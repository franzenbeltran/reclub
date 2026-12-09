-- 0027_media.sql
-- Photos in chat and profile photos (buckets chat-media and avatars). Safe to re-run. Run after 0026.
--
-- Photos are stored in the public storage bucket `chat-media` under a folder
-- named after the sender (<player id>/<random name>.jpg). File names are random,
-- so a photo can only be opened by someone who has its link (members of the chat).
-- Only the owner can write or delete inside their own folder.

alter table public.messages
  add column if not exists image_url text;

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('chat-media', 'chat-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update
      set file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;

    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update
      set file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;

    drop policy if exists avatars_insert_own on storage.objects;
    create policy avatars_insert_own on storage.objects
      for insert to authenticated
      with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = public.current_player_id());

    drop policy if exists avatars_delete_own on storage.objects;
    create policy avatars_delete_own on storage.objects
      for delete to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = public.current_player_id());

    drop policy if exists avatars_read on storage.objects;
    create policy avatars_read on storage.objects
      for select to authenticated, anon
      using (bucket_id = 'avatars');

    drop policy if exists chat_media_insert_own on storage.objects;
    create policy chat_media_insert_own on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'chat-media'
        and (storage.foldername(name))[1] = public.current_player_id()
      );

    drop policy if exists chat_media_delete_own on storage.objects;
    create policy chat_media_delete_own on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'chat-media'
        and (storage.foldername(name))[1] = public.current_player_id()
      );

    drop policy if exists chat_media_read on storage.objects;
    create policy chat_media_read on storage.objects
      for select to authenticated, anon
      using (bucket_id = 'chat-media');
  end if;
exception when others then
  raise notice 'storage setup skipped: %', sqlerrm;
end;
$$;
