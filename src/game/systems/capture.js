/**
 * Capture probability. `captureRate` comes from the species (255 = trivial,
 * 3 = near-impossible). The result is a 0..1 chance and is also the single
 * source of truth for the future server-authoritative endpoint.
 */
import { ITEMS } from '../data/items.js';
import { getAbility } from '../data/abilities.js';
import { clamp } from './rng.js';

export const STATUS_CAPTURE_BONUS = {
  sleep: 1.6, freeze: 1.6, paralyze: 1.35, burn: 1.25, poison: 1.25,
};

/**
 * @param {object} target  battle unit (species, hp, maxHp, status, level)
 * @param {object} opts    { ballId, turn, isWater, types }
 */
export function captureChance(target, { ballId = 'capture_orb', turn = 1, dexSeen = false } = {}) {
  const ball = ITEMS[ballId] || ITEMS.capture_orb;
  const hpRatio = clamp(target.hp / target.maxHp, 0, 1);
  const weakened = 1 - hpRatio * 0.72; // full HP still capturable
  const rarityFactor = clamp(target.capture / 255, 0.015, 1);
  const statusBonus = STATUS_CAPTURE_BONUS[target.status] || 1;
  const ballBonus = ball.ball || 1;

  // Fast targets are easier for a Swift Ball, Electric/Wind for a Storm Ball,
  // sleeping targets for a Dream Ball, and so on.
  let specialty = 1;
  if (ballId === 'swift_ball' && target.stats.spe >= 90) specialty = 1.25;
  if (ballId === 'focus_ball' && target.stats.def >= 90) specialty = 1.25;
  if (ballId === 'storm_ball' && target.types.some((t) => t === 'Electric' || t === 'Wind')) specialty = 1.35;
  if (ballId === 'dream_ball' && target.status === 'sleep') specialty = 1.6;
  if (ballId === 'harmony_ball' && turn >= 4) specialty = 1.2;

  const abilityBonus = getAbility(target.ability)?.mods?.captureResist ? 0.9 : 1;
  const turnBonus = 1 + Math.min(turn, 8) * 0.02;
  const dexBonus = dexSeen ? 1.05 : 1;

  const raw = weakened * rarityFactor * statusBonus * ballBonus * specialty * turnBonus * abilityBonus * dexBonus;
  return clamp(raw, 0.01, 0.97);
}

/** Number of shakes (0-4) for flavour. 4 shakes = caught. */
export function shakeCount(chance, rng) {
  if (!rng.chance(chance)) {
    const shakes = Math.min(3, Math.floor(rng.next() * 3));
    return { caught: false, shakes };
  }
  return { caught: true, shakes: 4 };
}

export function captureLabel(chance) {
  if (chance >= 0.85) return 'Excellent';
  if (chance >= 0.6) return 'Good';
  if (chance >= 0.35) return 'Fair';
  if (chance >= 0.15) return 'Low';
  return 'Very low';
}
