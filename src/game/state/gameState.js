/**
 * The single mutable game-state object and all the rules that change it.
 * UI code never edits the save object directly; it calls these helpers so the
 * same operations can be mirrored on the server later.
 */
import { getSpecies, SPECIES } from '../data/species.js';
import { getMove } from '../data/moves.js';
import { getItem } from '../data/items.js';
import { computeStats, movesForLevel, expForLevel, evolutionAt, MAX_LEVEL } from '../systems/stats.js';
import { createUnit } from '../systems/battle.js';
import { QUESTS, ACHIEVEMENTS } from '../data/quests.js';
import { createRng } from '../systems/rng.js';
import { defaultAppearance, normalizeAppearance, sanitizeTrainerName } from '../data/appearance.js';

export const SAVE_VERSION = 4;
export const PARTY_LIMIT = 6;
// A new adventure starts in the player's room in Bitville.
export const STARTING_POSITION = { region: 'room', x: 4, y: 11 };

let uidCounter = 0;
const nextUid = () => `u${Date.now().toString(36)}${(++uidCounter).toString(36)}`;

export function createOwned(speciesId, level, opts = {}) {
  const species = getSpecies(speciesId);
  if (!species) throw new Error(`Unknown species ${speciesId}`);
  const stats = computeStats(species, level);
  return {
    uid: opts.uid || nextUid(),
    speciesId,
    level,
    exp: opts.exp ?? expForLevel(level),
    nickname: opts.nickname || null,
    hp: opts.hp ?? stats.hp,
    status: opts.status ?? null,
    moves: movesForLevel(species, level).map((id) => ({ id, pp: getMove(id).pp, maxPp: getMove(id).pp })),
    caughtAt: opts.caughtAt || Date.now(),
    friendship: opts.friendship ?? 50,
  };
}

