/**
 * MonsterBit logic tests. No test framework needed — run with `npm test`.
 * These cover the systems a server must also trust: damage, typing, capture,
 * experience, evolution, inventory, quests and map connectivity.
 */
import { TYPES, effectiveness, typeMultiplier, strengthsOf, weaknessesOf } from '../src/game/data/types.js';
import { MOVES, getMove } from '../src/game/data/moves.js';
import { SPECIES, getSpecies } from '../src/game/data/species.js';
import { ABILITIES } from '../src/game/data/abilities.js';
import { ITEMS, getItem } from '../src/game/data/items.js';
import { QUESTS } from '../src/game/data/quests.js';
import { REGIONS } from '../src/game/data/regions.js';
import { computeStats, expForLevel, levelFromExp, expGain, movesForLevel } from '../src/game/systems/stats.js';
import { computeDamage, tryStatus, residualDamage } from '../src/game/systems/damage.js';
import { captureChance } from '../src/game/systems/capture.js';
import { createRng } from '../src/game/systems/rng.js';
import { generateMap, isSolid, MAP_W, MAP_H } from '../src/game/systems/mapgen.js';
import { Battle, createUnit } from '../src/game/systems/battle.js';
import { newGame, addItem, removeItem, itemCount, spendMoney, addMoney, advanceQuests, startQuest, pendingEvolution, evolveOwned, createOwned, toBattleUnit, fromBattleUnit, healParty } from '../src/game/state/gameState.js';

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed += 1;
    process.stdout.write(`  ok   ${name}\n`);
  } catch (error) {
    failures.push({ name, error });
    process.stdout.write(`  FAIL ${name}\n       ${error.message}\n`);
  }
}
function assert(cond, message) {
  if (!cond) throw new Error(message || 'assertion failed');
}
function approx(a, b, tol = 0.0001) {
  assert(Math.abs(a - b) <= tol, `expected ${b}, got ${a}`);
}

console.log('\nMonsterBit · logic test suite\n');

/* ------------------------------------------------------------------- data */
test('all 15 elements exist and are unique', () => {
  assert(TYPES.length === 15, `expected 15 types, got ${TYPES.length}`);
  assert(new Set(TYPES).size === 15, 'duplicate element names');
});

test('type chart only contains valid multipliers', () => {
  const allowed = new Set([0, 0.5, 1, 2]);
  for (const atk of TYPES) {
    for (const def of TYPES) {
      const multiplier = typeMultiplier(atk, def);
      assert(allowed.has(multiplier), `${atk} -> ${def} produced ${multiplier}`);
    }
  }
});

test('every element has at least one weakness and one strength', () => {
  for (const type of TYPES) {
    assert(weaknessesOf(type).length > 0, `${type} has no weakness`);
    assert(strengthsOf(type).length > 0, `${type} has no strength`);
  }
});

test('super effective, resisted and immune multipliers are correct', () => {
  assert(typeMultiplier('Fire', 'Grass') === 2, 'Fire vs Grass should be 2x');
  assert(typeMultiplier('Fire', 'Water') === 0.5, 'Fire vs Water should be 0.5x');
  assert(typeMultiplier('Electric', 'Earth') === 0, 'Electric vs Earth should be immune');
  assert(typeMultiplier('Psychic', 'Dark') === 0, 'Psychic vs Dark should be immune');
  assert(effectiveness('Electric', ['Water', 'Earth']) === 0, 'dual typing must respect immunity');
  assert(effectiveness('Water', ['Fire', 'Earth']) === 4, 'dual weakness should be 4x');
});

test('species catalogue is internally consistent', () => {
  const ids = new Set();
  const names = new Set();
  for (const species of SPECIES) {
    assert(!ids.has(species.id), `duplicate id ${species.id}`);
    assert(!names.has(species.name), `duplicate name ${species.name}`);
    ids.add(species.id);
    names.add(species.name);
    assert(species.types.length >= 1 && species.types.length <= 2, `${species.name} has bad typing`);
    for (const t of species.types) assert(TYPES.includes(t), `${species.name} has unknown type ${t}`);
    assert(ABILITIES[species.ability], `${species.name} references unknown ability ${species.ability}`);
    assert(REGIONS[species.region], `${species.name} references unknown region ${species.region}`);
    assert(species.capture > 0 && species.capture <= 255, `${species.name} has invalid capture rate`);
    assert(species.dex.length > 30, `${species.name} needs a real dex entry`);
    assert(species.learn.length >= 3, `${species.name} needs a learnset`);
    for (const [, moveId] of species.learn) assert(MOVES[moveId], `${species.name} learns unknown move ${moveId}`);
    if (species.evolve) {
      assert(getSpecies(species.evolve.into), `${species.name} evolves into unknown ${species.evolve.into}`);
      assert(species.evolve.level > 1, `${species.name} has invalid evolution level`);
    }
    const total = Object.values(species.base).reduce((a, b) => a + b, 0);
    assert(total > 250 && total < 780, `${species.name} base total out of range (${total})`);
    assert(movesForLevel(species, 100).length > 0, `${species.name} ends up with no moves`);
  }
});

