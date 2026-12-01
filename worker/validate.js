/**
 * Save-snapshot validation.
 *
 * The snapshot is a client-owned copy of the run (localStorage). It is stored
 * for portability, not for authority: money, EXP and inventory in the snapshot
 * never feed the leaderboard, shops or server rewards. Validation here is
 * strict anyway so a malformed or hostile snapshot cannot poison the row.
 */
import { getItem } from '../src/game/data/items.js';
import { getMove } from '../src/game/data/moves.js';
import { getSpecies, SPECIES_BY_ID } from '../src/game/data/species.js';
import { REGIONS } from '../src/game/data/regions.js';
import { QUESTS, ACHIEVEMENTS } from '../src/game/data/quests.js';
import { computeStats, MAX_LEVEL } from '../src/game/systems/stats.js';
import { isInt, isPlainObject, intBetween, strBetween, MAX_BODY } from './http.js';

const TOP_KEYS = [
  'version', 'id', 'createdAt', 'updatedAt', 'playtime', 'trainerName', 'money',
  'region', 'x', 'y', 'facing', 'party', 'box', 'inventory', 'dex', 'flags',
  'quests', 'achievements', 'stats', 'defeatedTrainers', 'settings', 'rngSeed',
  'exportedAt',
];

const UNIT_KEYS = [
  'uid', 'speciesId', 'level', 'exp', 'nickname', 'hp', 'status', 'moves',
  'caughtAt', 'friendship',
];

const STAT_KEYS = ['battlesWon', 'wildWins', 'trainerWins', 'captures', 'evolutions', 'steps', 'faints'];
const STATUSES = new Set(['burn', 'poison', 'paralyze', 'freeze', 'sleep']);

function error(errors, path, message) {
  if (errors.length < 8) errors.push(`${path}: ${message}`);
}

function validateUnit(unit, path, errors) {
  if (!isPlainObject(unit)) return error(errors, path, 'must be an object');
  for (const key of Object.keys(unit)) {
    if (!UNIT_KEYS.includes(key)) return error(errors, path, `unexpected field "${key}"`);
  }
  if (!strBetween(unit.uid, 1, 64)) return error(errors, `${path}.uid`, 'invalid');
  const species = getSpecies(unit.speciesId);
  if (!species) return error(errors, `${path}.speciesId`, 'unknown species');
  if (!intBetween(unit.level, 1, MAX_LEVEL)) return error(errors, `${path}.level`, 'must be 1-100');
  if (!isInt(unit.exp) || unit.exp < 0 || unit.exp > 1_000_000_000) {
    return error(errors, `${path}.exp`, 'invalid');
  }
  const maxHp = computeStats(species, unit.level, species.ability).hp;
  if (!isInt(unit.hp) || unit.hp < 0 || unit.hp > maxHp) {
    return error(errors, `${path}.hp`, `must be 0-${maxHp}`);
  }
  if (unit.nickname !== null && unit.nickname !== undefined && !strBetween(unit.nickname, 0, 20)) {
    return error(errors, `${path}.nickname`, 'must be at most 20 characters');
  }
  if (unit.status !== null && unit.status !== undefined && !STATUSES.has(unit.status)) {
    return error(errors, `${path}.status`, 'unknown status');
  }
  if (unit.friendship !== undefined && !intBetween(unit.friendship, 0, 100)) {
    return error(errors, `${path}.friendship`, 'must be 0-100');
  }
  if (unit.caughtAt !== undefined && !isInt(unit.caughtAt)) {
    return error(errors, `${path}.caughtAt`, 'must be an integer');
  }
  if (!Array.isArray(unit.moves) || unit.moves.length > 4) {
    return error(errors, `${path}.moves`, 'must be an array of at most 4 moves');
  }
  unit.moves.forEach((move, i) => {
    if (!isPlainObject(move) || !getMove(move.id)) {
      return error(errors, `${path}.moves[${i}]`, 'unknown move');
    }
    if (move.pp !== undefined && !intBetween(move.pp, 0, 99)) {
      error(errors, `${path}.moves[${i}].pp`, 'must be 0-99');
    }
  });
  return null;
}

/**
 * @returns {{value?: object, errors?: string[]}}
 */
