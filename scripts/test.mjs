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
import { CHAPTERS, chapterProgress } from '../src/game/data/chapters.js';
import {
  SKIN_TONES, HAIR_STYLES, HAIR_COLORS, SHIRTS, PANTS, CAPS, CAP_COLORS, SHOES,
  NAME_MAX, defaultAppearance, normalizeAppearance, appearancePalette, appearanceKey,
  cycleOption, sanitizeTrainerName,
} from '../src/game/data/appearance.js';
import { migrate } from '../src/game/state/save.js';
import { computeStats, expForLevel, levelFromExp, expGain, movesForLevel } from '../src/game/systems/stats.js';
import { computeDamage, tryStatus, residualDamage } from '../src/game/systems/damage.js';
import { captureChance } from '../src/game/systems/capture.js';
import { createRng } from '../src/game/systems/rng.js';
import { generateMap, isSolid, MAP_W, MAP_H } from '../src/game/systems/mapgen.js';
import { Battle, createUnit } from '../src/game/systems/battle.js';
import { newGame, addItem, removeItem, itemCount, spendMoney, addMoney, advanceQuests, startQuest, pendingEvolution, evolveOwned, createOwned, toBattleUnit, fromBattleUnit, healParty, trainerTitle, questMarkerFor } from '../src/game/state/gameState.js';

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
    // Towns and interiors are safe zones: they legitimately have no wild encounters.
    if (region.id !== 'city' && !region.safe) assert(region.encounters.length > 0, `${region.id} has no encounters`);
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

