/**
 * Stat, level and experience maths. Pure functions shared by the battle engine,
 * the party UI and (later) the authoritative server.
 */
import { getAbility } from '../data/abilities.js';

export const STAT_KEYS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
export const MAX_LEVEL = 100;

export const STAT_NAMES = {
  hp: 'HP', atk: 'Attack', def: 'Defense', spa: 'Sp. Atk', spd: 'Sp. Def', spe: 'Speed',
};

/** NATO-style battle stage multipliers (-6..+6). */
export function stageMultiplier(stage = 0) {
  const s = Math.max(-6, Math.min(6, stage));
  return s >= 0 ? (2 + s) / 2 : 2 / (2 - s);
}

export function accuracyMultiplier(stage = 0) {
  const s = Math.max(-6, Math.min(6, stage));
  return s >= 0 ? (3 + s) / 3 : 3 / (3 - s);
}

/**
 * Compute battle stats for a species at a level. Ability `statBoost` entries
 * are applied here so every consumer sees the same numbers.
 */
export function computeStats(species, level, abilityId = species.ability) {
  const lvl = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  const ability = getAbility(abilityId);
  const boost = ability?.mods?.statBoost || {};
  const stats = {};
  for (const key of STAT_KEYS) {
    const base = species.base[key];
    const raw = key === 'hp'
      ? Math.floor((base * 2 * lvl) / 100) + lvl + 10
      : Math.floor((base * 2 * lvl) / 100) + 5;
    stats[key] = Math.max(1, Math.floor(raw * (1 + (boost[key] || 0))));
  }
  return stats;
}

export const baseTotal = (species) => STAT_KEYS.reduce((sum, k) => sum + species.base[k], 0);

/** Total EXP required to reach `level` from 1. */
export const expForLevel = (level) => Math.max(0, level - 1) ** 3;

/** Highest level whose EXP requirement is met. */
export function levelFromExp(exp) {
  if (exp <= 0) return 1;
  return Math.min(MAX_LEVEL, Math.floor(Math.cbrt(exp)) + 1);
}

export function expToNextLevel(level, exp) {
  if (level >= MAX_LEVEL) return 0;
  return Math.max(0, expForLevel(level + 1) - exp);
}

/** EXP awarded for defeating a Bitbeast. */
export function expGain(defeatedSpecies, level, isTrainer = false) {
  const base = Math.floor((baseTotal(defeatedSpecies) * level) / 22);
  return Math.max(1, Math.round(base * (isTrainer ? 1.5 : 1)));
}

export const MAX_MOVES = 4;

/** The four most recent moves a species knows at a level. */
export function movesForLevel(species, level) {
  const known = species.learn
    .filter(([lvl]) => lvl <= level)
    .map(([, moveId]) => moveId);
  return [...new Set(known)].slice(-MAX_MOVES);
}

/** Any move learned strictly after the current level, for level-up messages. */
export function movesLearnedAt(species, level) {
  return species.learn.filter(([lvl]) => lvl === level).map(([, id]) => id);
}

/** Evolution target for a level, or null. */
export function evolutionAt(species, level) {
  if (!species.evolve) return null;
  return level >= species.evolve.level ? species.evolve.into : null;
}

export const hpFraction = (battler) => (battler.maxHp ? battler.hp / battler.maxHp : 0);
