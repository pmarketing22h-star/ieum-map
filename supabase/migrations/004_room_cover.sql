-- Optional room cover image URL (Supabase Storage public URL or same-origin path).
-- Phase-1 MVP: set on INSERT only (no UPDATE grant). Existing-room edit is later (O2).

alter table public.rooms
  add column if not exists cover_url text;

comment on column public.rooms.cover_url is
  'Public cover image URL (Supabase Storage room-covers or /covers/* demo). Nullable.';

-- ---------------------------------------------------------------------------
-- Storage bucket + policies (run in Supabase SQL editor or Dashboard).
-- Not applied automatically by all hosts — document + apply manually.
-- ---------------------------------------------------------------------------
--
-- 1) Create public bucket `room-covers` (Dashboard → Storage), OR:
--
-- insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
-- values (
--   'room-covers',
--   'room-covers',
--   true,
--   524288, -- 512 KB post-compress app limit (bucket can be slightly higher)
--   array['image/jpeg', 'image/png', 'image/webp']
-- )
-- on conflict (id) do update set
--   public = excluded.public,
--   file_size_limit = excluded.file_size_limit,
--   allowed_mime_types = excluded.allowed_mime_types;
--
-- 2) Policies (anon upload for draft covers; public read via bucket.public):
--
-- drop policy if exists "room covers public read" on storage.objects;
-- create policy "room covers public read"
--   on storage.objects for select
--   to anon, authenticated
--   using (bucket_id = 'room-covers');
--
-- drop policy if exists "room covers anon insert draft" on storage.objects;
-- create policy "room covers anon insert draft"
--   on storage.objects for insert
--   to anon, authenticated
--   with check (
--     bucket_id = 'room-covers'
--     and (storage.foldername(name))[1] = 'draft'
--   );
--
-- Optional later (O2 overwrite):
-- drop policy if exists "room covers anon update draft" on storage.objects;
-- create policy "room covers anon update draft"
--   on storage.objects for update
--   to anon, authenticated
--   using (bucket_id = 'room-covers' and (storage.foldername(name))[1] = 'draft')
--   with check (bucket_id = 'room-covers' and (storage.foldername(name))[1] = 'draft');
