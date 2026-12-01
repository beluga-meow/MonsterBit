/**
 * Plain-JSON snapshots of a Battle instance.
 *
 * The Worker stores authoritative battle state between turns in D1 and the
 * browser rebuilds the exact same engine object from the snapshot the server
 * returns, so there is one battle implementation for both sides. Only data
 * crosses the wire: no functions, no DOM, no Phaser.
 */
import { Battle, createUnit } from './systems/battle.js';
import { createRng } from './systems/rng.js';
import { computeStats } from './systems/stats.js';
import { getSpecies } from './data/species.js';

export const EMPTY_STAGES = Object.freeze({ atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0 });

export function serializeUnit(unit) {
  return {
    uid: unit.uid,
    speciesId: unit.speciesId,
    nickname: unit.nickname ?? null,
    level: unit.level,
    hp: unit.hp,
    maxHp: unit.maxHp,
    exp: unit.exp,
    status: unit.status ?? null,
    statusTurns: unit.statusTurns ?? 0,
    stages: { ...EMPTY_STAGES, ...(unit.stages || {}) },
    moves: (unit.moves || []).map((m) => ({ id: m.id, pp: m.pp, maxPp: m.maxPp })),
    fainted: Boolean(unit.fainted) || unit.hp <= 0,
  };
}

export function hydrateUnit(data) {
  const species = getSpecies(data.speciesId);
  if (!species) throw new Error(`Unknown species in battle snapshot: ${data.speciesId}`);
  const stats = computeStats(species, data.level, species.ability);
  const maxHp = Number.isFinite(data.maxHp) && data.maxHp > 0 ? data.maxHp : stats.hp;
  const hp = Math.max(0, Math.min(maxHp, Number.isFinite(data.hp) ? data.hp : maxHp));
  return {
    uid: data.uid,
    species,
    speciesId: species.id,
    name: data.nickname || species.name,
    nickname: data.nickname ?? null,
    level: data.level,
    types: species.types,
    ability: species.ability,
    capture: species.capture,
    stats,
    maxHp,
    hp,
    exp: Number.isFinite(data.exp) ? data.exp : 0,
    status: data.status ?? null,
    statusTurns: data.statusTurns ?? 0,
    stages: { ...EMPTY_STAGES, ...(data.stages || {}) },
    moves: (data.moves || []).map((m) => ({ id: m.id, pp: m.pp, maxPp: m.maxPp })),
    fainted: Boolean(data.fainted) || hp <= 0,
  };
}

export function serializeBattle(battle) {
  return {
    isWild: battle.isWild,
    trainerName: battle.trainerName,
    trainerSprite: battle.trainerSprite,
    turn: battle.turn,
    activePlayer: battle.activePlayer,
    activeFoe: battle.activeFoe,
    over: battle.over,
    result: battle.result,
    needsSwitch: battle.needsSwitch,
    escaped: battle.escaped,
    runAttempts: battle.runAttempts,
    inventory: { ...battle.inventory },
    playerTeam: battle.playerTeam.map(serializeUnit),
    foeTeam: battle.foeTeam.map(serializeUnit),
    caughtUid: battle.caughtUnit?.uid ?? null,
  };
}

/**
 * Rebuild a real Battle instance. `rngState` resumes the mulberry32 stream so
 * the server's sequence cannot be influenced by replaying a request.
 */
export function hydrateBattle(snapshot, rngState) {
  const playerTeam = snapshot.playerTeam.map(hydrateUnit);
  const foeTeam = snapshot.foeTeam.map(hydrateUnit);
  const battle = new Battle({
    playerTeam,
    foeTeam,
    isWild: snapshot.isWild,
    rng: createRng(rngState >>> 0),
    inventory: { ...snapshot.inventory },
    trainerName: snapshot.trainerName,
    trainerSprite: snapshot.trainerSprite,
  });
  battle.turn = snapshot.turn;
  battle.activePlayer = snapshot.activePlayer;
  battle.activeFoe = snapshot.activeFoe;
  battle.over = Boolean(snapshot.over);
  battle.result = snapshot.result ?? null;
  battle.needsSwitch = Boolean(snapshot.needsSwitch);
  battle.escaped = Boolean(snapshot.escaped);
  battle.runAttempts = snapshot.runAttempts || 0;
  battle.caughtUnit = snapshot.caughtUid
    ? foeTeam.find((unit) => unit.uid === snapshot.caughtUid) || null
    : null;
  return battle;
}

/** A unit the server can safely persist back to D1 after a battle. */
export function unitForStorage(unit) {
  return {
    uid: unit.uid,
    speciesId: unit.speciesId,
    level: unit.level,
    exp: unit.exp,
    hp: Math.max(0, Math.min(unit.maxHp, unit.hp)),
    maxHp: unit.maxHp,
    moves: (unit.moves || []).map((m) => ({ id: m.id, pp: m.pp, maxPp: m.maxPp })),
    status: unit.status ?? null,
  };
}

/** Build a battle unit for an owned row, restoring full HP (arena rule). */
export function unitFromOwned(row, species, seed) {
  const stats = computeStats(species, row.level, species.ability);
  let moves = [];
  try {
    moves = JSON.parse(row.moves || '[]');
  } catch {
    moves = [];
  }
  const unit = createUnit(species, row.level, {
    uid: row.id,
    nickname: row.nickname,
    exp: row.exp,
    hp: stats.hp,
    seed,
  });
  unit.maxHp = stats.hp;
  unit.hp = stats.hp;
  if (Array.isArray(moves) && moves.length) {
    const valid = moves.filter((m) => m && typeof m.id === 'string');
    if (valid.length) unit.moves = valid.map((m) => ({ id: m.id, pp: m.pp ?? 1, maxPp: m.maxPp ?? m.pp ?? 1 }));
  }
  return unit;
}
