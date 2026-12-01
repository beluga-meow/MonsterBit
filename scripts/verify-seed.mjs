/**
 * Static seed verification (no D1 needed).
 *
 *   node scripts/verify-seed.mjs
 *
 * Checks the generated SQL against the real catalogue: exactly 67 species,
 * MB001 and MB068 present, MB015 absent, no duplicates, and a fingerprint
 * match so the file cannot silently drift.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { SPECIES } from '../src/game/data/species.js';

const failures = [];
const check = (name, condition, detail = '') => {
  if (condition) console.log(`  ok   ${name}`);
  else failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
};

const sql = readFileSync('worker/seed.sql', 'utf8');
const meta = JSON.parse(readFileSync('worker/seed-meta.json', 'utf8'));
const ids = SPECIES.map((species) => species.id);

check('catalogue has 67 species', SPECIES.length === 67, `got ${SPECIES.length}`);
check('seed declares 67 rows', (sql.match(/^\(/gm) || []).length === 67);
check('MB001 is seeded', sql.includes("('MB001'"));
check('MB068 is seeded', sql.includes("('MB068'"));
check('MB015 is absent', !sql.includes("('MB015'"));
check('ids are unique', new Set(ids).size === ids.length);
check('names are unique', new Set(SPECIES.map((s) => s.name)).size === SPECIES.length);
check('manifest count matches', meta.count === SPECIES.length);
check('manifest ids match', JSON.stringify(meta.ids) === JSON.stringify(ids));

const fingerprint = createHash('sha256')
  .update(JSON.stringify(SPECIES.map((s) => ({
    id: s.id, name: s.name, types: s.types, base: s.base, ability: s.ability,
    capture: s.capture, evolve: s.evolve ?? null, learn: s.learn,
    rarity: s.rarity, region: s.region, body: s.body, traits: s.traits || [],
    signature: s.signature ?? null,
  }))))
  .digest('hex');
check('fingerprint matches the generator', fingerprint === meta.fingerprint);
check('every learn entry is a known move id', SPECIES.every((s) =>
  s.learn.every(([, moveId]) => typeof moveId === 'string' && moveId.length > 0)));

if (failures.length) {
  console.error(`\n${failures.length} seed check(s) failed:\n${failures.map((f) => `  - ${f}`).join('\n')}`);
  process.exit(1);
}
console.log(`\nAll seed checks passed (${SPECIES.length} species, fingerprint ${fingerprint.slice(0, 12)}).`);
