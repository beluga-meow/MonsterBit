/**
 * Server-authoritative battles.
 *
 * The pure engine in src/game/systems/battle.js runs unchanged inside the
 * Worker. D1 stores the whole battle snapshot between turns plus the PRNG
 * position, so the server owns HP, damage, items, capture rolls, EXP and
 * rewards. Every consumed turn is logged with UNIQUE(battle_id, turn), which
 * rejects replayed or branched requests.
 */
import { Battle } from '../src/game/systems/battle.js';
import { captureChance } from '../src/game/systems/capture.js';
import { createRng } from '../src/game/systems/rng.js';
import { computeStats, movesForLevel } from '../src/game/systems/stats.js';
import { getMove } from '../src/game/data/moves.js';
import { getItem } from '../src/game/data/items.js';
import { REGIONS } from '../src/game/data/regions.js';
import {
  serializeBattle, hydrateBattle, unitFromOwned, unitForStorage,
} from '../src/game/battleSnapshot.js';
import {
  fail, json, isInt, isPlainObject, intBetween, onlyKeys, strBetween,
} from './http.js';
import { randomId, randomSeed } from './auth.js';
import { loadSpecies, readInventory } from './data.js';
import { advanceQuestProgress } from './quests.js';

const ACTION_TYPES = ['move', 'switch', 'item', 'run', 'capture'];
const PUBLIC_UNIT_KEYS = [
  'uid', 'speciesId', 'nickname', 'level', 'hp', 'maxHp', 'exp', 'status',
  'statusTurns', 'stages', 'moves', 'fainted',
];

function viewBattle(row) {
  const snapshot = JSON.parse(row.state);
  return {
    battleId: row.id,
    kind: row.kind,
    isWild: Boolean(row.is_wild),
    turn: row.turn,
    over: row.status !== 'active',
    result: row.status === 'active' ? null : row.status,
    snapshot: {
      ...snapshot,
      playerTeam: snapshot.playerTeam.map((u) => Object.fromEntries(
        PUBLIC_UNIT_KEYS.map((key) => [key, u[key]]),
      )),
      foeTeam: snapshot.foeTeam.map((u) => Object.fromEntries(
        PUBLIC_UNIT_KEYS.map((key) => [key, u[key]]),
      )),
    },
  };
}

async function loadPartyRows(env, playerId) {
  const rows = await env.DB.prepare(
    `select * from owned_bitbeasts where player_id = ? and party_slot is not null
      order by party_slot asc`,
  ).bind(playerId).all();
  return rows.results || [];
}

async function buildPlayerTeam(env, playerId) {
  const rows = await loadPartyRows(env, playerId);
  const team = [];
  for (const row of rows) {
    const species = await loadSpecies(env, row.species_id);
    if (!species) continue;
    team.push(unitFromOwned(row, species, randomSeed()));
  }
  return team;
}

function randomLevelEntry(region) {
  const table = region.encounters || [];
  if (!table.length) return null;
  const rng = createRng(randomSeed());
  const total = table.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = rng.next() * total;
  for (const entry of table) {
    roll -= entry.weight;
    if (roll <= 0) return { speciesId: entry.species, level: rng.int(entry.min, entry.max) };
  }
  const last = table[table.length - 1];
  return { speciesId: last.species, level: rng.int(last.min, last.max) };
}

async function buildFoeTeam(env, entries) {
  const team = [];
  for (const entry of entries) {
    const species = await loadSpecies(env, entry.speciesId);
    if (!species) throw new Error(`Foe species ${entry.speciesId} is not seeded`);
    const unit = unitFromOwned({
      id: `foe_${species.id}_${randomSeed()}`,
      species_id: species.id,
      nickname: null,
      level: entry.level,
      exp: 0,
      moves: '[]',
    }, species, randomSeed());
    team.push(unit);
  }
  return team;
}

