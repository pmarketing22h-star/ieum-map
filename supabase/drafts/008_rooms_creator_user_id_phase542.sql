-- =============================================================================
-- IEUM MAP — Phase 5.4.2 rooms.created_by_user_id (DRAFT)
-- =============================================================================
-- DO NOT AUTO-RUN. Preview only after explicit user approval. Never Production. $0.
--
-- Why: Creator display must refresh from profiles_public after MY ROOM nick edits.
--      Frozen created_by_nickname alone cannot track Auth UUID → latest nick.
-- Impact: nullable column; existing rows stay null (keep nickname fallback).
--         App already degrades if column missing. No DELETE of rooms/messages.
--         No RLS weaken. Ownership remains host_token_hash (not nick-string).
-- =============================================================================

begin;

alter table public.rooms
  add column if not exists created_by_user_id uuid
    references auth.users (id) on delete set null;

create index if not exists rooms_created_by_user_id_idx
  on public.rooms (created_by_user_id);

comment on column public.rooms.created_by_user_id is
  'Phase 5.4.2: Auth UUID of creator when known. Display via profiles_public; created_by_nickname is stamp/fallback. Never trust client UUID without JWT verify.';

-- Optional (display-only join helper; not required for app):
-- messages.user_id left out of this draft — chat history nicknames stay stamped;
-- new messages use current member nick from client identity. Add later if needed.

commit;

-- =============================================================================
-- ROLLBACK A — drop column only (keeps rooms/messages rows)
-- =============================================================================
-- begin;
-- drop index if exists public.rooms_created_by_user_id_idx;
-- alter table public.rooms drop column if exists created_by_user_id;
-- commit;