export function validateSave(save) {
  const errors = [];
  if (!isPlainObject(save)) return { errors: ['body: must be an object'] };

  for (const key of Object.keys(save)) {
    if (!TOP_KEYS.includes(key)) error(errors, 'body', `unexpected field "${key}"`);
  }
  if (!intBetween(save.version, 1, 10)) error(errors, 'version', 'must be 1-10');
  if (!strBetween(save.trainerName, 1, 16)) error(errors, 'trainerName', 'must be 1-16 characters');
  if (!isInt(save.money) || save.money < 0 || save.money > 9_999_999) {
    error(errors, 'money', 'must be 0-9999999');
  }
  if (!Object.prototype.hasOwnProperty.call(REGIONS, save.region)) error(errors, 'region', 'unknown region');
  for (const axis of ['x', 'y']) {
    if (!Number.isFinite(save[axis]) || save[axis] < 0 || save[axis] > 500) {
      error(errors, axis, 'must be 0-500');
    }
  }
  if (save.facing !== undefined && !['up', 'down', 'left', 'right'].includes(save.facing)) {
    error(errors, 'facing', 'invalid direction');
  }
  if (save.playtime !== undefined && (!isInt(save.playtime) || save.playtime < 0)) {
    error(errors, 'playtime', 'invalid');
  }
  if (save.rngSeed !== undefined && (!isInt(save.rngSeed) || save.rngSeed < 0)) {
    error(errors, 'rngSeed', 'invalid');
  }

  if (!Array.isArray(save.party) || save.party.length > 6) {
    error(errors, 'party', 'must be an array of at most 6');
  } else {
    save.party.forEach((unit, i) => validateUnit(unit, `party[${i}]`, errors));
  }
  if (!Array.isArray(save.box) || save.box.length > 300) {
    error(errors, 'box', 'must be an array of at most 300');
  } else {
    save.box.forEach((unit, i) => validateUnit(unit, `box[${i}]`, errors));
  }

  if (!isPlainObject(save.inventory)) {
    error(errors, 'inventory', 'must be an object');
  } else {
    const entries = Object.entries(save.inventory);
    if (entries.length > 200) error(errors, 'inventory', 'too many entries');
    for (const [itemId, qty] of entries) {
      if (!getItem(itemId)) error(errors, `inventory.${itemId}`, 'unknown item');
      else if (!intBetween(qty, 0, 9999)) error(errors, `inventory.${itemId}`, 'must be 0-9999');
    }
  }

  if (!isPlainObject(save.dex) || !isPlainObject(save.dex.seen) || !isPlainObject(save.dex.caught)) {
    error(errors, 'dex', 'must contain seen and caught maps');
  } else {
    for (const side of ['seen', 'caught']) {
      const entries = Object.entries(save.dex[side]);
      if (entries.length > Object.keys(SPECIES_BY_ID).length) error(errors, `dex.${side}`, 'too many entries');
      for (const [speciesId, count] of entries) {
        if (!SPECIES_BY_ID[speciesId]) error(errors, `dex.${side}.${speciesId}`, 'unknown species');
        else if (!intBetween(count, 0, 1_000_000)) error(errors, `dex.${side}.${speciesId}`, 'invalid count');
      }
    }
  }

  if (!isPlainObject(save.flags)) {
    error(errors, 'flags', 'must be an object');
  } else {
    const entries = Object.entries(save.flags);
    if (entries.length > 300) error(errors, 'flags', 'too many entries');
    for (const [key, value] of entries) {
      if (key.length > 64) error(errors, 'flags', 'key too long');
      if (!['boolean', 'number', 'string'].includes(typeof value)) {
        error(errors, `flags.${key}`, 'must be a primitive');
      }
    }
  }

  if (!isPlainObject(save.quests)) {
    error(errors, 'quests', 'must be an object');
  } else {
    for (const [questId, row] of Object.entries(save.quests)) {
      const quest = QUESTS[questId];
      if (!quest) {
        error(errors, `quests.${questId}`, 'unknown quest');
        continue;
      }
      if (!isPlainObject(row)) {
        error(errors, `quests.${questId}`, 'invalid');
        continue;
      }
      if (!Array.isArray(row.progress) || row.progress.length !== quest.steps.length) {
        error(errors, `quests.${questId}.progress`, 'wrong step count');
      } else if (!row.progress.every((n) => intBetween(n, 0, 1_000_000))) {
        error(errors, `quests.${questId}.progress`, 'invalid counters');
      }
      if (row.completed !== undefined && typeof row.completed !== 'boolean') {
        error(errors, `quests.${questId}.completed`, 'must be boolean');
      }
    }
  }

  if (!isPlainObject(save.achievements)) {
    error(errors, 'achievements', 'must be an object');
  } else {
    for (const [achievementId, at] of Object.entries(save.achievements)) {
      if (!ACHIEVEMENTS[achievementId]) error(errors, `achievements.${achievementId}`, 'unknown achievement');
      else if (!isInt(at)) error(errors, `achievements.${achievementId}`, 'must be a timestamp');
    }
  }

  if (!isPlainObject(save.stats)) {
    error(errors, 'stats', 'must be an object');
  } else {
    for (const [key, value] of Object.entries(save.stats)) {
      if (!STAT_KEYS.includes(key)) error(errors, `stats.${key}`, 'unexpected field');
      else if (!intBetween(value, 0, 1_000_000_000)) error(errors, `stats.${key}`, 'invalid');
    }
  }

  if (save.settings !== undefined) {
    if (!isPlainObject(save.settings)) error(errors, 'settings', 'must be an object');
    else {
      for (const [key, value] of Object.entries(save.settings)) {
        if (!['music', 'sfx', 'volume'].includes(key)) error(errors, `settings.${key}`, 'unexpected field');
        else if (key === 'volume' ? !(typeof value === 'number' && value >= 0 && value <= 1) : typeof value !== 'boolean') {
          error(errors, `settings.${key}`, 'invalid');
        }
      }
    }
  }

  if (save.defeatedTrainers !== undefined && !isPlainObject(save.defeatedTrainers)) {
    error(errors, 'defeatedTrainers', 'must be an object');
  }

  if (errors.length) return { errors };
  return { value: save };
}

export { MAX_BODY };