/** POST /api/battle/start */
export async function startBattle(env, player, body) {
  const unknown = onlyKeys(body, ['regionId', 'trainerId']);
  if (unknown) return fail(400, 'UNKNOWN_FIELD', unknown);

  if (!strBetween(body.regionId, 2, 32) || !REGIONS[body.regionId]) {
    return fail(400, 'BAD_REGION', 'Unknown region');
  }
  const region = REGIONS[body.regionId];

  const active = await env.DB.prepare(
    "select id from battle_records where player_id = ? and status = 'active'",
  ).bind(player.id).first();
  if (active) {
    return fail(409, 'ACTIVE_BATTLE', 'Finish the current battle first', { battleId: active.id });
  }

  const playerTeam = await buildPlayerTeam(env, player.id);
  if (!playerTeam.length) return fail(409, 'NO_PARTY', 'You have no Bitbeasts on your server team');

  let foeEntries;
  let kind = 'wild';
  let trainer = null;
  let trainerName = 'Wild Bitbeast';
  if (body.trainerId !== undefined) {
    if (!strBetween(body.trainerId, 2, 48)) return fail(400, 'BAD_TRAINER', 'Invalid trainer id');
    trainer = (region.npcs || []).find((npc) => npc.role === 'trainer' && npc.id === body.trainerId);
    if (!trainer) return fail(404, 'UNKNOWN_TRAINER', 'That trainer is not in this region');
    kind = 'trainer';
    trainerName = trainer.name;
    foeEntries = trainer.team.map((entry) => ({
      speciesId: entry.speciesId || entry.species,
      level: entry.level,
    }));
  } else {
    const encounter = randomLevelEntry(region);
    if (!encounter) return fail(400, 'NO_ENCOUNTERS', 'This region has no wild encounters');
    foeEntries = [encounter];
  }

  const foeTeam = await buildFoeTeam(env, foeEntries);
  const seed = randomSeed();
  const battle = new Battle({
    playerTeam,
    foeTeam,
    isWild: kind === 'wild',
    rng: createRng(seed),
    inventory: {},
    trainerName,
  });
  const snapshot = serializeBattle(battle);
  const id = randomId('bt_');
  const now = new Date().toISOString();

  try {
    await env.DB.prepare(
      `insert into battle_records
       (id, player_id, kind, region_id, trainer_id, is_wild, status, turn, seed, rng_state,
        state, foe_species, reward_money, reward_xp, rewards_granted, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, 'active', 1, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
    ).bind(
      id, player.id, kind, region.id, trainer?.id ?? null, kind === 'wild' ? 1 : 0,
      seed, battle.rng.state, JSON.stringify(snapshot),
      kind === 'wild' ? foeEntries[0].speciesId : null,
      kind === 'trainer' ? Math.max(0, Math.min(20_000, trainer.reward || 0)) : 0,
      now, now,
    ).run();
  } catch (error) {
    console.error('battle start failed', error?.message);
    return fail(500, 'WRITE_FAILED', 'Could not start the battle');
  }

  return json({
    battleId: id,
    kind,
    isWild: kind === 'wild',
    turn: 1,
    over: false,
    result: null,
    snapshot,
    events: [{
      t: 'message',
      text: kind === 'wild'
        ? `A wild ${foeTeam[0].name} appeared!`
        : `${trainerName} challenges you!`,
    }],
  }, 201);
}

function normalizeAction(action, battle) {
  if (!isPlainObject(action)) return { error: 'Action must be an object' };
  if (!strBetween(action.type, 3, 12) || !ACTION_TYPES.includes(action.type)) {
    return { error: 'Unknown action type' };
  }
  if (action.type === 'move') {
    const unknown = onlyKeys(action, ['type', 'index']);
    if (unknown) return { error: unknown };
    if (!intBetween(action.index, 0, 3)) return { error: 'Move index must be 0-3' };
    if (!battle.player.moves[action.index]) return { error: 'That move slot is empty' };
    return { action: { type: 'move', index: action.index } };
  }
  if (action.type === 'switch') {
    const unknown = onlyKeys(action, ['type', 'index']);
    if (unknown) return { error: unknown };
    if (!intBetween(action.index, 0, 5)) return { error: 'Party index must be 0-5' };
    const target = battle.playerTeam[action.index];
    if (!target || target.fainted) return { error: 'That Bitbeast cannot battle' };
    return { action: { type: 'switch', index: action.index } };
  }
  if (action.type === 'item') {
    const unknown = onlyKeys(action, ['type', 'itemId', 'targetIndex']);
    if (unknown) return { error: unknown };
    const item = getItem(action.itemId);
    if (!item) return { error: 'Unknown item' };
    if (!intBetween(action.targetIndex ?? battle.activePlayer, 0, 5)) {
      return { error: 'Target index must be 0-5' };
    }
    return {
      action: {
        type: 'item',
        itemId: action.itemId,
        targetIndex: action.targetIndex ?? battle.activePlayer,
      },
    };
  }
  if (action.type === 'run') {
    const unknown = onlyKeys(action, ['type']);
    if (unknown) return { error: unknown };
    if (!battle.isWild) return { error: 'You cannot run from a trainer battle' };
    return { action: { type: 'run' } };
  }
  // capture
  const unknown = onlyKeys(action, ['type', 'ballId']);
  if (unknown) return { error: unknown };
  const ball = getItem(action.ballId);
  if (!ball || ball.kind !== 'capture') return { error: 'Unknown capture device' };
  return { action: { type: 'capture', ballId: action.ballId } };
}

function rollOutcome(battle, ballId) {
  const chance = captureChance(battle.foe, { ballId, turn: battle.turn });
  const buf = new Uint32Array(2);
  crypto.getRandomValues(buf);
  const caught = buf[0] / 4294967296 < chance;
  const shakes = caught ? 4 : Math.min(3, Math.floor((buf[1] / 4294967296) * 3));
  return { chance, caught, shakes };
}

async function persistInventory(env, playerId, before, after) {
  const statements = [];
  for (const itemId of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const was = before[itemId] ?? 0;
    const now = after[itemId] ?? 0;
    if (was === now) continue;
    statements.push(env.DB.prepare(
      `insert into inventory (player_id, item_id, qty) values (?, ?, ?)
       on conflict (player_id, item_id) do update set qty = excluded.qty`,
    ).bind(playerId, itemId, Math.max(0, Math.min(9999, now))));
  }
  return statements;
}

/**
 * Shared turn application used by POST /api/battle/turn and POST /api/capture.
 */
export async function applyTurn(env, player, body, forcedAction = null) {
  const unknown = onlyKeys(
    body,
    forcedAction ? ['battleId', 'ballId', 'idempotencyKey'] : ['battleId', 'action', 'turn'],
  );
  if (unknown) return fail(400, 'UNKNOWN_FIELD', unknown);
  if (!strBetween(body.battleId, 3, 64)) return fail(400, 'BAD_BATTLE', 'Invalid battle id');

  const row = await env.DB.prepare('select * from battle_records where id = ?')
    .bind(body.battleId).first();
  if (!row || row.player_id !== player.id) return fail(404, 'NO_BATTLE', 'Battle not found');
  if (row.status !== 'active') return fail(409, 'BATTLE_OVER', 'This battle is already over');

  if (!forcedAction && (!isInt(body.turn) || body.turn !== row.turn)) {
    return fail(409, 'STALE_TURN', 'That turn has already been played', { turn: row.turn });
  }

  const snapshot = JSON.parse(row.state);
  const battle = hydrateBattle(snapshot, row.rng_state);
  if (!battle.player || battle.player.fainted) {
    return fail(409, 'NO_ACTIVE_UNIT', 'Send out a healthy Bitbeast first');
  }

  const inventory = await readInventory(env, player.id);
  battle.inventory = { ...inventory };

  const normalized = forcedAction
    ? { action: forcedAction }
    : normalizeAction(body.action, battle);
  if (normalized.error) return fail(400, 'BAD_ACTION', normalized.error);
  const action = normalized.action;

  if (action.type === 'item' && (inventory[action.itemId] || 0) < 1) {
    return fail(409, 'NO_ITEM', 'You do not have that item');
  }
  if (action.type === 'capture' && (inventory[action.ballId] || 0) < 1) {
    return fail(409, 'NO_ORBS', 'You have no capture devices left');
  }

  let outcome = null;
  if (action.type === 'capture') {
    outcome = rollOutcome(battle, action.ballId);
  }
  const beforeInventory = { ...battle.inventory };
  const events = battle.act(outcome ? { ...action, outcome } : action);

  const afterInventory = { ...battle.inventory };
  const nextSnapshot = serializeBattle(battle);
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  const statements = [
    env.DB.prepare(
      `insert into battle_turns (battle_id, turn, action, events, created_at)
       values (?, ?, ?, ?, ?)`,
    ).bind(row.id, row.turn, JSON.stringify(action), JSON.stringify(events), nowIso),
    env.DB.prepare(
      `update battle_records
          set turn = ?, rng_state = ?, state = ?, status = ?, updated_at = ?, finished_at = ?
        where id = ? and status = 'active' and turn = ?`,
    ).bind(
      battle.turn,
      battle.rng.state,
      JSON.stringify(nextSnapshot),
      statusFor(battle),
      nowIso,
      battle.over ? nowIso : null,
      row.id,
      row.turn,
    ),
    ...(await persistInventory(env, player.id, beforeInventory, afterInventory)),
  ];

  const caught = action.type === 'capture' && battle.result === 'caught';
  const beastId = caught ? randomId('b_') : null;
  let partySlot = null;

  if (action.type === 'capture' && outcome) {
    statements.push(env.DB.prepare(
      `insert into capture_records
       (id, battle_id, player_id, species_id, ball_id, level, hp, max_hp, status, turn,
        chance, caught, shakes, created_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      randomId('cap_'), row.id, player.id, battle.foe.speciesId, action.ballId,
      battle.foe.level, Math.max(0, Math.round(battle.foe.hp)), battle.foe.maxHp,
      battle.foe.status, row.turn, outcome.chance, outcome.caught ? 1 : 0,
      outcome.shakes, nowIso,
    ));
  }

  if (caught) {
    const slots = await env.DB.prepare(
      'select party_slot from owned_bitbeasts where player_id = ? and party_slot is not null',
    ).bind(player.id).all();
    const used = new Set((slots.results || []).map((r) => r.party_slot));
    for (let i = 0; i < 6; i += 1) if (!used.has(i)) { partySlot = i; break; }
    const caughtUnit = battle.caughtUnit || battle.foe;
    const species = caughtUnit.species;
    const stats = computeStats(species, caughtUnit.level, species.ability);
    const moves = movesForLevel(species, caughtUnit.level).map((id) => {
      const move = getMove(id);
      return { id, pp: move.pp, maxPp: move.pp };
    });
    statements.push(
      env.DB.prepare(
        `insert into owned_bitbeasts
         (id, player_id, species_id, nickname, level, hp, max_hp, exp, status, party_slot, moves, caught_at)
         values (?, ?, ?, null, ?, ?, ?, 0, null, ?, ?, ?)`,
      ).bind(
        beastId, player.id, species.id, caughtUnit.level,
        Math.max(1, Math.round(caughtUnit.hp)), stats.hp, partySlot,
        JSON.stringify(moves), nowIso,
      ),
      env.DB.prepare('update players set captures = captures + 1, updated_at = ? where id = ?')
        .bind(nowIso, player.id),
      env.DB.prepare(
        `insert into player_progress (player_id, xp, level, wins, losses, captures, species_caught, money_earned, updated_at)
         values (?, 0, 1, 0, 0, 1, 1, 0, ?)
         on conflict (player_id) do update set captures = captures + 1, updated_at = excluded.updated_at`,
      ).bind(player.id, nowIso),
      env.DB.prepare(
        `update player_progress
            set species_caught = (
              select count(distinct species_id) from owned_bitbeasts where player_id = ?
            )
          where player_id = ?`,
      ).bind(player.id, player.id),
    );
  }

  try {
    await env.DB.batch(statements);
  } catch (error) {
    const message = String(error?.message || error);
    if (message.includes('UNIQUE') || message.includes('constraint')) {
      return fail(409, 'TURN_REPLAY', 'That turn has already been played', { turn: row.turn });
    }
    console.error('battle turn failed', message);
    return fail(500, 'WRITE_FAILED', 'Could not record the turn');
  }

  if (caught) {
    await advanceQuestProgress(env, player.id, [{ type: 'catch', target: battle.foe.speciesId }], nowMs);
  }

  return new Response(JSON.stringify({
    battleId: row.id,
    turn: battle.turn,
    over: battle.over,
    result: battle.result,
    events,
    captured: caught
      ? {
        id: beastId,
        speciesId: battle.foe.speciesId,
        level: battle.foe.level,
        hp: Math.max(1, Math.round(battle.foe.hp)),
        maxHp: battle.foe.maxHp,
        partySlot,
      }
      : null,
    snapshot: nextSnapshot,
  }), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function statusFor(battle) {
  if (!battle.over) return 'active';
  if (battle.result === 'caught') return 'caught';
  if (battle.result === 'escaped') return 'escaped';
  if (battle.result === 'victory') return 'won';
  return 'lost';
}

export async function takeTurn(env, player, body) {
  return applyTurn(env, player, body);
}

export async function captureInBattle(env, player, body) {
  const unknown = onlyKeys(body, ['battleId', 'ballId', 'idempotencyKey']);
  if (unknown) return fail(400, 'UNKNOWN_FIELD', unknown);
  const ball = getItem(body.ballId);
  if (!ball || ball.kind !== 'capture') return fail(400, 'BAD_BALL', 'Unknown capture device');
  return applyTurn(env, player, body, { type: 'capture', ballId: body.ballId });
}

/** POST /api/battle/finish — idempotent reward gate. */
export async function finishBattle(env, player, body) {
  const unknown = onlyKeys(body, ['battleId', 'forfeit', 'idempotencyKey']);
  if (unknown) return fail(400, 'UNKNOWN_FIELD', unknown);
  if (!strBetween(body.battleId, 3, 64)) return fail(400, 'BAD_BATTLE', 'Invalid battle id');
  if (body.forfeit !== undefined && typeof body.forfeit !== 'boolean') {
    return fail(400, 'BAD_FORFEIT', 'forfeit must be a boolean');
  }
  if (body.idempotencyKey !== undefined && !strBetween(body.idempotencyKey, 8, 128)) {
    return fail(400, 'BAD_IDEMPOTENCY_KEY', 'Idempotency key must be 8-128 characters');
  }

  const row = await env.DB.prepare('select * from battle_records where id = ?')
    .bind(body.battleId).first();
  if (!row || row.player_id !== player.id) return fail(404, 'NO_BATTLE', 'Battle not found');

  const snapshot = JSON.parse(row.state);
  const nowIso = new Date().toISOString();
  const now = Date.now();

  if (row.status === 'active') {
    if (body.forfeit !== true) return fail(409, 'BATTLE_ACTIVE', 'The battle is not over yet');
    await env.DB.prepare(
      `update battle_records set status = 'escaped', updated_at = ?, finished_at = ?
        where id = ? and status = 'active'`,
    ).bind(nowIso, nowIso, row.id).run();
    return new Response(JSON.stringify({
      battleId: row.id, result: 'escaped', rewards: { money: 0, xp: 0 },
    }), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  }

  if (row.rewards_granted) {
    return new Response(JSON.stringify({
      battleId: row.id,
      result: row.status,
      rewards: { money: row.reward_money, xp: row.reward_xp },
      alreadyGranted: true,
    }), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  }

  const victory = row.status === 'won';
  const xp = victory ? (row.is_wild ? 12 : 45) : 0;
  const money = victory ? row.reward_money : 0;
  const progressRow = await env.DB.prepare('select * from player_progress where player_id = ?')
    .bind(player.id).first();
  const nextXp = (progressRow?.xp || 0) + xp;
  const level = Math.min(100, 1 + Math.floor(nextXp / 120));

  const statements = [
    env.DB.prepare(
      `update battle_records
          set rewards_granted = 1, reward_xp = ?, updated_at = ?
        where id = ? and rewards_granted = 0`,
    ).bind(xp, nowIso, row.id),
    env.DB.prepare(
      `insert into player_progress (player_id, xp, level, wins, losses, captures, species_caught, money_earned, updated_at)
       values (?, ?, ?, ?, ?, 0, 0, ?, ?)
       on conflict (player_id) do update set
         xp = excluded.xp,
         level = excluded.level,
         wins = player_progress.wins + excluded.wins,
         losses = player_progress.losses + excluded.losses,
         money_earned = player_progress.money_earned + excluded.money_earned,
         updated_at = excluded.updated_at`,
    ).bind(
      player.id, nextXp, level,
      victory ? 1 : 0,
      row.status === 'lost' ? 1 : 0,
      Math.max(0, money),
      nowIso,
    ),
  ];

  if (victory && money > 0) {
    statements.push(env.DB.prepare(
      'update players set money = money + ?, updated_at = ? where id = ?',
    ).bind(money, nowIso, player.id));
  }

  // Persist levels/EXP/moves learned during the battle. HP is restored because
  // server battles are arena-style; there is no server heal route yet.
  for (const unit of snapshot.playerTeam) {
    const stored = unitForStorage(unit);
    const species = await loadSpecies(env, stored.speciesId);
    const maxHp = species ? computeStats(species, stored.level, species.ability).hp : stored.maxHp;
    statements.push(env.DB.prepare(
      `update owned_bitbeasts
          set level = ?, exp = ?, hp = ?, max_hp = ?, moves = ?, status = null
        where id = ? and player_id = ?`,
    ).bind(
      Math.min(100, stored.level), stored.exp, maxHp, maxHp,
      JSON.stringify(stored.moves), stored.uid, player.id,
    ));
  }

  if (body.idempotencyKey) {
    statements.push(env.DB.prepare(
      'insert or ignore into idempotency_keys (player_id, key, scope, created_at) values (?, ?, ?, ?)',
    ).bind(player.id, body.idempotencyKey, 'battle.finish', now));
  }

  try {
    await env.DB.batch(statements);
  } catch (error) {
    console.error('battle finish failed', error?.message);
    return fail(500, 'WRITE_FAILED', 'Could not record the battle');
  }

  if (victory) {
    const events = [];
    for (const unit of snapshot.foeTeam) {
      if (!unit.fainted) continue;
      events.push({ type: 'defeat', target: unit.speciesId }, { type: 'defeat', target: 'any' });
    }
    await advanceQuestProgress(env, player.id, events, now);
  }

  return new Response(JSON.stringify({
    battleId: row.id,
    result: row.status,
    rewards: { money, xp },
    progress: { xp: nextXp, level },
  }), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}
