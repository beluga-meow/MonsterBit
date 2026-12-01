/**
 * Authoritative-shaped turn-based battle engine.
 *
 * It is deliberately free of DOM/Phaser code: the same class can run in the
 * browser today and inside a Cloudflare Worker later. The UI only renders the
 * event stream this engine returns.
 */
import { getMove } from '../data/moves.js';
import { getItem } from '../data/items.js';
import { getAbility } from '../data/abilities.js';
import { computeStats, movesForLevel, expGain, expForLevel, levelFromExp, movesLearnedAt, MAX_LEVEL } from './stats.js';
import { computeDamage, tryStatus, residualDamage, STATUS_LABELS } from './damage.js';
import { captureChance, shakeCount } from './capture.js';
import { createRng, clamp } from './rng.js';

let unitCounter = 0;

export function createUnit(species, level, opts = {}) {
  const stats = computeStats(species, level, species.ability);
  const moves = movesForLevel(species, level).map((id) => {
    const move = getMove(id);
    return { id, pp: move.pp, maxPp: move.pp };
  });
  return {
    uid: opts.uid || `${species.id}-${opts.seed ?? ++unitCounter}`,
    species,
    speciesId: species.id,
    name: opts.nickname || species.name,
    nickname: opts.nickname || null,
    level,
    types: species.types,
    ability: species.ability,
    capture: species.capture,
    stats,
    maxHp: stats.hp,
    hp: opts.hp ?? stats.hp,
    exp: opts.exp ?? expForLevel(level),
    status: opts.status ?? null,
    statusTurns: 0,
    stages: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0 },
    moves,
    fainted: (opts.hp ?? stats.hp) <= 0,
  };
}

const STAGE_LABELS = {
  atk: 'Attack', def: 'Defense', spa: 'Sp. Atk', spd: 'Sp. Def', spe: 'Speed', acc: 'accuracy',
};

export class Battle {
  /**
   * @param {object} cfg
   * @param {Array}  cfg.playerTeam  createUnit() objects or {species, level}
   * @param {Array}  cfg.foeTeam
   * @param {boolean} cfg.isWild
   * @param {object} cfg.rng         createRng() instance
   * @param {object} cfg.inventory   itemId -> quantity (mutated on use)
   */
  constructor({ playerTeam, foeTeam, isWild = false, rng = createRng(), inventory = {}, trainerName = 'Wild Bitbeast', trainerSprite = 'wild' }) {
    this.rng = rng;
    this.isWild = isWild;
    this.inventory = inventory;
    this.trainerName = trainerName;
    this.trainerSprite = trainerSprite;
    this.playerTeam = playerTeam;
    this.foeTeam = foeTeam;
    this.activePlayer = playerTeam.findIndex((u) => !u.fainted);
    this.activeFoe = foeTeam.findIndex((u) => !u.fainted);
    this.turn = 1;
    this.over = false;
    this.result = null;
    this.needsSwitch = false;
    this.escaped = false;
    this.caughtUnit = null;
    this.runAttempts = 0;
    this.log = [];
    this.events = [];
  }

  get player() { return this.playerTeam[this.activePlayer]; }
  get foe() { return this.foeTeam[this.activeFoe]; }

  emit(event) {
    this.events.push(event);
    if (event.t === 'message') this.log.push(event.text);
    return event;
  }

  message(text) { return this.emit({ t: 'message', text }); }

  statStage(unit, stat) {
    return (unit.stats[stat] || 1) * (stat === 'spe' ? 1 : 1);
  }

  effectiveSpeed(unit) {
    let speed = unit.stats.spe;
    if (unit.status === 'paralyze') speed *= 0.5;
    const stage = unit.stages.spe || 0;
    speed *= stage >= 0 ? (2 + stage) / 2 : 2 / (2 - stage);
    return speed;
  }

  /* ------------------------------------------------------------------ turn */

