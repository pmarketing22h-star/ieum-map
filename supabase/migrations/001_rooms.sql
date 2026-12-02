-- IEUM MAP rooms table (enable when Supabase keys are bound)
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

alter table public.rooms enable row level security;

create policy "rooms are readable by anon"
  on public.rooms for select
  to anon, authenticated
  using (true);

create policy "rooms are insertable by anon"
  on public.rooms for insert
  to anon, authenticated
  with check (true);
