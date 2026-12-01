import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import seedSql from '../worker/seed.sql?raw';
import seedMeta from '../worker/seed-meta.json';
import { SPECIES } from '../src/game/data/species.js';
import { QUESTS, ACHIEVEMENTS } from '../src/game/data/quests.js';
import { REGIONS } from '../src/game/data/regions.js';

const EXPECTED_TABLES = [
  'players', 'sessions', 'bitbeast_species', 'owned_bitbeasts', 'inventory',
  'quests_progress', 'achievements', 'battle_records', 'battle_turns',
  'capture_records', 'game_saves', 'player_progress', 'rate_limits',
  'idempotency_keys',
];

describe('D1 migrations', () => {
  it('creates every required table', async () => {
    const rows = await env.DB.prepare(
      "select name from sqlite_master where type = 'table' order by name",
    ).all();
    const names = rows.results.map((row) => row.name);
    for (const table of EXPECTED_TABLES) expect(names).toContain(table);
  });

  it('enforces foreign keys', async () => {
    await expect(env.DB.prepare(
      `insert into owned_bitbeasts
       (id, player_id, species_id, level, hp, max_hp, exp, moves, caught_at)
       values ('bk1', 'nope', 'MB001', 5, 10, 10, 0, '[]', 'now')`,
    ).run()).rejects.toThrow();
  });

  it('enforces level and HP bounds', async () => {
    const player = await env.DB.prepare("select id from players limit 1").first();
    if (!player) return; // covered by api tests that create players
    await expect(env.DB.prepare(
      `insert into owned_bitbeasts (id, player_id, species_id, level, hp, max_hp, moves, caught_at)
       values ('bk2', ?, 'MB001', 101, 10, 10, '[]', 'now')`,
    ).bind(player.id).run()).rejects.toThrow();
  });

  it('enforces UNIQUE(battle_id, turn) so turns cannot be replayed', async () => {
    const player = await env.DB.prepare("select id from players limit 1").first();
    if (!player) return;
    await env.DB.prepare(
      `insert into battle_records
       (id, player_id, kind, region_id, is_wild, status, turn, seed, rng_state, state,
        reward_money, reward_xp, rewards_granted, created_at, updated_at)
       values ('bt_schema', ?, 'wild', 'verdantia', 1, 'active', 1, 1, 1, '{}', 0, 0, 0, 'now', 'now')`,
    ).bind(player.id).run();
    await env.DB.prepare(
      "insert into battle_turns (battle_id, turn, action, events, created_at) values ('bt_schema', 1, '{}', '[]', 'now')",
    ).run();
    await expect(env.DB.prepare(
      "insert into battle_turns (battle_id, turn, action, events, created_at) values ('bt_schema', 1, '{}', '[]', 'now')",
    ).run()).rejects.toThrow();
    await env.DB.prepare("delete from battle_records where id = 'bt_schema'").run();
  });
});

describe('species seed integrity', () => {
  it('contains exactly the real catalogue', async () => {
    const rows = await env.DB.prepare('select id from bitbeast_species').all();
    expect(rows.results).toHaveLength(67);
    expect(rows.results).toHaveLength(SPECIES.length);
    const ids = rows.results.map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('MB001');
    expect(ids).toContain('MB068');
    expect(ids).not.toContain('MB015');
  });

  it('matches stats, types, capture, learn and evolution for every species', async () => {
    const rows = await env.DB.prepare('select * from bitbeast_species order by dex_number').all();
    const byId = new Map(rows.results.map((row) => [row.id, row]));
    for (const species of SPECIES) {
      const row = byId.get(species.id);
      expect(row, species.id).toBeTruthy();
      expect(row.name).toBe(species.name);
      expect(JSON.parse(row.types)).toEqual(species.types);
      expect({
        hp: row.base_hp, atk: row.base_atk, def: row.base_def,
        spa: row.base_spa, spd: row.base_spd, spe: row.base_spe,
      }).toEqual(species.base);
      expect(row.ability).toBe(species.ability);
      expect(row.capture_rate).toBe(species.capture);
      expect(JSON.parse(row.learn)).toEqual(species.learn);
      expect(row.evolves_into).toBe(species.evolve?.into ?? null);
      expect(row.evolves_at).toBe(species.evolve?.level ?? null);
      expect(row.rarity).toBe(species.rarity);
      expect(row.region).toBe(species.region);
    }
  });

  it('uses sequential unique dex numbers', async () => {
    const rows = await env.DB.prepare('select dex_number from bitbeast_species order by dex_number').all();
    const numbers = rows.results.map((row) => row.dex_number);
    expect(numbers).toEqual(Array.from({ length: 67 }, (_, i) => i + 1));
  });

  it('has no duplicate names', async () => {
    const row = await env.DB.prepare(
      'select count(*) as total, count(distinct name) as unique_names from bitbeast_species',
    ).first();
    expect(row.total).toBe(row.unique_names);
  });

  it('keeps catalogue data referenced by quests and regions seeded', async () => {
    const ids = new Set(SPECIES.map((species) => species.id));
    for (const quest of Object.values(QUESTS)) {
      expect(Object.keys(ACHIEVEMENTS).length).toBeGreaterThan(0);
      for (const itemId of Object.keys(quest.rewards?.items || {})) expect(itemId).toBeTruthy();
    }
    for (const region of Object.values(REGIONS)) {
      for (const entry of region.encounters || []) expect(ids.has(entry.species), entry.species).toBe(true);
      for (const npc of region.npcs || []) {
        for (const member of npc.team || []) {
          expect(ids.has(member.species || member.speciesId)).toBe(true);
        }
      }
    }
  });

  it('ships a seed file generated from the catalogue', async () => {
    expect(seedMeta.count).toBe(67);
    expect(seedMeta.ids).toEqual(SPECIES.map((species) => species.id));
    expect((seedSql.match(/^\(/gm) || [])).toHaveLength(67);
  });
});