  /**
   * Resolve one player action plus the opposing response.
   * @param {object} action {type:'move'|'switch'|'item'|'capture'|'run', ...}
   */
  act(action) {
    this.events = [];
    if (this.over) return this.events;
    if (this.needsSwitch && action.type !== 'switch') {
      this.message('Choose a Bitbeast to send out.');
      return this.events;
    }
    if (action.type === 'switch') {
      this.switchIn(action.index, true);
      if (!this.over && !this.needsSwitch) this.opponentTurn();
      this.finishTurn();
      return this.events;
    }

    const foeAction = this.chooseFoeAction();

    if (action.type === 'run') {
      this.attemptRun();
      if (!this.escaped && !this.over) this.opponentTurn(foeAction);
      this.finishTurn();
      return this.events;
    }

    if (action.type === 'capture') {
      this.attemptCapture(action.ballId, action.outcome);
      if (!this.caughtUnit && !this.over) this.opponentTurn(foeAction);
      this.finishTurn();
      return this.events;
    }

    if (action.type === 'item') {
      this.useItem(action.itemId, action.targetIndex ?? this.activePlayer);
      if (!this.over) this.opponentTurn(foeAction);
      this.finishTurn();
      return this.events;
    }

    // Both sides use a move: priority first, then speed.
    const playerMove = getMove(this.player.moves[action.index]?.id);
    const foeMove = getMove(this.foe.moves[foeAction.index]?.id);
    if (!playerMove || !foeMove) {
      this.message('Nothing happened.');
      return this.events;
    }
    const pPriority = playerMove.priority || 0;
    const fPriority = foeMove.priority || 0;
    let playerFirst;
    if (pPriority !== fPriority) playerFirst = pPriority > fPriority;
    else {
      const ps = this.effectiveSpeed(this.player);
      const fs = this.effectiveSpeed(this.foe);
      playerFirst = ps === fs ? this.rng.chance(0.5) : ps > fs;
    }

    const order = playerFirst
      ? [['player', action.index], ['foe', foeAction.index]]
      : [['foe', foeAction.index], ['player', action.index]];

    for (const [side, index] of order) {
      if (this.over || this.needsSwitch) break;
      const attacker = side === 'player' ? this.player : this.foe;
      const defender = side === 'player' ? this.foe : this.player;
      if (attacker.fainted || defender.fainted) continue;
      this.performMove(attacker, defender, index, side);
      this.checkFaints();
    }

    this.finishTurn();
    return this.events;
  }

  finishTurn() {
    if (this.over) return;
    for (const [side, unit] of [['player', this.player], ['foe', this.foe]]) {
      if (!unit || unit.fainted) continue;
      if (this.over) break;
      const dmg = residualDamage(unit);
      if (dmg > 0) {
        this.emit({ t: 'damage', side, amount: dmg, hp: unit.hp, maxHp: unit.maxHp });
        this.message(`${unit.name} is hurt by its ${unit.status}.`);
        if (unit.hp <= 0) { unit.fainted = true; this.emit({ t: 'faint', side, name: unit.name }); this.checkFaints(); }
      }
      const ability = getAbility(unit.ability);
      if (ability?.mods?.regen && unit.hp > 0 && unit.hp < unit.maxHp) {
        const heal = Math.max(1, Math.floor(unit.maxHp * ability.mods.regen));
        unit.hp = Math.min(unit.maxHp, unit.hp + heal);
        this.emit({ t: 'heal', side, amount: heal, hp: unit.hp, maxHp: unit.maxHp });
      }
    }
    if (!this.over) this.turn += 1;
  }

  /* ---------------------------------------------------------------- moves */

