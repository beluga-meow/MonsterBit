/**
 * MonsterBit API Worker — authoritative game backend.
 *
 * D1 owns players, sessions, party, inventory, battle state, captures, quests,
 * achievements, saves and the leaderboard. KV carries fast rate-limit counters
 * and the species catalogue cache. Game rules are imported unchanged from
 * src/game/systems/*; the Worker never re-implements them.
 */
import { computeStats, movesForLevel } from '../src/game/systems/stats.js';
import { getMove } from '../src/game/data/moves.js';
import { getItem } from '../src/game/data/items.js';
import {
  authenticate, createSession, deviceHash, randomId, randomToken, sha256Hex,
} from './auth.js';
import {
  fail, json, isPlainObject, onlyKeys, readJson, strBetween,
} from './http.js';
import { loadCatalogue } from './data.js';
import {
  STARTING_INVENTORY, STARTING_MONEY, STARTERS, achievements, claimQuest, config,
  inventory, leaderboard, publicPlayer, putSave, quests, shopBuy, shopSell, state,
} from './game.js';
import { captureInBattle, finishBattle, startBattle, takeTurn } from './battle.js';
import { clientIdentity, rateLimit } from './ratelimit.js';

const PRODUCTION_ORIGIN = 'https://monsterbit.pages.dev';
const PREVIEW_ORIGIN = /^https:\/\/[a-z0-9][a-z0-9-]{0,62}\.monsterbit\.pages\.dev$/;
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

/**
 * Exact origin allowlist. Browser cross-site calls are rejected outright via
 * the browser-set Sec-Fetch-Site header. Requests without an Origin come from
 * non-browser clients (curl, tests, the Pages service binding) and are allowed
 * through to the token/ownership checks.
 */
export function originAllowed(env, request) {
  const site = request.headers.get('Sec-Fetch-Site');
  if (site && site !== 'same-origin' && site !== 'none') return false;

  const origin = request.headers.get('Origin');
  if (!origin) return true;
  if (origin === PRODUCTION_ORIGIN) return true;
  if (PREVIEW_ORIGIN.test(origin)) return true;
  if (env.ENVIRONMENT !== 'production') {
    if (LOCAL_ORIGIN.test(origin)) return true;
    // Exact, explicit dev-preview origin (Cloud/preview tooling only).
    if (env.DEV_ORIGIN && origin === env.DEV_ORIGIN) return true;
  }
  return false;
}

function withRateHeaders(response, limit) {
  const headers = new Headers(response.headers);
  if (limit.remaining !== undefined) headers.set('x-ratelimit-remaining', String(limit.remaining));
  return new Response(response.body, { status: response.status, headers });
}

function rateLimited(limit) {
  return new Response(JSON.stringify({
    error: 'RATE_LIMITED',
    message: 'Too many requests, slow down',
  }), {
    status: 429,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'retry-after': String(limit.retryAfter || 60),
      'cache-control': 'no-store',
    },
  });
}

async function health(env) {
  const row = await env.DB.prepare('select count(*) as n from bitbeast_species').first();
  let kv = 'unbound';
  if (env.RATE_LIMIT && env.SPECIES_CACHE) {
    try {
      await env.RATE_LIMIT.get('health');
      kv = 'ok';
    } catch {
      kv = 'error';
    }
  }
  return json({
    ok: true,
    service: 'monsterbit-api',
    apiVersion: 2,
    environment: env.ENVIRONMENT || 'development',
    species: row?.n ?? 0,
    authority: ['battles', 'captures', 'encounters', 'rewards', 'inventory', 'shop'],
    kv,
  });
}

function sessionPayload(env, player, session, created) {
  return json({
    playerId: player.id,
    token: session.token,
    expiresAt: session.expiresAt,
    player: publicPlayer(player),
    created,
  }, created ? 201 : 200);
}

