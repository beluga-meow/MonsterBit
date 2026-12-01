-- MonsterBit authoritative schema (D1).
--
-- Only the API Worker writes these tables. Every value is validated first, and
-- the API never trusts client-supplied rewards, damage, capture outcomes,
-- currency, inventory or quest completion.

create table if not exists bitbeast_species (
  id text primary key,
  dex_number integer not null unique,
  name text not null unique,
  types text not null,               -- JSON array of element names
  rarity text not null,
  region text not null,
  base_hp integer not null check (base_hp between 1 and 255),
  base_atk integer not null check (base_atk between 1 and 255),
  base_def integer not null check (base_def between 1 and 255),
  base_spa integer not null check (base_spa between 1 and 255),
  base_spd integer not null check (base_spd between 1 and 255),
  base_spe integer not null check (base_spe between 1 and 255),
  ability text not null,
  capture_rate integer not null check (capture_rate between 1 and 255),
  evolves_into text references bitbeast_species(id),
  evolves_at integer check (evolves_at between 1 and 100),
  learn text not null,               -- JSON array of [level, moveId]
  body text not null,
  traits text not null,              -- JSON array
  signature text,
  check (
    (evolves_into is null and evolves_at is null)
    or (evolves_into is not null and evolves_at is not null)
  )
);

create table if not exists players (
  id text primary key,
  name text not null default 'Trainer',
  device_hash text not null unique,
  starter_id text not null references bitbeast_species(id),
  region text not null default 'verdantia',
  x integer not null default 4,
  y integer not null default 11,
  money integer not null default 800 check (money >= 0),
  trainer_xp integer not null default 0 check (trainer_xp >= 0),
  captures integer not null default 0 check (captures >= 0),
  created_at text not null,
  updated_at text not null
);

create table if not exists sessions (
  id text primary key,
  player_id text not null references players(id) on delete cascade,
  token_hash text not null unique,
  device_hash text not null,
  created_at integer not null,
  expires_at integer not null,
  revoked_at integer,
  last_seen_at integer
);

create index if not exists sessions_player on sessions (player_id, expires_at desc);

create table if not exists owned_bitbeasts (
  id text primary key,
  player_id text not null references players(id) on delete cascade,
  species_id text not null references bitbeast_species(id),
  nickname text check (nickname is null or length(nickname) <= 20),
  level integer not null check (level between 1 and 100),
  hp integer not null check (hp >= 0),
  max_hp integer not null check (max_hp > 0),
  exp integer not null default 0 check (exp >= 0),
  status text check (status is null or status in ('burn','poison','paralyze','freeze','sleep')),
  party_slot integer check (party_slot between 0 and 5),
  moves text not null default '[]',  -- JSON array of {id, pp, maxPp}
  caught_at text not null,
  check (hp <= max_hp)
);

create index if not exists owned_bitbeasts_player on owned_bitbeasts (player_id, party_slot);
create unique index if not exists owned_bitbeasts_slot on owned_bitbeasts (player_id, party_slot)
  where party_slot is not null;

create table if not exists inventory (
  player_id text not null references players(id) on delete cascade,
  item_id text not null,
  qty integer not null check (qty between 0 and 9999),
  primary key (player_id, item_id)
);

create table if not exists quests_progress (
  player_id text not null references players(id) on delete cascade,
  quest_id text not null,
  progress text not null default '[]', -- JSON array of step counters
  completed integer not null default 0 check (completed in (0, 1)),
  claimed_at integer,
  updated_at integer not null,
  primary key (player_id, quest_id)
);

create table if not exists achievements (
  player_id text not null references players(id) on delete cascade,
  achievement_id text not null,
  unlocked_at integer not null,
  primary key (player_id, achievement_id)
);

create table if not exists battle_records (
  id text primary key,
  player_id text not null references players(id) on delete cascade,
  kind text not null check (kind in ('wild', 'trainer')),
  region_id text not null,
  trainer_id text,
  is_wild integer not null check (is_wild in (0, 1)),
  status text not null check (status in ('active', 'won', 'lost', 'caught', 'escaped')),
  turn integer not null default 1 check (turn >= 1),
  seed integer not null,
  rng_state integer not null,
  state text not null,               -- serialized battle snapshot
  foe_species text,
  reward_money integer not null default 0 check (reward_money >= 0),
  reward_xp integer not null default 0 check (reward_xp >= 0),
  rewards_granted integer not null default 0 check (rewards_granted in (0, 1)),
  created_at text not null,
  updated_at text not null,
  finished_at text
);

create index if not exists battle_records_player on battle_records (player_id, created_at desc);
create unique index if not exists battle_records_one_active
  on battle_records (player_id) where status = 'active';

create table if not exists battle_turns (
  battle_id text not null references battle_records(id) on delete cascade,
  turn integer not null check (turn >= 1),
  action text not null,
  events text not null,
  created_at text not null,
  primary key (battle_id, turn)
);

create table if not exists capture_records (
  id text primary key,
  battle_id text references battle_records(id) on delete set null,
  player_id text not null references players(id) on delete cascade,
  species_id text not null references bitbeast_species(id),
  ball_id text not null,
  level integer not null check (level between 1 and 100),
  hp integer not null check (hp >= 0),
  max_hp integer not null check (max_hp > 0),
  status text,
  turn integer not null check (turn >= 1),
  chance real not null check (chance between 0 and 1),
  caught integer not null check (caught in (0, 1)),
  shakes integer not null check (shakes between 0 and 4),
  created_at text not null
);

create index if not exists capture_records_player on capture_records (player_id, created_at desc);
create index if not exists capture_records_species on capture_records (player_id, species_id, caught);

create table if not exists game_saves (
  player_id text primary key references players(id) on delete cascade,
  version integer not null,
  payload text not null,
  bytes integer not null check (bytes > 0),
  save_hash text not null,
  updated_at text not null
);

create table if not exists player_progress (
  player_id text primary key references players(id) on delete cascade,
  xp integer not null default 0 check (xp >= 0),
  level integer not null default 1 check (level between 1 and 100),
  wins integer not null default 0 check (wins >= 0),
  losses integer not null default 0 check (losses >= 0),
  captures integer not null default 0 check (captures >= 0),
  species_caught integer not null default 0 check (species_caught >= 0),
  money_earned integer not null default 0 check (money_earned >= 0),
  updated_at text not null
);

create index if not exists player_progress_rank on player_progress (xp desc, captures desc, wins desc);

create table if not exists rate_limits (
  key text primary key,
  window_start integer not null,
  count integer not null check (count >= 0),
  updated_at integer not null
);

create table if not exists idempotency_keys (
  player_id text not null references players(id) on delete cascade,
  key text not null,
  scope text not null,
  created_at integer not null,
  primary key (player_id, key)
);