export function newGame({ trainerName = 'Rookie', starterId = 'MB001', appearance = null } = {}) {
  const rng = createRng(Date.now());
  const starter = createOwned(starterId, 5);
  const validatedName = sanitizeTrainerName(trainerName).name;
  const state = {
    version: SAVE_VERSION,
    id: nextUid(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    playtime: 0,
    trainerName: validatedName,
    appearance: normalizeAppearance(appearance || defaultAppearance()),
    money: 800,
    region: STARTING_POSITION.region,
    x: STARTING_POSITION.x,
    y: STARTING_POSITION.y,
    facing: 'down',
    party: [starter],
    box: [],
    inventory: {
      capture_orb: 8,
      small_tonic: 4,
    },
    dex: { seen: { [starterId]: 1 }, caught: { [starterId]: 1 } },
    flags: {},
    quests: {},
    achievements: {},
    stats: {
      battlesWon: 0,
      wildWins: 0,
      trainerWins: 0,
      captures: 0,
      evolutions: 0,
      steps: 0,
      faints: 0,
    },
    defeatedTrainers: {},
    settings: { music: true, sfx: true, volume: 0.55 },
    rngSeed: rng.int(1, 1e9),
  };
  return state;
}

/* ------------------------------------------------------------- serialisation */

export function toBattleUnit(owned, rng = createRng()) {
  const species = getSpecies(owned.speciesId);
  const unit = createUnit(species, owned.level, {
    uid: owned.uid,
    nickname: owned.nickname,
    hp: owned.hp,
    exp: owned.exp,
    status: owned.status,
    seed: rng.int(1, 1e9),
  });
  if (owned.moves?.length) unit.moves = owned.moves.map((m) => ({ ...m }));
  return unit;
}

export function fromBattleUnit(state, unit) {
  const owned = state.party.find((p) => p.uid === unit.uid)
    || state.box.find((p) => p.uid === unit.uid);
  if (!owned) return null;
  owned.level = unit.level;
  owned.exp = unit.exp;
  owned.hp = Math.max(0, Math.min(unit.maxHp, unit.hp));
  owned.status = unit.status;
  owned.moves = unit.moves.map((m) => ({ ...m }));
  return owned;
}

/* ----------------------------------------------------------------- inventory */

export function itemCount(state, itemId) {
  return Math.max(0, state.inventory[itemId] || 0);
}

export function addItem(state, itemId, qty = 1) {
  if (!getItem(itemId)) return false;
  state.inventory[itemId] = (state.inventory[itemId] || 0) + qty;
  return true;
}

export function removeItem(state, itemId, qty = 1) {
  if (itemCount(state, itemId) < qty) return false;
  state.inventory[itemId] -= qty;
  if (state.inventory[itemId] <= 0) delete state.inventory[itemId];
  return true;
}

export function addMoney(state, amount) {
  state.money = Math.max(0, Math.min(9_999_999, state.money + amount));
}

export function spendMoney(state, amount) {
  if (state.money < amount) return false;
  state.money -= amount;
  return true;
}

/* ---------------------------------------------------------------- dex/stats */

export function markSeen(state, speciesId) {
  if (!getSpecies(speciesId)) return;
  state.dex.seen[speciesId] = (state.dex.seen[speciesId] || 0) + 1;
}

export function markCaught(state, speciesId) {
  if (!getSpecies(speciesId)) return;
  state.dex.seen[speciesId] = (state.dex.seen[speciesId] || 0) + 1;
  state.dex.caught[speciesId] = (state.dex.caught[speciesId] || 0) + 1;
}

export const caughtCount = (state) => Object.keys(state.dex.caught).length;
export const seenCount = (state) => Object.keys(state.dex.seen).length;
export const rosterCount = () => SPECIES.length;

/* -------------------------------------------------------------------- party */

export function partyUnit(state, index) {
  return state.party[index] || null;
}

export function firstHealthy(state) {
  return state.party.find((p) => p.hp > 0) || null;
}

export function healParty(state) {
  for (const unit of state.party) {
    unit.hp = computeStats(getSpecies(unit.speciesId), unit.level).hp;
    unit.status = null;
  }
}

export function addToParty(state, owned) {
  if (state.party.length < PARTY_LIMIT) state.party.push(owned);
  else state.box.push(owned);
}

export function swapParty(state, a, b) {
  if (!state.party[a] || !state.party[b]) return false;
  [state.party[a], state.party[b]] = [state.party[b], state.party[a]];
  return true;
}

export function moveToBox(state, index) {
  if (state.party.length <= 1) return false;
  const [unit] = state.party.splice(index, 1);
  state.box.push(unit);
  return true;
}

export function moveFromBox(state, boxIndex) {
  if (state.party.length >= PARTY_LIMIT) return false;
  const [unit] = state.box.splice(boxIndex, 1);
  state.party.push(unit);
  return true;
}

/* --------------------------------------------------------------- evolution */

export function pendingEvolution(owned, force = false) {
  const species = getSpecies(owned.speciesId);
  if (!species.evolve) return null;
  if (force) return owned.level >= species.evolve.level - 5 ? species.evolve.into : null;
  return evolutionAt(species, owned.level);
}

export function evolveOwned(state, owned, { force = false } = {}) {
  const into = pendingEvolution(owned, force);
  if (!into) return null;
  const from = getSpecies(owned.speciesId);
  const target = getSpecies(into);
  owned.speciesId = into;
  const stats = computeStats(target, owned.level);
  owned.hp = stats.hp;
  owned.moves = movesForLevel(target, owned.level).map((id) => ({ id, pp: getMove(id).pp, maxPp: getMove(id).pp }));
  owned.friendship = Math.min(100, (owned.friendship || 50) + 10);
  markCaught(state, into);
  state.stats.evolutions += 1;
  return { from, to: target };
}

/* ------------------------------------------------------------------- quests */

export function startQuest(state, questId) {
  if (!QUESTS[questId] || state.quests[questId]) return false;
  if (!questUnlocked(state, questId)) return false;
  state.quests[questId] = { started: Date.now(), progress: QUESTS[questId].steps.map(() => 0), completed: false };
  return true;
}

export function questUnlocked(state, questId) {
  const quest = QUESTS[questId];
  if (!quest) return false;
  return (quest.requires || []).every((req) => state.quests[req]?.completed);
}

/**
 * Feed a gameplay event to every active quest.
 * @returns {Array} quests completed by this event
 */
export function advanceQuests(state, event) {
  const completed = [];
  for (const quest of Object.values(QUESTS)) {
    const progress = state.quests[quest.id];
    if (!progress || progress.completed) continue;
    let changed = false;
    quest.steps.forEach((step, i) => {
      if (progress.progress[i] >= step.count) return;
      if (step.type !== event.type) return;
      if (step.target !== 'any' && step.target !== event.target) return;
      progress.progress[i] = Math.min(step.count, progress.progress[i] + (event.count || 1));
      changed = true;
    });
    if (changed && progress.progress.every((n, i) => n >= quest.steps[i].count)) {
      progress.completed = true;
      progress.completedAt = Date.now();
      if (quest.rewards?.money) addMoney(state, quest.rewards.money);
      for (const [itemId, qty] of Object.entries(quest.rewards?.items || {})) addItem(state, itemId, qty);
      completed.push(quest);
    }
  }
  return completed;
}

export function activeQuests(state) {
  return Object.entries(state.quests)
    .filter(([, p]) => !p.completed)
    .map(([id, p]) => ({ ...QUESTS[id], progress: p.progress, state: p }));
}

export function completedQuests(state) {
  return Object.entries(state.quests)
    .filter(([, p]) => p.completed)
    .map(([id, p]) => ({ ...QUESTS[id], state: p }));
}

export function questStatus(state, questId) {
  const p = state.quests[questId];
  if (!p) return questUnlocked(state, questId) ? 'available' : 'locked';
  return p.completed ? 'completed' : 'active';
}

/**
 * The floating marker an NPC should show: "!" for an offer or a guardian
 * waiting to be challenged, and nothing once there is no business left.
 */
export function questMarkerFor(state, npc) {
  if (!state || !npc) return '';
  if (npc.exam) return state.flags?.dex_license ? '' : '!';
  if (npc.guardian) {
    const status = questStatus(state, npc.guardian.quest);
    if (status === 'available' || status === 'active') return '!';
  }
  if (npc.quest) return questStatus(state, npc.quest) === 'available' ? '!' : '';
  return '';
}

/* ------------------------------------------------------------ achievements */

export function grantAchievement(state, id) {
  if (!ACHIEVEMENTS[id] || state.achievements[id]) return false;
  state.achievements[id] = Date.now();
  return true;
}

export function refreshAchievements(state) {
  const gained = [];
  const tryGrant = (id, cond) => { if (cond && grantAchievement(state, id)) gained.push(ACHIEVEMENTS[id]); };
  const caught = caughtCount(state);
  const maxLevel = Math.max(0, ...state.party.map((p) => p.level));
  tryGrant('first_catch', state.stats.captures >= 1);
  tryGrant('ten_caught', caught >= 10);
  tryGrant('quarter_dex', caught >= Math.ceil(SPECIES.length / 4));
  tryGrant('level_20', maxLevel >= 20);
  tryGrant('evolve_first', state.stats.evolutions >= 1);
  tryGrant('badge_ember', Boolean(state.inventory.ember_badge || state.flags.ember_badge));
  tryGrant('ruin_delver', Boolean(state.flags.visited_ruins));
  tryGrant('tower_climber', Boolean(state.flags.visited_tower));
  tryGrant('legendary_seen', Object.keys(state.dex.seen).some((id) => getSpecies(id)?.rarity === 'legendary'));
  tryGrant('rich_trainer', state.money >= 5000);
  return gained;
}

/* ------------------------------------------------------------------ helpers */

export function totalLevels(state) {
  return state.party.reduce((sum, p) => sum + p.level, 0);
}

/** Every badge and seal the profile and trainer title count. */
export const BADGE_IDS = ['meadow_badge', 'mystic_badge', 'ember_badge', 'harbor_seal', 'swamp_charm', 'desert_compass', 'tower_crest'];

export function trainerTitle(state) {
  const badges = BADGE_IDS.filter((id) => state.inventory[id]).length;
  if (badges >= 4) return 'Elite Trainer';
  if (badges >= 2) return 'Field Trainer';
  if (state.stats.captures >= 10) return 'Collector';
  if (state.stats.battlesWon >= 10) return 'Rising Trainer';
  return 'Rookie Trainer';
}

export function trainerLevel(state) {
  return 1 + Math.floor((state.stats?.trainerXp || 0) / 120);
}

export function maxLevelOf(state) {
  return Math.max(1, ...state.party.map((p) => Math.min(MAX_LEVEL, p.level)));
}