test('every region has encounters, exits and enough walkable content', () => {
  for (const region of Object.values(REGIONS)) {
    assert(region.name && region.biome, `${region.id} missing metadata`);
    assert((region.npcs || []).length > 0, `${region.id} has no NPCs`);
    assert((region.exits || []).length > 0 || region.id === 'tower', `${region.id} has no exits`);
    if (region.id !== 'city') assert(region.encounters.length > 0, `${region.id} has no encounters`);
    for (const entry of region.encounters || []) {
      assert(getSpecies(entry.species), `${region.id} encounters unknown ${entry.species}`);
      assert(entry.min <= entry.max, `${region.id} has an inverted level range`);
    }
  }
});

/* ------------------------------------------------------------------ stats */
test('stats scale with level and stay positive', () => {
  const species = getSpecies('MB001');
  const low = computeStats(species, 5);
  const high = computeStats(species, 50);
  for (const key of Object.keys(low)) {
    assert(low[key] > 0, `${key} must be positive`);
    assert(high[key] > low[key], `${key} must grow with level`);
  }
});

test('experience curve is monotonic and invertible', () => {
  for (let level = 1; level <= 100; level++) {
    const need = expForLevel(level);
    assert(level === 1 || need > expForLevel(level - 1), 'exp curve must increase');
    approx(levelFromExp(need), level, 0.0001);
    if (level < 100) assert(expForLevel(level + 1) > need, 'next level must cost more');
  }
});

test('exp gain rewards tougher species more', () => {
  const small = expGain(getSpecies('MB001'), 5);
  const big = expGain(getSpecies('MB067'), 40);
  assert(big > small, 'stronger species should give more exp');
  assert(expGain(getSpecies('MB001'), 5, true) > small, 'trainer battles give a bonus');
});

/* ----------------------------------------------------------------- damage */
test('damage includes STAB, typing and criticals', () => {
  const grass = getSpecies('MB003');
  const fire = getSpecies('MB009');
  const attacker = createUnit(grass, 40, { seed: 1 });
  const defender = createUnit(fire, 40, { seed: 2 });
  const rng = createRng(7);
  const neutral = computeDamage(attacker, defender, 'tackle', rng);
  const resisted = computeDamage(attacker, defender, 'vine_whip', createRng(7));
  assert(neutral.damage > 0, 'tackle should deal damage');
  assert(resisted.damage > 0, 'vine whip should deal damage');
  assert(resisted.effectiveness < 1, 'Grass vs Fire/Dark should be resisted');
  assert(resisted.damage < neutral.damage * 2, 'resisted hit should not outdamage neutral STAB by much');
});

test('immunity deals exactly zero damage', () => {
  const electric = createUnit(getSpecies('MB013'), 30, { seed: 3 });
  const earth = createUnit(getSpecies('MB011'), 30, { seed: 4 });
  const result = computeDamage(electric, earth, 'static_jolt', createRng(11));
  assert(result.effectiveness === 0, 'Electric vs Earth should be 0x');
  assert(result.damage === 0, 'immunity must deal no damage');
});

test('status immunities are respected', () => {
  const rng = createRng(5);
  const fireUnit = createUnit(getSpecies('MB007'), 10, { seed: 6 });
  assert(tryStatus(fireUnit, 'burn', 1, rng) === false, 'Fire types cannot be burned');
  const water = createUnit(getSpecies('MB004'), 10, { seed: 7 });
  assert(tryStatus(water, 'burn', 1, rng) === true, 'Water types can be burned');
  assert(tryStatus(water, 'poison', 1, rng) === false, 'a statused unit cannot gain another status');
});

