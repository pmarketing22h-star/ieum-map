-- Host token hash for guest room-delete authorization (MVP, no Auth).
-- Plaintext host tokens are NEVER stored. Existing rows stay NULL → not deletable
-- via the host-token path (no nickname fallback).
--
-- Do NOT grant DELETE on rooms/messages to anon/authenticated.
-- Deletes go through Next.js DELETE /api/rooms/[id] + server service_role only.

alter table public.rooms
  add column if not exists host_token_hash text;

comment on column public.rooms.host_token_hash is
  'SHA-256 hex of host token issued once at create. NULL = legacy / not deletable via host token.';

-- Explicit: keep anon DELETE closed (003_grants.sql is select, insert only).
-- No new RLS DELETE policies. No GRANT DELETE.
