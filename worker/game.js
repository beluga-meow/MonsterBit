/** Handlers for player state, saves, inventory, shops, quests and rankings. */
import { getItem } from '../src/game/data/items.js';
import { QUESTS, ACHIEVEMENTS } from '../src/game/data/quests.js';
import { MAX_BODY, fail, json, intBetween, onlyKeys, strBetween } from './http.js';
import { readInventory, REGIONS } from './data.js';
import { validateSave } from './validate.js';
import { claimableQuest, publicQuest } from './quests.js';
import { computeAchievements } from './achievements.js';
import { sha256Hex } from './auth.js';

export const STARTING_INVENTORY = { capture_orb: 8, small_tonic: 4, dex_license: 1 };
export const STARTING_MONEY = 800;
export const STARTERS = ['MB001', 'MB004', 'MB007'];

export function publicPlayer(row) {
  return {
    id: row.id,
    name: row.name,
    region: row.region,
    x: row.x,
    y: row.y,
    money: row.money,
    trainerXp: row.trainer_xp,
    captures: row.captures,
    starterId: row.starter_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function state(env, player) {
  const [party, box, dexCaught, dexSeen, captures, progress, questRows, achievementRows, save] = await env.DB.batch([
    env.DB.prepare(
      `select * from owned_bitbeasts where player_id = ? and party_slot is not null
        order by party_slot asc`,
    ).bind(player.id),
    env.DB.prepare(
      `select * from owned_bitbeasts where player_id = ? and party_slot is null
        order by caught_at asc limit 300`,
    ).bind(player.id),
    env.DB.prepare(
      'select distinct species_id from capture_records where player_id = ? and caught = 1',
    ).bind(player.id),
    env.DB.prepare(
      'select distinct foe_species as species_id from battle_records where player_id = ? and foe_species is not null',
    ).bind(player.id),
    env.DB.prepare('select count(*) as n from capture_records where player_id = ?').bind(player.id),
    env.DB.prepare('select * from player_progress where player_id = ?').bind(player.id),
    env.DB.prepare('select * from quests_progress where player_id = ?').bind(player.id),
    env.DB.prepare('select * from achievements where player_id = ?').bind(player.id),
    env.DB.prepare('select version, bytes, updated_at from game_saves where player_id = ?').bind(player.id),
  ]);

  const dex = { seen: {}, caught: {} };
  for (const row of dexSeen.results || []) dex.seen[row.species_id] = 1;
  for (const row of dexCaught.results || []) {
    dex.seen[row.species_id] = Math.max(1, dex.seen[row.species_id] || 0);
    dex.caught[row.species_id] = 1;
  }

  return json({
    player: publicPlayer(player),
    inventory: await readInventory(env, player.id),
    party: (party.results || []).map(ownedRow),
    box: (box.results || []).map(ownedRow),
    dex,
    progress: progress.results?.[0] || null,
    captureAttempts: captures.results?.[0]?.n ?? 0,
    quests: (questRows.results || []).map((row) => ({
      questId: row.quest_id,
      progress: JSON.parse(row.progress),
      completed: Boolean(row.completed),
      claimedAt: row.claimed_at,
    })),
    achievements: (achievementRows.results || []).map((row) => row.achievement_id),
    save: save.results?.[0] ? {
      version: save.results[0].version,
      bytes: save.results[0].bytes,
      updatedAt: save.results[0].updated_at,
    } : null,
    note: 'money/EXP inside a save snapshot stay client-owned; player_progress and players.money are server-owned.',
  });
}

function ownedRow(row) {
  let moves = [];
  try {
    moves = JSON.parse(row.moves || '[]');
  } catch {
    moves = [];
  }
  return {
    id: row.id,
    speciesId: row.species_id,
    nickname: row.nickname,
    level: row.level,
    hp: row.hp,
    maxHp: row.max_hp,
    exp: row.exp,
    status: row.status,
    partySlot: row.party_slot,
    moves,
    caughtAt: row.caught_at,
  };
}

/** PUT /api/save */
export async function putSave(env, player, body) {
  const result = validateSave(body);
  if (result.errors) {
    return fail(400, 'BAD_SAVE', 'Save snapshot failed validation', { details: result.errors });
  }
  const save = result.value;
  const payload = JSON.stringify(save);
  const bytes = new TextEncoder().encode(payload).length;
  if (bytes > MAX_BODY) return fail(413, 'SAVE_TOO_LARGE', 'Save snapshot exceeds 64 KiB');

  const now = new Date().toISOString();
  const hash = await sha256Hex(payload);
  const name = String(save.trainerName).slice(0, 16);
  const region = Object.prototype.hasOwnProperty.call(REGIONS, save.region) ? save.region : 'verdantia';

  await env.DB.batch([
    env.DB.prepare(
      `insert into game_saves (player_id, version, payload, bytes, save_hash, updated_at)
       values (?, ?, ?, ?, ?, ?)
       on conflict (player_id) do update set
         version = excluded.version, payload = excluded.payload, bytes = excluded.bytes,
         save_hash = excluded.save_hash, updated_at = excluded.updated_at`,
    ).bind(player.id, save.version, payload, bytes, hash, now),
    env.DB.prepare(
      'update players set name = ?, region = ?, x = ?, y = ?, updated_at = ? where id = ?',
    ).bind(name, region, Math.round(save.x), Math.round(save.y), now, player.id),
  ]);

  return json({
    saved: true,
    version: save.version,
    bytes,
    hash,
    updatedAt: now,
    authoritative: ['money', 'progress', 'inventory', 'captures', 'rewards'],
  });
}

export async function inventory(env, player) {
  return json({
    playerId: player.id,
    money: player.money,
    items: await readInventory(env, player.id),
  });
}

function buyIdempotencyKey(body, request) {
  return body.idempotencyKey || request.headers.get('Idempotency-Key') || null;
}

export async function shopBuy(env, player, body, request) {
  const unknown = onlyKeys(body, ['itemId', 'qty', 'idempotencyKey']);
  if (unknown) return fail(400, 'UNKNOWN_FIELD', unknown);
  const item = getItem(body.itemId);
  if (!item) return fail(400, 'BAD_ITEM', 'Unknown item');
  if (!item.price || item.price <= 0) return fail(400, 'NOT_FOR_SALE', 'That item is not for sale');
  if (!intBetween(body.qty, 1, 99)) return fail(400, 'BAD_QTY', 'Quantity must be 1-99');
  const key = buyIdempotencyKey(body, request);
  if (key !== null && !strBetween(key, 8, 128)) {
    return fail(400, 'BAD_IDEMPOTENCY_KEY', 'Idempotency key must be 8-128 characters');
  }

  if (key) {
    const seen = await env.DB.prepare(
      'select key from idempotency_keys where player_id = ? and key = ? and scope = ?',
    ).bind(player.id, key, 'shop.buy').first();
    if (seen) {
      return json({ purchased: true, idempotent: true, itemId: item.id, money: player.money });
    }
  }

  const total = item.price * body.qty;
  const now = new Date().toISOString();
  const charge = await env.DB.prepare(
    'update players set money = money - ?, updated_at = ? where id = ? and money >= ?',
  ).bind(total, now, player.id, total).run();
  if (!charge.meta || charge.meta.changes !== 1) {
    return fail(409, 'INSUFFICIENT_FUNDS', 'Not enough money');
  }

  try {
    await env.DB.batch([
      env.DB.prepare(
        `insert into inventory (player_id, item_id, qty) values (?, ?, ?)
         on conflict (player_id, item_id) do update set qty = min(9999, qty + excluded.qty)`,
      ).bind(player.id, item.id, body.qty),
      ...(key ? [env.DB.prepare(
        'insert into idempotency_keys (player_id, key, scope, created_at) values (?, ?, ?, ?)',
      ).bind(player.id, key, 'shop.buy', Date.now())] : []),
    ]);
  } catch (error) {
    // Compensate so a failed inventory write never eats the money.
    await env.DB.prepare('update players set money = money + ? where id = ?')
      .bind(total, player.id).run().catch(() => {});
    console.error('shop buy failed', error?.message);
    return fail(500, 'WRITE_FAILED', 'Purchase could not be completed');
  }

  const fresh = await env.DB.prepare('select money from players where id = ?').bind(player.id).first();
  return json({
    purchased: true,
    itemId: item.id,
    qty: body.qty,
    unitPrice: item.price,
    total,
    money: fresh?.money ?? Math.max(0, player.money - total),
    inventory: await readInventory(env, player.id),
  });
}

export async function shopSell(env, player, body, request) {
  const unknown = onlyKeys(body, ['itemId', 'qty', 'idempotencyKey']);
  if (unknown) return fail(400, 'UNKNOWN_FIELD', unknown);
  const item = getItem(body.itemId);
  if (!item) return fail(400, 'BAD_ITEM', 'Unknown item');
  if (!item.sell || item.sell <= 0) return fail(400, 'NOT_SELLABLE', 'That item cannot be sold');
  if (!intBetween(body.qty, 1, 99)) return fail(400, 'BAD_QTY', 'Quantity must be 1-99');
  const key = buyIdempotencyKey(body, request);
  if (key && !strBetween(key, 8, 128)) {
    return fail(400, 'BAD_IDEMPOTENCY_KEY', 'Idempotency key must be 8-128 characters');
  }

  if (key) {
    const seen = await env.DB.prepare(
      'select key from idempotency_keys where player_id = ? and key = ? and scope = ?',
    ).bind(player.id, key, 'shop.sell').first();
    if (seen) return json({ sold: true, idempotent: true, itemId: item.id, money: player.money });
  }

  const total = item.sell * body.qty;
  const now = new Date().toISOString();
  const debit = await env.DB.prepare(
    'update inventory set qty = qty - ? where player_id = ? and item_id = ? and qty >= ?',
  ).bind(body.qty, player.id, item.id, body.qty).run();
  if (!debit.meta || debit.meta.changes !== 1) {
    return fail(409, 'NOT_ENOUGH_ITEMS', 'You do not have that many');
  }

  try {
    await env.DB.batch([
      env.DB.prepare('update players set money = money + ?, updated_at = ? where id = ?')
        .bind(total, now, player.id),
      env.DB.prepare(
        `update player_progress set money_earned = money_earned + ?, updated_at = ?
          where player_id = ?`,
      ).bind(total, now, player.id),
      ...(key ? [env.DB.prepare(
        'insert into idempotency_keys (player_id, key, scope, created_at) values (?, ?, ?, ?)',
      ).bind(player.id, key, 'shop.sell', Date.now())] : []),
    ]);
  } catch (error) {
    await env.DB.prepare(
      'update inventory set qty = qty + ? where player_id = ? and item_id = ?',
    ).bind(body.qty, player.id, item.id).run().catch(() => {});
    console.error('shop sell failed', error?.message);
    return fail(500, 'WRITE_FAILED', 'Sale could not be completed');
  }

  const fresh = await env.DB.prepare('select money from players where id = ?').bind(player.id).first();
  return json({
    sold: true,
    itemId: item.id,
    qty: body.qty,
    unitPrice: item.sell,
    total,
    money: fresh?.money ?? player.money + total,
    inventory: await readInventory(env, player.id),
  });
}

export async function quests(env, player) {
  const rows = await env.DB.prepare('select * from quests_progress where player_id = ?')
    .bind(player.id).all();
  const byId = new Map((rows.results || []).map((row) => [row.quest_id, row]));
  const inventoryMap = await readInventory(env, player.id);
  return json({
    quests: Object.values(QUESTS).map((quest) => {
      const view = publicQuest(quest, byId.get(quest.id));
      view.claimable = !view.claimed && claimableQuest(
        quest,
        view.progress,
        view.completed,
        inventoryMap,
      );
      return view;
    }),
  });
}

export async function claimQuest(env, player, body) {
  const unknown = onlyKeys(body, ['questId', 'idempotencyKey']);
  if (unknown) return fail(400, 'UNKNOWN_FIELD', unknown);
  const quest = QUESTS[body.questId];
  if (!quest) return fail(404, 'UNKNOWN_QUEST', 'Unknown quest');
  const row = await env.DB.prepare(
    'select * from quests_progress where player_id = ? and quest_id = ?',
  ).bind(player.id, body.questId).first();
  if (!row) return fail(409, 'QUEST_INCOMPLETE', 'No server progress for that quest');
  if (row.claimed_at) {
    return json({ claimed: true, idempotent: true, questId: quest.id, rewards: quest.rewards });
  }

  const progress = JSON.parse(row.progress);
  const inventoryMap = await readInventory(env, player.id);
  if (!claimableQuest(quest, progress, Boolean(row.completed), inventoryMap)) {
    const unmet = quest.steps
      .filter((step, i) => !(Number(progress[i] || 0) >= step.count && row.completed))
      .map((step) => step.label);
    return fail(409, 'QUEST_INCOMPLETE', 'Quest objectives are not complete on the server', { unmet });
  }

  const money = Math.max(0, Math.min(20_000, quest.rewards?.money || 0));
  const items = quest.rewards?.items || {};
  const now = new Date().toISOString();
  const nowMs = Date.now();
  const statements = [
    env.DB.prepare(
      'update quests_progress set claimed_at = ? where player_id = ? and quest_id = ? and claimed_at is null',
    ).bind(nowMs, player.id, quest.id),
    env.DB.prepare('update players set money = money + ?, updated_at = ? where id = ?')
      .bind(money, now, player.id),
    ...Object.entries(items).map(([itemId, qty]) => {
      if (!getItem(itemId)) return null;
      return env.DB.prepare(
        `insert into inventory (player_id, item_id, qty) values (?, ?, ?)
         on conflict (player_id, item_id) do update set qty = min(9999, qty + excluded.qty)`,
      ).bind(player.id, itemId, Math.max(0, Math.min(99, qty)));
    }).filter(Boolean),
  ];
  await env.DB.batch(statements);

  const fresh = await env.DB.prepare('select money from players where id = ?').bind(player.id).first();
  return json({
    claimed: true,
    questId: quest.id,
    rewards: quest.rewards,
    money: fresh?.money ?? player.money,
    inventory: await readInventory(env, player.id),
  });
}

export async function achievements(env, player) {
  const result = await computeAchievements(env, player.id);
  return json(result);
}

export async function leaderboard(env, auth) {
  const rows = await env.DB.prepare(
    `select p.id, p.name, p.captures, pp.xp, pp.level, pp.wins, pp.losses,
            pp.captures as progress_captures, pp.species_caught, pp.updated_at
       from player_progress pp join players p on p.id = pp.player_id
      order by pp.xp desc, pp.captures desc, pp.wins desc, pp.updated_at asc
      limit 50`,
  ).all();
  const entries = (rows.results || []).map((row, index) => ({
    rank: index + 1,
    playerId: row.id,
    name: row.name,
    xp: row.xp,
    level: row.level,
    wins: row.wins,
    losses: row.losses,
    captures: row.progress_captures,
    speciesCaught: row.species_caught,
  }));

  let you = null;
  if (auth?.player) {
    const rank = await env.DB.prepare(
      `select count(*) as n from player_progress
        where xp > (select xp from player_progress where player_id = ?)`,
    ).bind(auth.player.id).first();
    you = entries.find((entry) => entry.playerId === auth.player.id) || {
      playerId: auth.player.id,
      name: auth.player.name,
      rank: (rank?.n ?? 0) + 1,
      xp: 0,
    };
  }
  return json({ entries, you, rankedBy: 'player_progress.xp (server-owned)' });
}

export async function config(env) {
  const count = await env.DB.prepare('select count(*) as n from bitbeast_species').first();
  return json({
    game: 'MonsterBit',
    apiVersion: 2,
    environment: env.ENVIRONMENT || 'development',
    species: count?.n ?? 0,
    starters: STARTERS,
    startingInventory: STARTING_INVENTORY,
    startingMoney: STARTING_MONEY,
    authority: {
      battles: 'server',
      captures: 'server',
      encounters: 'server',
      rewards: 'server',
      inventory: 'server',
      shop: 'server',
      quests: 'server-verified steps only',
      leaderboard: 'player_progress only',
      saves: 'validated snapshot, not authoritative for money/EXP',
    },
    limits: {
      bodyBytes: MAX_BODY,
      party: 6,
      level: 100,
      money: 9_999_999,
      saveBytes: MAX_BODY,
      captureOrbs: 'server inventory',
    },
  });
}

export async function dexRoster(env) {
  const rows = await env.DB.prepare('select * from bitbeast_species order by dex_number asc').all();
  return rows.results || [];
}