async function createPlayer(env, starterId, device) {
  const id = randomId('p_');
  const nowIso = new Date().toISOString();
  const species = await env.DB.prepare('select * from bitbeast_species where id = ?')
    .bind(starterId).first();
  if (!species) return null;

  const stats = computeStats({
    base: {
      hp: species.base_hp, atk: species.base_atk, def: species.base_def,
      spa: species.base_spa, spd: species.base_spd, spe: species.base_spe,
    },
  }, 5, species.ability);
  const moves = movesForLevel({ learn: JSON.parse(species.learn) }, 5).map((moveId) => {
    const move = getMove(moveId);
    return { id: moveId, pp: move.pp, maxPp: move.pp };
  });
  const beastId = randomId('b_');

  const statements = [
    env.DB.prepare(
      `insert into players
       (id, name, device_hash, starter_id, region, x, y, money, trainer_xp, captures, created_at, updated_at)
       values (?, 'Trainer', ?, ?, 'verdantia', 4, 11, ?, 0, 0, ?, ?)`,
    ).bind(id, device, starterId, STARTING_MONEY, nowIso, nowIso),
    env.DB.prepare(
      `insert into player_progress
       (player_id, xp, level, wins, losses, captures, species_caught, money_earned, updated_at)
       values (?, 0, 1, 0, 0, 0, 0, 0, ?)`,
    ).bind(id, nowIso),
    env.DB.prepare(
      `insert into owned_bitbeasts
       (id, player_id, species_id, nickname, level, hp, max_hp, exp, status, party_slot, moves, caught_at)
       values (?, ?, ?, null, 5, ?, ?, 0, null, 0, ?, ?)`,
    ).bind(beastId, id, starterId, stats.hp, stats.hp, JSON.stringify(moves), nowIso),
    ...Object.entries(STARTING_INVENTORY)
      .filter(([itemId]) => getItem(itemId))
      .map(([itemId, qty]) => env.DB.prepare(
        `insert into inventory (player_id, item_id, qty) values (?, ?, ?)`,
      ).bind(id, itemId, qty)),
  ];
  await env.DB.batch(statements);
  return env.DB.prepare('select * from players where id = ?').bind(id).first();
}

/** POST /api/session */
async function session(env, request, auth) {
  const empty = !request.headers.get('content-type') && !request.headers.get('content-length');
  const parsed = empty ? { value: {} } : await readJson(request);
  if (parsed.error) return fail(parsed.status || 400, 'BAD_REQUEST', parsed.error);
  const body = parsed.value;
  const unknown = onlyKeys(body, ['deviceKey', 'starterId', 'playerId']);
  if (unknown) return fail(400, 'UNKNOWN_FIELD', unknown);

  if (body.deviceKey !== undefined && !strBetween(body.deviceKey, 16, 128)) {
    return fail(400, 'BAD_DEVICE_KEY', 'Device key must be 16-128 characters');
  }
  if (body.starterId !== undefined && !STARTERS.includes(body.starterId)) {
    return fail(400, 'BAD_STARTER', 'That starter is not available');
  }
  if (body.playerId !== undefined && !strBetween(body.playerId, 6, 64)) {
    return fail(400, 'BAD_PLAYER_ID', 'Invalid player id');
  }

  // 1. A valid bearer token is the only way to resume while claiming a playerId.
  if (auth) {
    if (body.playerId && body.playerId !== auth.player.id) {
      return fail(401, 'PLAYER_MISMATCH', 'Token does not belong to that player');
    }
    const fresh = await createSession(env, auth.player, auth.player.device_hash);
    return sessionPayload(env, auth.player, fresh, false);
  }

  // 2. A matching device key may resume an existing player. Never trust an id.
  if (body.deviceKey) {
    const device = await deviceHash(body.deviceKey);
    const player = await env.DB.prepare('select * from players where device_hash = ?')
      .bind(device).first();
    if (player) {
      if (body.playerId && body.playerId !== player.id) {
        return fail(401, 'PLAYER_MISMATCH', 'Device does not own that player');
      }
      const fresh = await createSession(env, player, device);
      return sessionPayload(env, player, fresh, false);
    }
  }

  // 3. An unauthenticated playerId claim is refused, existing or not.
  if (body.playerId) {
    return fail(401, 'ACCOUNT_CLAIM_REFUSED', 'A valid session or device key is required');
  }

  // 4. Otherwise mint a brand-new player: ids and device hashes are server-side.
  const starterId = body.starterId || STARTERS[0];
  const device = body.deviceKey
    ? await deviceHash(body.deviceKey)
    : await sha256Hex(`mb.device.random.${randomToken(24)}`);

  let player;
  try {
    player = await createPlayer(env, starterId, device);
  } catch (error) {
    // Concurrent creation with the same device key: the unique index wins once.
    if (String(error?.message || '').includes('UNIQUE')) {
      const existing = await env.DB.prepare('select * from players where device_hash = ?')
        .bind(device).first();
      if (!existing) return fail(500, 'CREATE_FAILED', 'Could not create the player');
      const fresh = await createSession(env, existing, device);
      return sessionPayload(env, existing, fresh, false);
    }
    console.error('player create failed', error?.message);
    return fail(500, 'CREATE_FAILED', 'Could not create the player');
  }
  if (!player) return fail(500, 'CREATE_FAILED', 'Starter species is not seeded');

  const fresh = await createSession(env, player, device);
  return sessionPayload(env, player, fresh, true);
}