  performMove(attacker, defender, index, side) {
    const slot = attacker.moves[index];
    if (!slot) return;
    const move = getMove(slot.id);

    // Pre-move status checks.
    if (attacker.status === 'sleep') {
      if (attacker.statusTurns > 0) {
        attacker.statusTurns -= 1;
        this.message(`${attacker.name} is fast asleep.`);
        this.emit({ t: 'skip', side });
        return;
      }
      attacker.status = null;
      this.message(`${attacker.name} woke up!`);
    }
    if (attacker.status === 'freeze') {
      if (this.rng.chance(0.2)) {
        attacker.status = null;
        this.message(`${attacker.name} thawed out!`);
      } else {
        this.message(`${attacker.name} is frozen solid!`);
        this.emit({ t: 'skip', side });
        return;
      }
    }
    if (attacker.status === 'paralyze' && this.rng.chance(0.25)) {
      this.message(`${attacker.name} is paralysed and can't move!`);
      this.emit({ t: 'skip', side });
      return;
    }

    if (slot.pp <= 0) {
      this.message(`${attacker.name} has no power left for ${move.name}!`);
      return;
    }
    slot.pp -= 1;

    this.message(`${attacker.name} used ${move.name}!`);
    this.emit({ t: 'move', side, move: move.id, name: move.name, type: move.type, category: move.cat });

    if (move.cat === 'status') {
      this.applyMoveEffects(attacker, defender, move, side, 0);
      return;
    }

    const hits = Math.max(1, move.hits || 1) + (getAbility(attacker.ability)?.id === 'swarm_instinct' && move.hits ? 1 : 0);
    let totalDamage = 0;
    let lastResult = null;

    for (let i = 0; i < hits; i++) {
      if (defender.fainted) break;
      const result = computeDamage(attacker, defender, move, this.rng);
      lastResult = result;
      if (result.missed) {
        this.message(`${attacker.name}'s attack missed!`);
        break;
      }
      if (result.damage > 0) {
        defender.hp = Math.max(0, defender.hp - result.damage);
        totalDamage += result.damage;
        this.emit({
          t: 'damage', side: side === 'player' ? 'foe' : 'player',
          amount: result.damage, crit: result.crit, effectiveness: result.effectiveness,
          hp: defender.hp, maxHp: defender.maxHp,
        });
        if (result.crit) this.message('A critical hit!');
        if (result.label) this.message(result.label);
      }
      if (defender.hp <= 0) break;
    }

    if (totalDamage === 0 && lastResult?.missed) return;
    if (lastResult?.effectiveness === 0) this.message(`It has no effect on ${defender.name}…`);

    this.applyMoveEffects(attacker, defender, move, side, totalDamage);

    if (move.recoil && totalDamage > 0) {
      const recoil = Math.max(1, Math.floor(totalDamage * move.recoil));
      attacker.hp = Math.max(0, attacker.hp - recoil);
      this.emit({ t: 'damage', side, amount: recoil, hp: attacker.hp, maxHp: attacker.maxHp });
      this.message(`${attacker.name} is hurt by the recoil!`);
    }
    if (move.drain && totalDamage > 0) {
      const heal = Math.max(1, Math.floor(totalDamage * move.drain));
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
      this.emit({ t: 'heal', side, amount: heal, hp: attacker.hp, maxHp: attacker.maxHp });
      this.message(`${attacker.name} drained health!`);
    }

    // Contact abilities.
    const contactStatus = getAbility(defender.ability)?.mods?.contactStatus;
    if (contactStatus && !attacker.fainted && this.rng.chance(0.3)) {
      const applied = tryStatus(attacker, contactStatus, 1, this.rng);
      if (applied) {
        this.message(`${attacker.name} is ${STATUS_LABELS[contactStatus]} by ${defender.name}!`);
        this.emit({ t: 'status', side, status: contactStatus });
      }
    }
  }

