-- Voxemere database setup.
-- Run this once in your Supabase project's SQL Editor.
--
-- Accounts themselves (email + password) live in Supabase Auth.
-- This table only stores each player's public profile: username + avatar.
-- Passwords are never stored here or anywhere in Voxemere's code.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (char_length(username) between 3 and 20),
  avatar jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Usernames are unique, ignoring capitalisation.
create unique index if not exists profiles_username_unique
  on public.profiles (lower(username));

alter table public.profiles enable row level security;

-- Anyone can view profiles (usernames/avatars are shown in-game anyway).
drop policy if exists "Profiles are viewable by everyone" on public.profiles;
create policy "Profiles are viewable by everyone"
  on public.profiles for select
  using (true);

-- Logged-in players can create only their own profile.
drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

-- Logged-in players can update only their own profile.
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Logged-in players can delete only their own profile.
drop policy if exists "Users can delete their own profile" on public.profiles;
create policy "Users can delete their own profile"
  on public.profiles for delete
  to authenticated
  using (auth.uid() = id);


-- World block edits: one row per block that differs from generated terrain.
-- b is the contract block ID (0 air, 1 grass, 2 dirt, 3 stone, 4 log,
-- 5 planks, 6 leaves, 7 sand, 8 glass, 9 brick, 10 cobblestone, 11 bedrock,
-- 12 glow block, 13 snow, 14 gravel, 15 crafting table).
-- Breaking any block upserts b = 0 (air tombstone) so broken generated
-- blocks do not regenerate on reload; rows are not deleted.
-- The client loads all rows on join and uses Realtime broadcast for live sync.
create table if not exists public.world_blocks (
  x integer not null,
  y integer not null,
  z integer not null,
  -- Legacy column, unused by the current client (block_type below is
  -- the contract). Nullable with no range check: the old
  -- "not null check (b between 0 and 15)" rejected every modern edit
  -- insert on a fresh setup (0.0.0.110 audit).
  b integer,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (x, y, z)
);

alter table public.world_blocks enable row level security;

drop policy if exists "World blocks are viewable by everyone" on public.world_blocks;
create policy "World blocks are viewable by everyone"
  on public.world_blocks for select
  using (true);

drop policy if exists "Logged-in players can place blocks" on public.world_blocks;
create policy "Logged-in players can place blocks"
  on public.world_blocks for insert
  to authenticated
  with check (true);

drop policy if exists "Logged-in players can change blocks" on public.world_blocks;
create policy "Logged-in players can change blocks"
  on public.world_blocks for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Logged-in players can remove blocks" on public.world_blocks;
create policy "Logged-in players can remove blocks"
  on public.world_blocks for delete
  to authenticated
  using (true);

-- 0.0.0.655 (Azure correction): guests can change the shared world
-- too. Guest block edits persist via anon insert/update (the client
-- sends updated_by null); only guest player data (location,
-- inventory, etc.) is not saved to an account/Supabase. No anon
-- delete: breaking a block upserts an air tombstone, and pre-reset
-- row cleanup stays authenticated-only.
drop policy if exists "Guests can place blocks" on public.world_blocks;
create policy "Guests can place blocks"
  on public.world_blocks for insert
  to anon
  with check (updated_by is null);

drop policy if exists "Guests can change blocks" on public.world_blocks;
create policy "Guests can change blocks"
  on public.world_blocks for update
  to anon
  using (true)
  with check (updated_by is null);

-- 0.0.0.42: live client stores block_type text (numeric block id as
-- text, e.g. '1'; air tombstone '0'), not legacy b. Migrate existing
-- installs:
alter table public.world_blocks add column if not exists block_type text;
alter table public.world_blocks alter column b drop not null;
do $$
declare c record;
begin
  for c in select conname from pg_constraint
    where conrelid = 'public.world_blocks'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%b between%'
  loop
    execute format('alter table public.world_blocks drop constraint %I', c.conname);
  end loop;
end $$;
update public.world_blocks set block_type = b::text where block_type is null and b is not null;
-- player_state (own-row). 0.0.0.146: the live table's position
-- column is `pos` jsonb; this file used to say `position`, and the
-- client upserted `position`, so every signed-in save failed with
-- 42703 (column does not exist) against the live table. The client
-- now sends `pos` and backs it up inside inventory jsonb.
create table if not exists public.player_state (
  id uuid primary key references auth.users (id) on delete cascade,
  pos jsonb, inventory jsonb, health integer, xp integer, spawn jsonb,
  updated_at timestamptz not null default now()
);
-- Migrate installs that created the old `position` column:
alter table public.player_state add column if not exists pos jsonb;
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'player_state'
               and column_name = 'position') then
    update public.player_state set pos = position where pos is null;
    alter table public.player_state drop column position;
  end if;
end $$;
alter table public.player_state enable row level security;
-- RLS policies do not grant table privileges; without these grants
-- authenticated requests fail with 42501 before RLS is consulted.
grant select, insert, update, delete on public.player_state to authenticated;
drop policy if exists "Own player state" on public.player_state;
drop policy if exists "Users can read their own player state" on public.player_state;
create policy "Users can read their own player state"
  on public.player_state for select to authenticated
  using (auth.uid() = id);
drop policy if exists "Users can insert their own player state" on public.player_state;
create policy "Users can insert their own player state"
  on public.player_state for insert to authenticated
  with check (auth.uid() = id);
drop policy if exists "Users can update their own player state" on public.player_state;
create policy "Users can update their own player state"
  on public.player_state for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);
drop policy if exists "Users can delete their own player state" on public.player_state;
create policy "Users can delete their own player state"
  on public.player_state for delete to authenticated
  using (auth.uid() = id);

-- Same grant gap on the other tables (fresh-setup safety):
grant select on public.profiles to anon, authenticated;
grant insert, update, delete on public.profiles to authenticated;
grant select on public.world_blocks to anon, authenticated;
grant insert, update on public.world_blocks to anon;
grant insert, update, delete on public.world_blocks to authenticated;
