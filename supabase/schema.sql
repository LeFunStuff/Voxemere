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
  b integer not null check (b between 0 and 15),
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