async function route(env, request, pathname, method, auth) {
  switch (`${method} ${pathname}`) {
    case 'GET /api/health':
      return health(env);
    case 'GET /api/config':
      return config(env);
    case 'GET /api/species': {
      const catalogue = await loadCatalogue(env);
      return json(catalogue, 200, { 'cache-control': 'public, max-age=300' });
    }
    case 'GET /api/leaderboard':
      return leaderboard(env, auth);
    case 'POST /api/session':
      return session(env, request, auth);
    default:
      break;
  }

  const protectedRoute = [
    '/api/state', '/api/save', '/api/battle/start', '/api/battle/turn',
    '/api/battle/finish', '/api/capture', '/api/inventory', '/api/shop/buy',
    '/api/shop/sell', '/api/quests', '/api/quests/claim', '/api/achievements',
  ].includes(pathname);
  if (protectedRoute && !auth) return fail(401, 'UNAUTHORIZED', 'Missing or invalid session');

  const player = auth?.player;
  switch (`${method} ${pathname}`) {
    case 'GET /api/state':
      return state(env, player);
    case 'PUT /api/save': {
      const parsed = await readJson(request);
      if (parsed.error) return fail(parsed.status || 400, 'BAD_REQUEST', parsed.error);
      return putSave(env, player, parsed.value);
    }
    case 'GET /api/inventory':
      return inventory(env, player);
    case 'POST /api/shop/buy': {
      const parsed = await readJson(request);
      if (parsed.error) return fail(parsed.status || 400, 'BAD_REQUEST', parsed.error);
      return shopBuy(env, player, parsed.value, request);
    }
    case 'POST /api/shop/sell': {
      const parsed = await readJson(request);
      if (parsed.error) return fail(parsed.status || 400, 'BAD_REQUEST', parsed.error);
      return shopSell(env, player, parsed.value, request);
    }
    case 'POST /api/battle/start': {
      const parsed = await readJson(request);
      if (parsed.error) return fail(parsed.status || 400, 'BAD_REQUEST', parsed.error);
      if (!isPlainObject(parsed.value)) return fail(400, 'BAD_REQUEST', 'Body must be an object');
      return startBattle(env, player, parsed.value);
    }
    case 'POST /api/battle/turn': {
      const parsed = await readJson(request);
      if (parsed.error) return fail(parsed.status || 400, 'BAD_REQUEST', parsed.error);
      return takeTurn(env, player, parsed.value);
    }
    case 'POST /api/battle/finish': {
      const parsed = await readJson(request);
      if (parsed.error) return fail(parsed.status || 400, 'BAD_REQUEST', parsed.error);
      return finishBattle(env, player, parsed.value);
    }
    case 'POST /api/capture': {
      const parsed = await readJson(request);
      if (parsed.error) return fail(parsed.status || 400, 'BAD_REQUEST', parsed.error);
      return captureInBattle(env, player, parsed.value);
    }
    case 'GET /api/quests':
      return quests(env, player);
    case 'POST /api/quests/claim': {
      const parsed = await readJson(request);
      if (parsed.error) return fail(parsed.status || 400, 'BAD_REQUEST', parsed.error);
      return claimQuest(env, player, parsed.value);
    }
    case 'GET /api/achievements':
      return achievements(env, player);
    default:
      return fail(404, 'NOT_FOUND', 'No such endpoint');
  }
}

function bucketFor(pathname) {
  if (pathname === '/api/session') return 'session';
  if (pathname === '/api/capture') return 'capture';
  if (pathname.startsWith('/api/battle/')) return 'battle';
  if (pathname.startsWith('/api/shop')) return 'shop';
  if (pathname === '/api/save') return 'save';
  return 'read';
}

export default {
  async fetch(request, env) {
    if (!originAllowed(env, request)) {
      return fail(403, 'BAD_ORIGIN', 'Origin is not allowed');
    }
    if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 16) {
      return fail(503, 'UNCONFIGURED', 'SESSION_SECRET is not configured');
    }

    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/api/')) return fail(404, 'NOT_FOUND', 'No such endpoint');
    if (!['GET', 'POST', 'PUT'].includes(request.method.toUpperCase())) {
      return fail(405, 'METHOD_NOT_ALLOWED', 'Unsupported method');
    }

    try {
      let auth = null;
      if (request.headers.get('Authorization')) {
        auth = await authenticate(request, env);
        if (!auth) return fail(401, 'UNAUTHORIZED', 'Missing or invalid session');
      }

      const identity = clientIdentity(request, auth?.player);
      const limit = await rateLimit(env, bucketFor(pathname), `${identity}`, Date.now());
      if (!limit.allowed) return rateLimited(limit);

      const method = request.method.toUpperCase();
      const response = await route(env, request, pathname, method, auth);
      return withRateHeaders(response, limit);
    } catch (error) {
      console.error('api error', error?.stack || error);
      return fail(500, 'INTERNAL', 'Unexpected server error');
    }
  },
};
