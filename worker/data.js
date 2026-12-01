/** Reads species from D1 (the authority) and serves the cached catalogue. */
import { getItem } from '../src/game/data/items.js';
import { REGIONS } from '../src/game/data/regions.js';
import { QUESTS, ACHIEVEMENTS } from '../src/game/data/quests.js';

export { getItem, REGIONS, QUESTS, ACHIEVEMENTS };

export const SPECIES_CACHE_KEY = 'species:catalogue:v1';

/** D1 row -> the shape the pure game systems expect. */
export function rowToSpecies(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    types: JSON.parse(row.types),
    rarity: row.rarity,
    region: row.region,
    base: {
      hp: row.base_hp, atk: row.base_atk, def: row.base_def,
      spa: row.base_spa, spd: row.base_spd, spe: row.base_spe,
    },
    ability: row.ability,
    capture: row.capture_rate,
    evolve: row.evolves_into ? { level: row.evolves_at, into: row.evolves_into } : null,
    learn: JSON.parse(row.learn),
  };
}

export async function loadSpecies(env, id) {
  const row = await env.DB.prepare('select * from bitbeast_species where id = ?').bind(id).first();
  return rowToSpecies(row);
}

export function publicSpecies(species) {
  return {
    id: species.id,
    name: species.name,
    types: species.types,
    rarity: species.rarity,
    region: species.region,
    base: species.base,
    ability: species.ability,
    capture: species.capture,
    evolve: species.evolve,
    learn: species.learn,
  };
}

/** Catalogue read, cached in KV. Falls back to D1 when KV is absent. */
export async function loadCatalogue(env) {
  if (env.SPECIES_CACHE) {
    try {
      const cached = await env.SPECIES_CACHE.get(SPECIES_CACHE_KEY, 'json');
      if (cached?.species?.length) return cached;
    } catch {
      /* KV outages must not take the API down */
    }
  }
  const rows = await env.DB.prepare('select * from bitbeast_species order by dex_number asc').all();
  const species = (rows.results || []).map(rowToSpecies).map(publicSpecies);
  const payload = { count: species.length, species, cachedAt: new Date().toISOString() };
  if (env.SPECIES_CACHE) {
    try {
      await env.SPECIES_CACHE.put(SPECIES_CACHE_KEY, JSON.stringify(payload), { expirationTtl: 3600 });
    } catch {
      /* ignore cache write failures */
    }
  }
  return payload;
}

export async function readInventory(env, playerId) {
  const rows = await env.DB.prepare('select item_id, qty from inventory where player_id = ?')
    .bind(playerId).all();
  return Object.fromEntries((rows.results || []).map((r) => [r.item_id, r.qty]));
}

export async function inventoryMap(env, playerId) {
  return readInventory(env, playerId);
}