  applyMoveEffects(attacker, defender, move, side, damage) {
    if (move.heal) {
      const heal = Math.max(1, Math.floor(attacker.maxHp * move.heal));
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
      this.emit({ t: 'heal', side, amount: heal, hp: attacker.hp, maxHp: attacker.maxHp });
      this.message(`${attacker.name} restored health.`);
    }
    const effect = move.effect;
    if (!effect) return;

    if (effect.status) {
      const target = effect.target === 'self' ? attacker : defender;
      const targetSide = effect.target === 'self' ? side : (side === 'player' ? 'foe' : 'player');
      const abilityBoost = getAbility(attacker.ability)?.mods?.statusBoost?.[effect.status] || 0;
      const chance = clamp((effect.chance ?? 1) + abilityBoost, 0, 1);
      if (tryStatus(target, effect.status, chance, this.rng)) {
        this.message(`${target.name} is ${STATUS_LABELS[effect.status]}!`);
        this.emit({ t: 'status', side: targetSide, status: effect.status });
      }
    }

    if (effect.stat) {
      const target = effect.target === 'self' ? attacker : defender;
      const targetSide = effect.target === 'self' ? side : (side === 'player' ? 'foe' : 'player');
      const chance = effect.chance ?? 1;
      if (!this.rng.chance(chance)) return;
      const before = target.stages[effect.stat] || 0;
      const after = clamp(before + effect.stages, -6, 6);
      target.stages[effect.stat] = after;
      if (after === before) {
        this.message(`${target.name}'s ${STAGE_LABELS[effect.stat]} can't go any ${effect.stages > 0 ? 'higher' : 'lower'}!`);
        return;
      }
      const word = Math.abs(effect.stages) >= 2 ? (effect.stages > 0 ? 'sharply rose' : 'sharply fell') : (effect.stages > 0 ? 'rose' : 'fell');
      this.message(`${target.name}'s ${STAGE_LABELS[effect.stat]} ${word}!`);
      this.emit({ t: 'stat', side: targetSide, stat: effect.stat, stages: effect.stages });
    }
  }

  /* ------------------------------------------------------------------- foe */

  chooseFoeAction() {
    const foe = this.foe;
    if (!foe || foe.fainted) return { type: 'move', index: 0 };
    const usable = foe.moves.map((slot, index) => ({ slot, index })).filter(({ slot }) => slot.pp > 0);
    if (!usable.length) return { type: 'move', index: 0 };

    // Basic tactical AI: score damaging moves by expected damage, occasionally set up.
    let best = usable[0];
    let bestScore = -1;
    for (const option of usable) {
      const move = getMove(option.slot.id);
      if (!move) continue;
      let score = 0;
      if (move.cat === 'status') {
        const healthy = foe.hp / foe.maxHp > 0.6;
        score = healthy ? 28 + this.rng.float(0, 12) : 6;
        if (move.heal && foe.hp / foe.maxHp < 0.45) score = 90;
      } else {
        const result = computeDamage(foe, this.player, move, createRng(this.rng.int(1, 1e9)));
        score = result.damage * (result.effectiveness || 1);
        if (this.player.hp - result.damage <= 0) score += 120;
        score += this.rng.float(0, 8);
      }
      if (score > bestScore) { bestScore = score; best = option; }
    }
    return { type: 'move', index: best.index };
  }

  opponentTurn(action = this.chooseFoeAction()) {
    const foe = this.foe;
    const player = this.player;
    if (!foe || foe.fainted || !player || player.fainted || this.over) return;
    this.performMove(foe, player, action.index, 'foe');
    this.checkFaints();
  }

  /* --------------------------------------------------------------- actions */

  switchIn(index, voluntary = false) {
    const unit = this.playerTeam[index];
    if (!unit || unit.fainted || index === this.activePlayer) return false;
    this.activePlayer = index;
    this.needsSwitch = false;
    this.emit({ t: 'switch', side: 'player', name: unit.name, index });
    if (voluntary) this.message(`Go, ${unit.name}!`);
    else this.message(`${unit.name}, I choose you!`);
    return true;
  }

