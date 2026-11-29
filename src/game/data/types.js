/**
 * MonsterBit elemental system.
 *
 * Every damage relationship lives here so balance can be tuned in one place.
 * Missing pairs default to 1x. Effectiveness is a multiplier on damage.
 */

export const TYPES = [
  'Fire', 'Water', 'Grass', 'Electric', 'Earth', 'Ice', 'Wind', 'Dark',
  'Light', 'Metal', 'Crystal', 'Poison', 'Psychic', 'Dragon', 'Cosmic',
];

/** attacker -> defender -> multiplier */
export const TYPE_CHART = {
  Fire: { Grass: 2, Ice: 2, Metal: 2, Crystal: 2, Water: 0.5, Fire: 0.5, Earth: 0.5, Dragon: 0.5 },
  Water: { Fire: 2, Earth: 2, Crystal: 2, Metal: 0.5, Water: 0.5, Grass: 0.5, Ice: 0.5, Dragon: 0.5 },
  Grass: { Water: 2, Earth: 2, Crystal: 0.5, Fire: 0.5, Grass: 0.5, Poison: 0.5, Wind: 0.5, Metal: 0.5, Dragon: 0.5 },
  Electric: { Water: 2, Wind: 2, Metal: 2, Earth: 0, Grass: 0.5, Electric: 0.5, Crystal: 0.5, Dragon: 0.5 },
  Earth: { Fire: 2, Electric: 2, Metal: 2, Poison: 2, Wind: 2, Grass: 0.5, Crystal: 0.5 },
  Ice: { Grass: 2, Earth: 2, Wind: 2, Dragon: 2, Water: 0.5, Ice: 0.5, Fire: 0.5, Metal: 0.5 },
  Wind: { Grass: 2, Poison: 2, Dark: 0.5, Ice: 0.5, Metal: 0.5, Electric: 0.5, Wind: 0.5, Crystal: 0.5 },
  Dark: { Psychic: 2, Light: 2, Cosmic: 2, Dark: 0.5, Metal: 0.5, Poison: 0.5 },
  Light: { Dark: 2, Poison: 2, Psychic: 0.5, Crystal: 2, Light: 0.5, Metal: 0.5 },
  Metal: { Ice: 2, Crystal: 2, Earth: 2, Fire: 0.5, Electric: 0.5, Metal: 0.5, Water: 0.5 },
  Crystal: { Ice: 2, Metal: 2, Poison: 2, Fire: 0.5, Crystal: 0.5, Earth: 0.5, Water: 0.5 },
  Poison: { Grass: 2, Water: 2, Metal: 2, Crystal: 2, Poison: 0.5, Earth: 0.5, Dark: 0.5 },
  Psychic: { Poison: 2, Light: 2, Psychic: 0.5, Dark: 0, Metal: 0.5 },
  Dragon: { Dragon: 2, Light: 2, Fire: 0.5, Water: 0.5, Grass: 0.5, Ice: 0.5, Metal: 0.5, Cosmic: 0.5 },
  Cosmic: { Dark: 2, Psychic: 2, Dragon: 2, Light: 2, Cosmic: 0.5, Crystal: 0.5, Metal: 0.5 },
};

/** Canonical shorthand used by the battle log, dex filters and sprites. */
export const TYPE_META = {
  Fire: { color: '#f2703a', soft: '#4a1f16', icon: 'F' },
  Water: { color: '#48a9e6', soft: '#122f45', icon: 'W' },
  Grass: { color: '#5fc46a', soft: '#15321c', icon: 'G' },
  Electric: { color: '#f5d547', soft: '#40350d', icon: 'E' },
  Earth: { color: '#c08a4f', soft: '#3a2814', icon: 'R' },
  Ice: { color: '#8fe3ef', soft: '#16383d', icon: 'I' },
  Wind: { color: '#9be3c1', soft: '#16392c', icon: 'V' },
  Dark: { color: '#8a7bb8', soft: '#221b33', icon: 'D' },
  Light: { color: '#ffe9a3', soft: '#403720', icon: 'L' },
  Metal: { color: '#a8b6c6', soft: '#242c35', icon: 'M' },
  Crystal: { color: '#c39bf0', soft: '#2d2040', icon: 'C' },
  Poison: { color: '#b06bd3', soft: '#301a3a', icon: 'P' },
  Psychic: { color: '#f78bb8', soft: '#3d1c2a', icon: 'Y' },
  Dragon: { color: '#7f7cf0', soft: '#20203f', icon: 'N' },
  Cosmic: { color: '#f0a6ff', soft: '#2f1a3a', icon: 'O' },
};

const NONE = Object.freeze({});

/** Single-type multiplier for one attacker type against one defender type. */
export function typeMultiplier(attackType, defendType) {
  if (!TYPES.includes(attackType) || !TYPES.includes(defendType)) return 1;
  return (TYPE_CHART[attackType] || NONE)[defendType] ?? 1;
}

/** Combined multiplier against a (possibly dual-typed) defender. */
export function effectiveness(attackType, defenderTypes = []) {
  return defenderTypes.reduce((total, t) => total * typeMultiplier(attackType, t), 1);
}

export function effectivenessLabel(mult) {
  if (mult === 0) return 'No effect';
  if (mult >= 4) return 'Devastating!';
  if (mult > 1) return 'Super effective!';
  if (mult < 1 && mult > 0) return 'Not very effective…';
  return '';
}

/** Elements a given element is strong against (used by the dex UI). */
export function strengthsOf(type) {
  return TYPES.filter((t) => typeMultiplier(type, t) > 1);
}

export function weaknessesOf(type) {
  return TYPES.filter((t) => typeMultiplier(t, type) > 1);
}
