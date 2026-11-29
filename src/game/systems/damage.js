/**
 * Damage, accuracy and status maths for the MonsterBit battle engine.
 * Everything takes an injected RNG so fights are reproducible in tests.
 */
import { effectiveness, effectivenessLabel } from '../data/types.js';
import { getMove } from '../data/moves.js';
import { getAbility } from '../data/abilities.js';
import { stageMultiplier, accuracyMultiplier } from './stats.js';

const CRIT_STAGES = { phys: 1, spec: 1 };

export function critChance(attacker) {
  const ability = getAbility(attacker.ability);
  return 1 / 16 + (ability?.mods?.critBonus || 0);
}

/**
 * @returns {{damage:number, crit:boolean, effectiveness:number, missed:boolean}}
 */
export function computeDamage(attacker, defender, moveId, rng) {
  const move = typeof moveId === 'string' ? getMove(moveId) : moveId;
  if (!move) return { damage: 0, crit: false, effectiveness: 1, missed: true };

  const atkAbility = getAbility(attacker.ability);
  const defAbility = getAbility(defender.ability);

  if (move.cat === 'status' || !move.power) {
    return { damage: 0, crit: false, effectiveness: 1, missed: false };
  }

  const accStage = attacker.stages?.acc || 0;
  const accuracy = Math.min(100, move.acc * accuracyMultiplier(accStage));
  if (!rng.chance(accuracy / 100)) {
    return { damage: 0, crit: false, effectiveness: 1, missed: true };
  }

  const isPhys = move.cat === 'phys';
  const attackStat = isPhys ? 'atk' : 'spa';
  const defendStat = isPhys ? 'def' : 'spd';

  let attackValue = Math.max(1, attacker.stats[attackStat]) * stageMultiplier(attacker.stages?.[attackStat] || 0);
  const defenseValue = Math.max(1, defender.stats[defendStat]) * stageMultiplier(defender.stages?.[defendStat] || 0);

  if (isPhys && attacker.status === 'burn') attackValue *= 0.75;

  const crit = rng.chance(critChance(attacker));
  const critMult = CRIT_STAGES[move.cat] && crit ? 1.5 : 1;

  const level = attacker.level || 1;
  let base = Math.floor(
    (Math.floor((2 * level) / 5 + 2) * move.power * (attackValue / defenseValue)) / 50,
  ) + 2;

  const eff = effectiveness(move.type, defender.types);
  base *= eff;

  // Same-type attack bonus.
  const stab = attacker.types.includes(move.type) ? 1.2 : 1;
  base *= stab;

  base *= critMult;
  base *= rng.float(0.85, 1.0);

  // Ability damage boosts.
  const typeBoost = atkAbility?.mods?.typeBoost?.[move.type] || 0;
  base *= 1 + typeBoost;

  if (atkAbility?.mods?.lowHpPower && attacker.hp / attacker.maxHp <= 1 / 3) {
    base *= 1 + atkAbility.mods.lowHpPower;
  }
  if (atkAbility?.id === 'predator' && defender.hp / defender.maxHp <= 0.5) base *= 1.2;

  // Ability damage reduction.
  const takenPhys = defAbility?.mods?.taken?.phys || 0;
  const takenSpec = defAbility?.mods?.taken?.spec || 0;
  const takenType = defAbility?.mods?.taken?.[move.type] || 0;
  base *= 1 + (isPhys ? takenPhys : takenSpec) + takenType;

  if (eff > 1 && defAbility?.mods?.superEffectiveGuard) {
    base *= 1 - defAbility.mods.superEffectiveGuard;
  }

  if (eff === 0) return { damage: 0, crit, effectiveness: 0, missed: false, label: effectivenessLabel(0) };

  return {
    damage: Math.max(1, Math.floor(base)),
    crit,
    effectiveness: eff,
    missed: false,
    label: effectivenessLabel(eff),
    stab: stab > 1,
  };
}

/** Chance-based status application, respecting immunities. */
export function tryStatus(defender, status, chance, rng) {
  if (!status || !rng.chance(chance)) return false;
  if (defender.status) return false;
  const ability = getAbility(defender.ability);
  if (ability?.mods?.immune?.includes(status)) return false;
  if (status === 'burn' && defender.types.includes('Fire')) return false;
  if (status === 'freeze' && defender.types.includes('Ice')) return false;
  if (status === 'poison' && (defender.types.includes('Poison') || defender.types.includes('Metal'))) return false;
  if (status === 'paralyze' && defender.types.includes('Electric')) return false;
  if (status === 'sleep' && defender.types.includes('Cosmic')) return false;
  defender.status = status;
  defender.statusTurns = status === 'sleep' ? rng.int(1, 3) : 0;
  return true;
}

export const STATUS_LABELS = {
  burn: 'burned', poison: 'poisoned', paralyze: 'paralyzed', freeze: 'frozen', sleep: 'asleep',
};

/** End-of-turn residual damage. Returns amount dealt. */
export function residualDamage(battler) {
  let amount = 0;
  if (battler.status === 'burn') amount = Math.max(1, Math.floor(battler.maxHp / 16));
  if (battler.status === 'poison') amount = Math.max(1, Math.floor(battler.maxHp / 8));
  battler.hp = Math.max(0, battler.hp - amount);
  return amount;
}