  useItem(itemId, targetIndex) {
    const item = getItem(itemId);
    if (!item) return false;
    if (this.inventory[itemId] != null) {
      if (this.inventory[itemId] <= 0) { this.message('None left!'); return false; }
      this.inventory[itemId] -= 1;
    }
    const target = this.playerTeam[targetIndex];
    if (!target) return false;

    if (item.kind === 'heal') {
      if (item.cure) {
        if (target.status !== item.cure) { this.message('It would have no effect.'); return false; }
        target.status = null;
        target.statusTurns = 0;
        this.message(`${target.name} recovered!`);
        this.emit({ t: 'status', side: 'player', status: null, index: targetIndex });
        return true;
      }
      if (target.fainted) { this.message('It would have no effect.'); return false; }
      const heal = item.full ? target.maxHp : item.heal;
      const before = target.hp;
      target.hp = Math.min(target.maxHp, target.hp + heal);
      if (item.full) { target.status = null; target.statusTurns = 0; }
      this.emit({ t: 'heal', side: 'player', amount: target.hp - before, hp: target.hp, maxHp: target.maxHp, index: targetIndex });
      this.message(`${target.name} recovered ${target.hp - before} HP.`);
      return true;
    }
    if (item.kind === 'revive') {
      if (!target.fainted) { this.message('It would have no effect.'); return false; }
      target.fainted = false;
      target.hp = Math.max(1, Math.floor(target.maxHp * item.revive));
      this.emit({ t: 'heal', side: 'player', amount: target.hp, hp: target.hp, maxHp: target.maxHp, index: targetIndex });
      this.message(`${target.name} was revived!`);
      return true;
    }
    if (item.kind === 'battle' && item.stages) {
      const stage = item.stages.stat;
      target.stages[stage] = clamp((target.stages[stage] || 0) + item.stages.stages, -6, 6);
      this.message(`${target.name}'s ${STAGE_LABELS[stage]} rose!`);
      this.emit({ t: 'stat', side: 'player', stat: stage, stages: item.stages.stages, index: targetIndex });
      return true;
    }
    return false;
  }

  /**
   * @param {string} ballId
   * @param {object} [outcome] server-decided {chance, caught, shakes}. When the
   *   Cloudflare API answers it is the authority; without it the local roll
   *   below keeps the game playable offline.
   */
  attemptCapture(ballId, outcome = null) {
    if (!this.isWild) { this.message("You can't capture another trainer's partner!"); return false; }
    const item = getItem(ballId);
    if (!item || item.kind !== 'capture') { this.message('That is not a capture device.'); return false; }
    if (this.inventory[ballId] != null) {
      if (this.inventory[ballId] <= 0) { this.message('None left!'); return false; }
      this.inventory[ballId] -= 1;
    }
    this.message(`You threw a ${item.name}!`);
    const serverRoll = outcome && Number.isFinite(outcome.chance) && typeof outcome.caught === 'boolean'
      ? outcome
      : null;
    const chance = serverRoll ? serverRoll.chance : captureChance(this.foe, { ballId, turn: this.turn });
    const { caught, shakes } = serverRoll
      ? { caught: serverRoll.caught, shakes: Math.max(0, Math.min(4, serverRoll.shakes ?? (serverRoll.caught ? 4 : 0))) }
      : shakeCount(chance, this.rng);
    this.emit({ t: 'capture_attempt', ball: ballId, chance, shakes, caught });
    for (let i = 0; i < shakes; i++) this.emit({ t: 'capture_shake', count: i + 1 });
    if (caught) {
      this.message(`${this.foe.name} was captured!`);
      this.caughtUnit = this.foe;
      this.over = true;
      this.result = 'caught';
      this.emit({ t: 'end', result: 'caught' });
      return true;
    }
    this.message(`Oh no! ${this.foe.name} broke free!`);
    return false;
  }

