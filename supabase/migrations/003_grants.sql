-- Required table privileges for the anon / authenticated roles.
-- RLS policies alone are not enough; without GRANT, selects return 42501.

grant usage on schema public to anon, authenticated;

grant select, insert on table public.rooms to anon, authenticated;
grant select, insert on table public.messages to anon, authenticated;
