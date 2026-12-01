/**
 * Generates migrations/seed.sql and worker/seed-meta.json from the game's own
 * species catalogue, so D1 stats, typing, capture rates, evolution and learn
 * sets can never drift from src/game/data/species.js.
 *
 *   node scripts/export-seed.mjs
 */
import { createHash } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { SPECIES } from '../src/game/data/species.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const q = (value) => {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return String(value);
  return `'${String(value).replace(/'/g, "''")}'`;
};

const rows = SPECIES.map((species, index) => {
  const base = species.base;
  return `(${[
    q(species.id),
    q(index + 1),
    q(species.name),
    q(JSON.stringify(species.types)),
    q(species.rarity),
    q(species.region),
    q(base.hp), q(base.atk), q(base.def), q(base.spa), q(base.spd), q(base.spe),
    q(species.ability),
    q(species.capture),
    q(species.evolve?.into ?? null),
    q(species.evolve?.level ?? null),
    q(JSON.stringify(species.learn)),
    q(species.body),
    q(JSON.stringify(species.traits || [])),
    q(species.signature ?? null),
  ].join(', ')})`;
});

const sql = `insert into bitbeast_species
  (id, dex_number, name, types, rarity, region,
   base_hp, base_atk, base_def, base_spa, base_spd, base_spe,
   ability, capture_rate, evolves_into, evolves_at,
   learn, body, traits, signature)
values
${rows.join(',\n')}
on conflict(id) do update set
  dex_number = excluded.dex_number,
  name = excluded.name,
  types = excluded.types,
  rarity = excluded.rarity,
  region = excluded.region,
  base_hp = excluded.base_hp, base_atk = excluded.base_atk, base_def = excluded.base_def,
  base_spa = excluded.base_spa, base_spd = excluded.base_spd, base_spe = excluded.base_spe,
  ability = excluded.ability,
  capture_rate = excluded.capture_rate,
  evolves_into = excluded.evolves_into,
  evolves_at = excluded.evolves_at,
  learn = excluded.learn,
  body = excluded.body,
  traits = excluded.traits,
  signature = excluded.signature;
`;

mkdirSync(resolve(root, 'worker'), { recursive: true });
writeFileSync(resolve(root, 'worker/seed.sql'), sql);

const fingerprint = createHash('sha256')
  .update(JSON.stringify(SPECIES.map((s) => ({
    id: s.id, name: s.name, types: s.types, base: s.base, ability: s.ability,
    capture: s.capture, evolve: s.evolve ?? null, learn: s.learn,
    rarity: s.rarity, region: s.region, body: s.body, traits: s.traits || [],
    signature: s.signature ?? null,
  }))))
  .digest('hex');

writeFileSync(resolve(root, 'worker/seed-meta.json'), `${JSON.stringify({
  count: SPECIES.length,
  ids: SPECIES.map((s) => s.id),
  fingerprint,
}, null, 2)}\n`);

console.log(`worker/seed.sql written (${rows.length} species, fingerprint ${fingerprint.slice(0, 12)})`);