  attemptRun() {
    if (!this.isWild) { this.message("There's no running from a trainer battle!"); return; }
    this.runAttempts += 1;
    const ps = this.effectiveSpeed(this.player);
    const fs = this.effectiveSpeed(this.foe);
    const chance = clamp(0.35 + (ps - fs) / 150 + this.runAttempts * 0.15, 0.15, 0.95);
    if (this.rng.chance(chance)) {
      this.escaped = true;
      this.over = true;
      this.result = 'escaped';
      this.message('You got away safely!');
      this.emit({ t: 'end', result: 'escaped' });
      return true;
    }
    this.message("You couldn't get away!");
    return false;
  }

  /* ------------------------------------------------------- faint / rewards */

  checkFaints() {
    if (this.player.hp <= 0) this.player.fainted = true;
    if (this.foe.hp <= 0) this.foe.fainted = true;
    if (this.foe.fainted && !this.over) this.onFoeFaint();
    if (this.player.fainted && !this.over) this.onPlayerFaint();
  }

  onFoeFaint() {
    this.emit({ t: 'faint', side: 'foe', name: this.foe.name });
    this.message(`${this.foe.name} fainted!`);
    this.awardExp(this.foe);
    const next = this.foeTeam.findIndex((u) => !u.fainted);
    if (next === -1) {
      this.over = true;
      this.result = 'victory';
      this.emit({ t: 'end', result: 'victory' });
    } else {
      this.activeFoe = next;
      this.emit({ t: 'foe_sendout', name: this.foeTeam[next].name, index: next });
      this.message(`${this.trainerName} sent out ${this.foeTeam[next].name}!`);
    }
  }

  onPlayerFaint() {
    this.emit({ t: 'faint', side: 'player', name: this.player.name });
    this.message(`${this.player.name} fainted!`);
    const next = this.playerTeam.findIndex((u) => !u.fainted);
    if (next === -1) {
      this.over = true;
      this.result = 'defeat';
      this.emit({ t: 'end', result: 'defeat' });
    } else {
      this.needsSwitch = true;
      this.emit({ t: 'needs_switch' });
      this.message('Choose your next Bitbeast.');
    }
  }

  awardExp(defeated) {
    const living = this.playerTeam.filter((u) => !u.fainted);
    const amount = expGain(defeated.species, defeated.level, !this.isWild);
    for (const unit of living) {
      const share = unit === this.player ? amount : Math.max(1, Math.floor(amount * 0.35));
      if (unit.level >= MAX_LEVEL) continue;
      unit.exp += share;
      this.emit({ t: 'exp', side: 'player', uid: unit.uid, amount: share, exp: unit.exp });
      const newLevel = Math.min(MAX_LEVEL, Math.max(unit.level, levelFromExp(unit.exp)));
      while (unit.level < newLevel) {
        unit.level += 1;
        const oldMax = unit.maxHp;
        const fresh = computeStats(unit.species, unit.level, unit.ability);
        unit.stats = fresh;
        unit.maxHp = fresh.hp;
        unit.hp = Math.min(unit.maxHp, unit.hp + (unit.maxHp - oldMax));
        const learned = movesLearnedAt(unit.species, unit.level);
        for (const moveId of learned) {
          const move = getMove(moveId);
          if (!unit.moves.some((m) => m.id === moveId) && unit.moves.length < 4) {
            unit.moves.push({ id: moveId, pp: move.pp, maxPp: move.pp });
          } else if (unit.moves.length >= 4) {
            unit.moves.shift();
            unit.moves.push({ id: moveId, pp: move.pp, maxPp: move.pp });
          }
        }
        this.emit({ t: 'levelup', side: 'player', uid: unit.uid, level: unit.level, learned, name: unit.name });
        this.message(`${unit.name} grew to level ${unit.level}!`);
        for (const moveId of learned) this.message(`${unit.name} learned ${getMove(moveId).name}!`);
      }
    }
  }
}

export { createRng };