/* ------------------------------------------------------------ appearance */
test('every appearance option list is valid and unique', () => {
  const lists = { SKIN_TONES, HAIR_STYLES, HAIR_COLORS, SHIRTS, PANTS, CAPS, CAP_COLORS, SHOES };
  for (const [name, list] of Object.entries(lists)) {
    assert(Array.isArray(list) && list.length >= 2, `${name} needs at least two options`);
    const ids = new Set();
    for (const option of list) {
      assert(option.id && option.label, `${name} option missing id/label`);
      assert(!ids.has(option.id), `${name} has duplicate id ${option.id}`);
      ids.add(option.id);
      if (option.color) assert(/^#[0-9a-f]{6}$/i.test(option.color), `${name}.${option.id} has a bad colour`);
    }
  }
});

test('default appearance is fully valid', () => {
  const appearance = defaultAppearance();
  assert(JSON.stringify(normalizeAppearance(appearance)) === JSON.stringify(appearance), 'the default outfit must be a valid, unchanged appearance');
});

test('normalizeAppearance repairs missing and unknown fields', () => {
  const fallback = defaultAppearance();
  const repaired = normalizeAppearance({ skin: 'not-a-tone', hairStyle: 'short', shirt: 42 });
  assert(repaired.skin === fallback.skin, 'unknown skin must fall back');
  assert(repaired.hairStyle === 'short', 'valid field must be kept');
  assert(repaired.shirt === fallback.shirt, 'invalid shirt must fall back');
  for (const value of Object.values(repaired)) assert(typeof value === 'string' && value.length > 0, 'every field must be a string');
  assert(normalizeAppearance(null).skin === fallback.skin, 'null must normalise');
  assert(normalizeAppearance({}).cap === fallback.cap, 'empty object must normalise');
});

test('appearance palette resolves every saved part to a colour', () => {
  const palette = appearancePalette({
    skin: 'espresso', hairStyle: 'spiky', hairColor: 'violet', shirt: 'sprout',
    pants: 'plum', cap: 'beanie', capColor: 'sunbeam', shoes: 'bone',
  });
  for (const key of ['skin', 'hair', 'shirt', 'pants', 'accent', 'capColor', 'shoes']) {
    assert(/^#[0-9a-f]{6}$/i.test(palette[key]), `${key} is not a colour (${palette[key]})`);
  }
  assert(palette.hairStyle === 'spiky' && palette.cap === 'beanie', 'style fields must pass through');
  assert(palette.shirt === SHIRTS.find((s) => s.id === 'sprout').color, 'shirt colour must match the option');
});

test('appearanceKey changes with the outfit and is stable for the same one', () => {
  const base = defaultAppearance();
  assert(appearanceKey(base) === appearanceKey({ ...base }), 'same outfit must share a key');
  assert(appearanceKey(base) !== appearanceKey({ ...base, shirt: 'plum' }), 'different shirt must change the key');
  assert(appearanceKey(base) === appearanceKey({ ...base, skin: 'nonsense' }), 'unknown fields normalise to one key');
});

test('cycleOption wraps around in both directions', () => {
  const first = SKIN_TONES[0].id;
  const last = SKIN_TONES[SKIN_TONES.length - 1].id;
  assert(cycleOption('skin', last, 1) === first, 'forward cycling must wrap');
  assert(cycleOption('skin', first, -1) === last, 'backward cycling must wrap');
  assert(cycleOption('nope', 'x', 1) === 'x', 'unknown fields are returned unchanged');
});

test('trainer names are validated and profanity filtered', () => {
  assert(sanitizeTrainerName('  Nova  ').name === 'Nova', 'names must be trimmed');
  assert(sanitizeTrainerName('Mary  Jane').name === 'Mary Jane', 'whitespace must collapse');
  assert(sanitizeTrainerName('').name === 'Rookie', 'empty names get the default');
  assert(sanitizeTrainerName('', { allowFallback: false }).ok === false, 'strict mode rejects empty names');
  assert(sanitizeTrainerName('a'.repeat(NAME_MAX + 1)).ok === false, 'overlong names are rejected');
  assert(sanitizeTrainerName('Nova<script>').ok === false, 'symbols are rejected');
  assert(sanitizeTrainerName('Professor Pixel').ok === false, 'reserved names are rejected');
  assert(sanitizeTrainerName('Zero').ok === false, 'reserved names are rejected (case-insensitive)');
  assert(sanitizeTrainerName('Zo\u0000ro').name === 'Zoro', 'control characters are stripped');
  assert(sanitizeTrainerName('Kai-9').ok === true, 'letters, digits and hyphens are allowed');
});

test('a new game stores the chosen appearance and starts in the bedroom', () => {
  const appearance = { ...defaultAppearance(), skin: 'umber', hairStyle: 'pigtails', shirt: 'plum' };
  const state = newGame({ trainerName: 'Nova', starterId: 'MB007', appearance });
  assert(state.trainerName === 'Nova', 'name must be stored');
  assert(state.appearance.skin === 'umber', 'skin must be stored');
  assert(state.appearance.hairStyle === 'pigtails', 'hair style must be stored');
  assert(state.region === 'room', 'a new game starts in the player\'s room');
  assert(state.party.length === 1 && state.party[0].speciesId === 'MB007', 'starter must be created');
  assert(itemCount(state, 'capture_orb') >= 5, 'a Rookie starts with MonsterBalls');
  assert(trainerTitle({ ...state, stats: { ...state.stats, battlesWon: 0, captures: 0 } }) === 'Rookie Trainer', 'new trainers are Rookies');
});

test('older saves migrate to a valid appearance without losing progress', () => {
  const legacy = migrate({
    trainerName: 'Old Timer', party: [], inventory: {}, dex: { seen: {}, caught: {} },
    flags: {}, quests: {}, achievements: {}, stats: { battlesWon: 7 },
  });
  assert(legacy.trainerName === 'Old Timer', 'name must survive migration');
  assert(legacy.appearance && legacy.appearance.skin, 'migration must add an appearance');
  assert(legacy.stats.battlesWon === 7, 'stats must survive migration');
  assert(legacy.version === 4, 'migration must stamp the new save version');
  const partial = migrate({ trainerName: 'Half', party: [], appearance: { skin: 'honey' } });
  assert(partial.appearance.skin === 'honey', 'known parts are kept');
  assert(partial.appearance.shirt === defaultAppearance().shirt, 'missing parts are filled in');
});

/* ------------------------------------------------------- Bitville interiors */
test('Bitville is a safe town with doors to every interior', () => {
  const bitville = REGIONS.city;
  assert(bitville.name === 'Bitville', 'the starting town is Bitville');
  assert(bitville.safe === true, 'Bitville must be safe');
  const targets = bitville.exits.map((exit) => exit.to);
  for (const id of ['home', 'hospital', 'mart', 'lab', 'exam', 'route1']) {
    assert(targets.includes(id), `Bitville needs a door to ${id}`);
  }
  assert(targets.includes('room') === false, 'the bedroom is reached through the house, not the street');
});

test('every interior is enterable and returns to Bitville', () => {
  const interiors = Object.values(REGIONS).filter((region) => region.interior);
  assert(interiors.length >= 4, `expected at least 4 interiors, got ${interiors.length}`);
  for (const region of interiors) {
    assert(region.safe === true, `${region.id} must be safe`);
    assert(region.encounters.length === 0, `${region.id} must not spawn wild BitBeasts`);
    assert(region.npcs.length > 0, `${region.id} needs someone inside`);
    for (const door of region.exits) {
      const target = REGIONS[door.to];
      assert(target, `${region.id} door leads nowhere (${door.to})`);
      const back = (target.exits || []).find((exit) => exit.to === region.id);
      assert(back, `${door.to} needs a door back to ${region.id}`);
    }
  }
  for (const id of ['home', 'hospital', 'mart', 'lab']) {
    assert(REGIONS[id].exits.some((exit) => exit.to === 'city'), `${id} needs a door back to Bitville`);
  }
  const room = REGIONS.room;
  assert(room.exits.some((exit) => exit.to === 'home'), 'the bedroom connects to the house');
  assert(REGIONS.home.exits.some((exit) => exit.to === 'room'), 'the house connects to the bedroom');
});

test('interior services are staffed and stocked', () => {
  const healer = REGIONS.hospital.npcs.find((npc) => npc.heal);
  assert(healer && healer.name === 'Nurse Bibi', 'BitCare needs Nurse Bibi');
  const shop = REGIONS.mart.npcs.find((npc) => npc.shop);
  assert(shop && shop.shop.includes('capture_orb'), 'MonsterMart must sell MonsterBalls');
  assert(shop.shop.includes('small_tonic'), 'MonsterMart must sell tonics');
  const professor = REGIONS.lab.npcs.find((npc) => npc.name === 'Professor Pixel');
  assert(professor, 'Pixel Lab needs Professor Pixel');
  assert(REGIONS.home.npcs.some((npc) => npc.heal), 'Mom heals the team at home');
});

test('every interior door has a walkable spawn on both sides', () => {
  for (const region of Object.values(REGIONS)) {
    for (const exit of region.exits) {
      const target = REGIONS[exit.to];
      assert(target, `${region.id} exit points at unknown region ${exit.to}`);
      const spawnTile = generateMap(target, 7).tiles[exit.spawn.y]?.[exit.spawn.x];
      assert(spawnTile && !isSolid(spawnTile), `${region.id} -> ${exit.to} spawn ${exit.spawn.x},${exit.spawn.y} is blocked`);
    }
  }
});

test('interiors are rooms, not terrain', () => {
  for (const region of Object.values(REGIONS).filter((r) => r.interior)) {
    const map = generateMap(region, 11);
    const flat = map.tiles.flat();
    assert(isSolid(map.tiles[1][1]), `${region.id} needs a wall border`);
    assert(isSolid(map.tiles[MAP_H - 2][MAP_W - 2]), `${region.id} needs a closed room`);
    assert(!flat.includes('tall'), `${region.id} must not contain tall grass`);
    assert(!flat.includes('water'), `${region.id} must not contain water`);
    for (const exit of region.exits) {
      assert(!isSolid(map.tiles[exit.y][exit.x]), `${region.id} door ${exit.x},${exit.y} is blocked`);
      assert(!isSolid(map.tiles[exit.y + 1][exit.x]), `${region.id} floor in front of door ${exit.x},${exit.y} is blocked`);
    }
    for (const person of region.npcs || []) {
      assert(!isSolid(map.tiles[person.y][person.x]), `${region.id} NPC ${person.id} is inside a wall`);
    }
  }
});

/* ------------------------------------------------------------- rebranding */
test('starters are the three Lunara partners', () => {
  const names = ['MB001', 'MB004', 'MB007'].map((id) => getSpecies(id).name);
  assert(names.join(',') === 'Sproutbit,Dripbit,Embit', `unexpected starters: ${names.join(',')}`);
  assert(getSpecies('MB001').types[0] === 'Grass', 'Sproutbit must be Grass');
  assert(getSpecies('MB004').types[0] === 'Water', 'Dripbit must be Water');
  assert(getSpecies('MB007').types[0] === 'Fire', 'Embit must be Fire');
});

test('MonsterBall tiers exist and are ordered by strength', () => {
  for (const [id, name] of [['capture_orb', 'MonsterBall'], ['swift_ball', 'SuperBall'], ['dream_ball', 'MoonBall']]) {
    const item = getItem(id);
    assert(item && item.name === name, `${id} must be the ${name}`);
    assert(item.kind === 'capture', `${name} must be a capture item`);
    assert(item.tier >= 1 && item.tier <= 3, `${name} needs a tier`);
  }
  assert(getItem('capture_orb').ball < getItem('swift_ball').ball, 'SuperBall must beat MonsterBall');
  assert(getItem('swift_ball').ball < getItem('dream_ball').ball, 'MoonBall must beat SuperBall');
});

/* ---------------------------------------------------------------- Phase 2 */
test('Phase 2 has three chapters that follow the license, meadow and mystic route', () => {
  assert(CHAPTERS.length === 3, `expected 3 chapters, got ${CHAPTERS.length}`);
  const state = newGame({ trainerName: 'Tester', starterId: 'MB001' });
  let progress = chapterProgress(state);
  assert(progress[0].id === 'license' && !progress[0].completed, 'chapter 1 starts incomplete');
  assert(!progress[1].completed && !progress[2].completed, 'later chapters start incomplete');
  state.flags.dex_license = true;
  assert(chapterProgress(state)[0].completed, 'passing the exam must complete chapter 1');
  state.flags.visited_route1 = true;
  state.quests.gatekeeper_favour = { completed: true, progress: [3, 1], started: 1 };
  state.inventory.meadow_badge = 1;
  assert(chapterProgress(state)[1].completed, 'the Meadow Badge must complete chapter 2');
  state.flags.visited_route2 = true;
  state.flags.visited_mystic = true;
  state.inventory.mystic_badge = 1;
  assert(chapterProgress(state).every((chapter) => chapter.completed), 'all objectives must finish the story');
});

test('Route 1 and Route 2 connect Bitville, Verdantia and Mystic Forest', () => {
  assert(REGIONS.city.exits.some((exit) => exit.to === 'route1'), 'Bitville needs a west door to Route 1');
  const route1Door = REGIONS.city.exits.find((exit) => exit.to === 'route1');
  assert(route1Door.requires?.item === 'dex_license', 'Route 1 must require the MonsterDex License');
  assert(REGIONS.route1.exits.some((exit) => exit.to === 'city'), 'Route 1 must lead back to Bitville');
  assert(REGIONS.route1.exits.some((exit) => exit.to === 'verdantia'), 'Route 1 must lead to Verdantia');
  const route2Door = REGIONS.verdantia.exits.find((exit) => exit.to === 'route2');
  assert(route2Door && route2Door.requires?.item === 'verdant_pass', 'Route 2 must stay behind the Verdant Pass');
  assert(REGIONS.route2.exits.some((exit) => exit.to === 'verdantia'), 'Route 2 must lead back to Verdantia');
  assert(REGIONS.route2.exits.some((exit) => exit.to === 'mystic'), 'Route 2 must reach Mystic Forest');
  assert(REGIONS.mystic.exits.some((exit) => exit.to === 'route2'), 'Mystic Forest must lead back to Route 2');
});

test('the licensing office runs the exam before issuing the license', () => {
  assert(REGIONS.exam.interior === true, 'the Licensing Office must be an interior');
  const examiner = REGIONS.exam.npcs.find((npc) => npc.exam);
  assert(examiner && examiner.quest === 'dex_exam', 'Examiner Orla must run the license exam');
  assert(QUESTS.dex_exam.steps.some((step) => step.type === 'exam'), 'the quest must track the exam');
  const state = newGame({ trainerName: 'Tester', starterId: 'MB004' });
  assert(!('dex_license' in state.inventory), 'the license must be earned, not handed out at the start');
});

test('both Phase 2 guardians award their badges', () => {
  const sil = REGIONS.verdantia.npcs.find((npc) => npc.guardian?.quest === 'guardian_sil');
  const ione = REGIONS.mystic.npcs.find((npc) => npc.guardian?.quest === 'guardian_mystic');
  assert(sil && ione, 'both guardians must be placed in the world');
  assert(QUESTS.guardian_sil.rewards.items.meadow_badge === 1, 'Sil must award the Meadow Badge');
  assert(QUESTS.guardian_mystic.rewards.items.mystic_badge === 1, 'Ione must award the Mystic Badge');
  assert(getItem('meadow_badge') && getItem('mystic_badge'), 'both badges must exist as key items');
});

test('quest markers appear only where there is quest business', () => {
  const state = newGame({ trainerName: 'Tester', starterId: 'MB007' });
  const examiner = REGIONS.exam.npcs.find((npc) => npc.exam);
  assert(questMarkerFor(state, examiner) === '!', 'the exam must be marked');
  state.flags.dex_license = true;
  assert(questMarkerFor(state, examiner) === '', 'the license must clear the exam marker');
  const sil = REGIONS.verdantia.npcs.find((npc) => npc.id === 'gatekeeper');
  assert(questMarkerFor(state, sil) === '', 'Sil has no business for an unproven trainer');
  state.quests.gatekeeper_favour = { completed: true, progress: [3, 1], started: 1 };
  assert(questMarkerFor(state, sil) === '!', 'the guardian battle must be marked once unlocked');
  state.quests.guardian_sil = { completed: true, progress: [1], started: 1 };
  assert(questMarkerFor(state, sil) === '', 'the finished guardian must lose the marker');
});

test('a guardian victory completes the quest and pays the badge once', () => {
  const state = newGame({ trainerName: 'Tester', starterId: 'MB007' });
  state.quests.gatekeeper_favour = { completed: true, progress: [3, 1], started: 1 };
  assert(startQuest(state, 'guardian_sil') === true, 'the Meadow guardian quest must unlock');
  advanceQuests(state, { type: 'defeat', target: 'gatekeeper' });
  assert(state.quests.guardian_sil.completed, 'beating Sil must complete the guardian quest');
  assert(itemCount(state, 'meadow_badge') === 1, 'beating Sil must award exactly one Meadow Badge');
  const money = state.money;
  advanceQuests(state, { type: 'defeat', target: 'gatekeeper' });
  assert(itemCount(state, 'meadow_badge') === 1 && state.money === money, 'guardian rewards must not pay twice');
  assert(startQuest(state, 'guardian_mystic') === true, 'the Mystic guardian quest must unlock after Sil');
  advanceQuests(state, { type: 'defeat', target: 'mystic_guardian' });
  assert(itemCount(state, 'mystic_badge') === 1, 'beating Ione must award the Mystic Badge');
});

/* -------------------------------------------------------------------- end */
const total = passed + failures.length;
console.log(`\n${passed}/${total} checks passed\n`);
if (failures.length) {
  for (const failure of failures) console.error(`FAILED: ${failure.name}\n${failure.error.stack}\n`);
  process.exit(1);
}
