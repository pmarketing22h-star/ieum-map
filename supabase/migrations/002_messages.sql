-- Chat messages (durable). Enable Realtime on this table in Dashboard
-- Database → Replication → supabase_realtime → messages

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  room_id text not null,
  session_id text not null,
  nickname text not null,
  body text not null check (char_length(body) > 0 and char_length(body) <= 160),
  created_at timestamptz not null default now()
);

create index if not exists messages_room_created_idx
  on public.messages (room_id, created_at desc);

alter table public.messages enable row level security;

create policy "messages are readable by anon"
  on public.messages for select
  to anon, authenticated
  using (true);

create policy "messages are insertable by anon"
  on public.messages for insert
  to anon, authenticated
  with check (
    char_length(trim(body)) > 0
    and char_length(body) <= 160
  );

-- Optional: if using supabase_realtime publication (SQL editor may need superuser)
-- alter publication supabase_realtime add table public.messages;