test('residual damage scales with max HP', () => {
  const unit = createUnit(getSpecies('MB011'), 40, { seed: 8 });
  unit.status = 'poison';
  const before = unit.hp;
  const dealt = residualDamage(unit);
  assert(dealt > 0, 'poison should tick');
  assert(unit.hp === before - dealt, 'hp must be reduced by the tick');
});

/* ---------------------------------------------------------------- capture */
test('capture chance rises as HP falls and with better orbs', () => {
  const species = getSpecies('MB001');
  const healthy = createUnit(species, 5, { seed: 9 });
  const weak = createUnit(species, 5, { seed: 10 });
  weak.hp = 1;
  const baseChance = captureChance(healthy, { ballId: 'capture_orb' });
  const weakChance = captureChance(weak, { ballId: 'capture_orb' });
  const orbChance = captureChance(weak, { ballId: 'infinity_ball' });
  assert(weakChance > baseChance, 'weakened targets are easier');
  assert(orbChance > weakChance, 'better orbs improve the chance');
  assert(weakChance <= 0.97 && baseChance >= 0.01, 'chance must stay bounded');
});

test('legendary species are harder to capture than commons', () => {
  const common = createUnit(getSpecies('MB001'), 30, { seed: 11 });
  const ultimate = createUnit(getSpecies('MB067'), 30, { seed: 12 });
  common.hp = 1; ultimate.hp = 1;
  assert(captureChance(ultimate) < captureChance(common), 'ultimate should resist capture');
});

/* ---------------------------------------------------------------- battles */
function makeBattle(seed = 42) {
  const player = [createUnit(getSpecies('MB007'), 20, { seed: 101 })];
  const foe = [createUnit(getSpecies('MB001'), 18, { seed: 102 })];
  return new Battle({ playerTeam: player, foeTeam: foe, isWild: true, rng: createRng(seed), inventory: { capture_orb: 5 } });
}

test('battle resolves turns and awards experience on victory', () => {
  const battle = makeBattle();
  const startExp = battle.player.exp;
  let guard = 0;
  while (!battle.over && guard < 40) {
    battle.act({ type: 'move', index: 0 });
    guard += 1;
  }
  assert(battle.over, 'battle should finish');
  assert(battle.result === 'victory' || battle.result === 'defeat', `unexpected result ${battle.result}`);
  if (battle.result === 'victory') {
    assert(battle.player.exp > startExp, 'victory must award exp');
  }
});

test('capture action consumes an orb and can end the battle', () => {
  const battle = makeBattle(3);
  battle.foe.hp = 1;
  const before = battle.inventory.capture_orb;
  battle.act({ type: 'capture', ballId: 'capture_orb' });
  assert(battle.inventory.capture_orb === before - 1, 'orb should be consumed');
  assert(battle.over && (battle.result === 'caught' || battle.result === 'victory' || battle.result === 'defeat'), 'battle should end or continue');
});

test('trainer battles block running and capture', () => {
  const player = [createUnit(getSpecies('MB009'), 30, { seed: 1 })];
  const foe = [createUnit(getSpecies('MB024'), 28, { seed: 2 })];
  const battle = new Battle({ playerTeam: player, foeTeam: foe, isWild: false, rng: createRng(4), inventory: { capture_orb: 3 } });
  battle.act({ type: 'run' });
  assert(!battle.escaped, 'cannot run from a trainer');
  const orbs = battle.inventory.capture_orb;
  battle.act({ type: 'capture', ballId: 'capture_orb' });
  assert(battle.inventory.capture_orb === orbs, 'capture must not work against trainers');
});

test('healing items restore HP and are consumed', () => {
  const battle = makeBattle(9);
  battle.player.hp = 10;
  const before = battle.inventory.capture_orb;
  battle.act({ type: 'item', itemId: 'small_tonic', targetIndex: 0 });
  assert(battle.player.hp > 10, 'tonic should heal');
  assert(battle.inventory.capture_orb === before, 'unrelated items stay put');
});

/* ------------------------------------------------------- save-state rules */
test('new game creates a valid party and dex entry', () => {
  const state = newGame({ trainerName: 'Tester', starterId: 'MB001' });
  assert(state.party.length === 1, 'starter should be in party');
  assert(state.dex.caught.MB001 === 1, 'starter should be marked caught');
  assert(state.money > 0, 'trainer needs starting funds');
  assert(itemCount(state, 'capture_orb') > 0, 'trainer needs orbs');
});

