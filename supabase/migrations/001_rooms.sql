-- IEUM MAP rooms (permanent pins on Seoul map)

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  topic text not null,
  category text not null,
  intro text not null,
  lat double precision not null,
  lng double precision not null,
  created_at timestamptz not null default now(),
  created_by_nickname text not null default '게스트',
  occupant_count integer not null default 1
);

-- Helpful bounds for Seoul-ish pins (soft check; app also validates)
-- No hard CHECK so migrations stay flexible across seeds.

create index if not exists rooms_created_idx on public.rooms (created_at asc);

alter table public.rooms enable row level security;

drop policy if exists "rooms are readable by anon" on public.rooms;
create policy "rooms are readable by anon"
  on public.rooms for select
  to anon, authenticated
  using (true);

drop policy if exists "rooms are insertable by anon" on public.rooms;
create policy "rooms are insertable by anon"
  on public.rooms for insert
  to anon, authenticated
  with check (true);

-- Optional Realtime for live map pin updates (Dashboard Replication also OK)
-- alter publication supabase_realtime add table public.rooms;
