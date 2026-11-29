-- MonsterBit gameplay schema (phase 2).
--
-- Run after 001_initial_schema.sql.
--
-- IMPORTANT: the client never writes to these tables. Ownership, experience,
-- currency, captures and battle outcomes must be written by a trusted server
-- (Cloudflare Worker using the service-role key, or a SECURITY DEFINER RPC that
-- re-validates every value). The policies below only allow a player to READ
-- their own rows; insert/update/delete are intentionally absent.

create extension if not exists pgcrypto;

-- Trainer progression -------------------------------------------------------
alter table public.profiles
  add column if not exists trainer_xp integer not null default 0 check (trainer_xp >= 0),
  add column if not exists title text not null default 'Rookie Trainer',
  add column if not exists money integer not null default 800 check (money >= 0),
  add column if not exists region text not null default 'verdantia',
  add column if not exists position_x numeric not null default 4,
  add column if not exists position_y numeric not null default 11;

-- Bitbeast species catalogue (mirror of src/game/data/species.js) -----------
create table if not exists public.bitbeast_species (
  id text primary key,
  dex_number integer not null unique,
  name text not null unique,
  types text[] not null check (cardinality(types) between 1 and 2),
  rarity text not null check (rarity in ('common','uncommon','rare','epic','legendary','mythic','divine','ultimate')),
  region text not null,
  base_hp integer not null check (base_hp > 0),
  base_atk integer not null check (base_atk > 0),
  base_def integer not null check (base_def > 0),
  base_spa integer not null check (base_spa > 0),
  base_spd integer not null check (base_spd > 0),
  base_spe integer not null check (base_spe > 0),
  ability text not null,
  capture_rate integer not null check (capture_rate between 1 and 255),
  evolves_into text references public.bitbeast_species(id),
  evolves_at integer check (evolves_at between 2 and 100),
  learnset jsonb not null default '[]'::jsonb,
  habitat text not null default '',
  dex_entry text not null default '',
  backstory text not null default '',
  updated_at timestamptz not null default now()
);

-- Player-owned Bitbeasts ----------------------------------------------------
create table if not exists public.owned_bitbeasts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  species_id text not null references public.bitbeast_species(id),
  nickname text check (char_length(nickname) <= 20),
  level integer not null default 1 check (level between 1 and 100),
  experience bigint not null default 0 check (experience >= 0),
  hp integer not null default 1 check (hp >= 0),
  status text check (status in ('burn','poison','paralyze','freeze','sleep')),
  moves jsonb not null default '[]'::jsonb,
  friendship integer not null default 50 check (friendship between 0 and 100),
  party_slot integer check (party_slot between 0 and 5),
  caught_at timestamptz not null default now(),
  unique (owner_id, party_slot)
);

create index if not exists owned_bitbeasts_owner_idx on public.owned_bitbeasts (owner_id);

-- Battle history / audit log ------------------------------------------------
create table if not exists public.battle_records (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  region text not null,
  opponent text not null,
  is_wild boolean not null default true,
  result text not null check (result in ('victory','defeat','escaped','caught')),
  turns integer not null default 0 check (turns >= 0),
  reward_money integer not null default 0 check (reward_money >= 0),
  reward_xp integer not null default 0 check (reward_xp >= 0),
  created_at timestamptz not null default now()
);

create index if not exists battle_records_owner_idx on public.battle_records (owner_id, created_at desc);

-- Achievements --------------------------------------------------------------
create table if not exists public.achievement_catalog (
  id text primary key,
  name text not null,
  description text not null default ''
);

create table if not exists public.player_achievements (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  achievement_id text not null references public.achievement_catalog(id),
  unlocked_at timestamptz not null default now(),
  primary key (owner_id, achievement_id)
);

-- Full save payload (reserved for cloud saves; not used by the client today) -
create table if not exists public.game_saves (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  save_version integer not null default 3,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

-- Row level security --------------------------------------------------------
alter table public.bitbeast_species enable row level security;
alter table public.owned_bitbeasts enable row level security;
alter table public.battle_records enable row level security;
alter table public.achievement_catalog enable row level security;
alter table public.player_achievements enable row level security;
alter table public.game_saves enable row level security;

drop policy if exists "Species catalogue is readable" on public.bitbeast_species;
create policy "Species catalogue is readable"
  on public.bitbeast_species for select to authenticated using (true);

drop policy if exists "Players read their own Bitbeasts" on public.owned_bitbeasts;
create policy "Players read their own Bitbeasts"
  on public.owned_bitbeasts for select to authenticated using (auth.uid() = owner_id);

drop policy if exists "Players read their own battle history" on public.battle_records;
create policy "Players read their own battle history"
  on public.battle_records for select to authenticated using (auth.uid() = owner_id);

drop policy if exists "Achievement catalogue is readable" on public.achievement_catalog;
create policy "Achievement catalogue is readable"
  on public.achievement_catalog for select to authenticated using (true);

drop policy if exists "Players read their own achievements" on public.player_achievements;
create policy "Players read their own achievements"
  on public.player_achievements for select to authenticated using (auth.uid() = owner_id);

drop policy if exists "Players read their own cloud save" on public.game_saves;
create policy "Players read their own cloud save"
  on public.game_saves for select to authenticated using (auth.uid() = owner_id);

-- Notes for the next phase
-- ------------------------
-- 1. Add SECURITY DEFINER functions such as claim_capture(ball, target) that
--    recompute capture odds, decrement the inventory row and insert the owned
--    Bitbeast inside one transaction.
-- 2. Add resolve_battle(payload) that replays the turn log through the shared
--    damage/type rules and writes battle_records + rewards atomically.
-- 3. Rate-limit those RPCs with pg_cron counters or a Worker Durable Object.
-- 4. Never enable direct client insert/update policies on owned_bitbeasts,
--    game_saves or battle_records.