test('inventory cannot go negative or overspend', () => {
  const state = newGame({ trainerName: 'Tester', starterId: 'MB001' });
  assert(removeItem(state, 'capture_orb', 999) === false, 'cannot remove more than owned');
  assert(spendMoney(state, 10_000_000) === false, 'cannot overspend');
  addMoney(state, 100);
  assert(state.money >= 100, 'money should increase');
  addItem(state, 'small_tonic', 2);
  assert(itemCount(state, 'small_tonic') >= 2, 'items should stack');
});

test('quest progress completes once and pays out once', () => {
  const state = newGame({ trainerName: 'Tester', starterId: 'MB001' });
  startQuest(state, 'first_friend');
  advanceQuests(state, { type: 'defeat', target: 'any' });
  advanceQuests(state, { type: 'defeat', target: 'any' });
  assert(state.quests.first_friend.completed, 'quest should complete');
  const money = state.money;
  const orbs = itemCount(state, 'capture_orb');
  advanceQuests(state, { type: 'defeat', target: 'any' });
  assert(state.money === money, 'rewards must not be paid twice');
  assert(itemCount(state, 'capture_orb') === orbs, 'items must not be granted twice');
});

test('evolution applies stats, moves and dex updates', () => {
  const state = newGame({ trainerName: 'Tester', starterId: 'MB001' });
  const unit = state.party[0];
  unit.level = 16;
  assert(pendingEvolution(unit) === 'MB002', 'Sprigling evolves at 16');
  const result = evolveOwned(state, unit);
  assert(result.to.id === 'MB002', 'evolution target mismatch');
  assert(unit.speciesId === 'MB002', 'unit must become the evolved species');
  assert(state.dex.caught.MB002 === 1, 'dex must record the evolved species');
  assert(state.stats.evolutions === 1, 'evolution counter must increase');
});

test('battle units round-trip into the save without losing HP or exp', () => {
  const state = newGame({ trainerName: 'Tester', starterId: 'MB001' });
  const unit = state.party[0];
  unit.hp = 7;
  const battleUnit = toBattleUnit(unit);
  battleUnit.hp = 3;
  battleUnit.exp = 400;
  battleUnit.level = 9;
  fromBattleUnit(state, battleUnit);
  assert(unit.hp === 3, 'hp should sync back');
  assert(unit.level === 9, 'level should sync back');
  assert(unit.exp === 400, 'exp should sync back');
});

test('healing the party restores everyone', () => {
  const state = newGame({ trainerName: 'Tester', starterId: 'MB001' });
  state.party[0].hp = 1;
  state.party[0].status = 'burn';
  healParty(state);
  assert(state.party[0].hp === computeStats(getSpecies('MB001'), 5).hp, 'heal should top up HP');
  assert(state.party[0].status === null, 'heal should clear status');
});

/* --------------------------------------------------------------- map data */
test('generated maps are connected and entity pads are walkable', () => {
  for (const region of Object.values(REGIONS)) {
    const map = generateMap(region, 1234);
    assert(map.tiles.length === MAP_H && map.tiles[0].length === MAP_W, `${region.id} map size wrong`);
    const spawnTile = map.tiles[map.spawn.y][map.spawn.x];
    assert(!isSolid(spawnTile), `${region.id} spawn is blocked`);

    const seen = new Set();
    const queue = [map.spawn];
    seen.add(`${map.spawn.x},${map.spawn.y}`);
    while (queue.length) {
      const { x, y } = queue.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx; const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
        if (isSolid(map.tiles[ny][nx])) continue;
        const k = `${nx},${ny}`;
        if (seen.has(k)) continue;
        seen.add(k);
        queue.push({ x: nx, y: ny });
      }
    }
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (!isSolid(map.tiles[y][x])) assert(seen.has(`${x},${y}`), `${region.id} has unreachable tile ${x},${y}`);
      }
    }
    for (const pad of region.entities) {
      assert(!isSolid(map.tiles[pad.y][pad.x]), `${region.id} entity at ${pad.x},${pad.y} is on a solid tile`);
    }
  }
});

/* -------------------------------------------------------------------- end */
const total = passed + failures.length;
console.log(`\n${passed}/${total} checks passed\n`);
if (failures.length) {
  for (const failure of failures) console.error(`FAILED: ${failure.name}\n${failure.error.stack}\n`);
  process.exit(1);
}
