/**
 * Client for the MonsterBit API Worker.
 *
 * The game is local-first and must stay fully playable with no backend, so
 * every call is best-effort. `CLOUD_ENABLED` is build-time (VITE_CLOUD_API);
 * when the API is missing or unreachable the callers fall back to local rules.
 * `cloudAvailable()` caches its probe for a minute.
 */
export const CLOUD_ENABLED = (import.meta.env?.VITE_CLOUD_API ?? 'true') !== 'false';

const BASE = '/api';
const STORAGE_KEY = 'monsterbit.cloud.session.v1';
const PROBE_TTL = 60_000;
const TIMEOUT = 6_000;

let probe = { at: 0, available: false };
let inflightSession = null;
let inflightProbe = null;

function readSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSession(session) {
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage is unavailable in private mode; offline play still works */
  }
}

export function newDeviceKey() {
  const random = crypto.getRandomValues(new Uint8Array(16));
  return [...random].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function fetchWithTimeout(path, options, timeout = TIMEOUT) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(`${BASE}${path}`, { ...options, signal: controller.signal, credentials: 'same-origin' });
  } finally {
    clearTimeout(timer);
  }
}

async function request(path, { method = 'GET', body, token, retry = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;

  const response = await fetchWithTimeout(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (response.status === 401 && retry && path !== '/session') {
    writeSession(null);
    const session = await ensureSession();
    if (session) return request(path, { method, body, retry: false });
  }

  if (!response.ok) {
    const error = new Error(data?.message || `API ${response.status}`);
    error.code = data?.error || 'HTTP_ERROR';
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

/** True when the API Worker answers health checks. Cached for a minute. */
export async function cloudAvailable(force = false) {
  if (!CLOUD_ENABLED) return false;
  if (!force && Date.now() - probe.at < PROBE_TTL) return probe.available;
  if (inflightProbe) return inflightProbe;

  inflightProbe = (async () => {
    try {
      const response = await fetchWithTimeout('/health', { method: 'GET' }, 2_000);
      const data = await response.json().catch(() => null);
      probe = { at: Date.now(), available: response.ok && data?.ok === true };
    } catch {
      probe = { at: Date.now(), available: false };
    }
    return probe.available;
  })();

  try {
    return await inflightProbe;
  } finally {
    inflightProbe = null;
  }
}

/**
 * Create or resume the guest player. Resuming uses the stored device key, never
 * a player id alone, so the server can decide whether this device owns it.
 */
export async function ensureSession(starterId) {
  if (!CLOUD_ENABLED) return null;
  if (inflightSession) return inflightSession;

  inflightSession = (async () => {
    const existing = readSession();
    if (existing?.token && existing.expiresAt > Date.now() + 60_000) return existing;
    if (!(await cloudAvailable())) return null;

    const deviceKey = existing?.deviceKey || newDeviceKey();
    const body = { deviceKey };
    if (starterId) body.starterId = starterId;

    try {
      const data = await request('/session', { method: 'POST', body });
      const session = {
        playerId: data.playerId,
        deviceKey,
        token: data.token,
        expiresAt: data.expiresAt,
      };
      writeSession(session);
      return session;
    } catch {
      return null;
    }
  })();

  try {
    return await inflightSession;
  } finally {
    inflightSession = null;
  }
}

async function authed(path, options = {}) {
  const session = await ensureSession(options.starterId);
  if (!session) throw new Error('Cloud API unavailable');
  return request(path, { ...options, token: session.token });
}

export async function cloudState() {
  return authed('/state');
}

/** Validated save snapshot. Server-authoritative money/EXP are NOT taken from it. */
export async function cloudSave(save) {
  return authed('/save', { method: 'PUT', body: save });
}

export async function cloudInventory() {
  return authed('/inventory');
}

export async function cloudShopBuy(itemId, qty = 1, idempotencyKey) {
  return authed('/shop/buy', { method: 'POST', body: { itemId, qty, idempotencyKey } });
}

export async function cloudShopSell(itemId, qty = 1, idempotencyKey) {
  return authed('/shop/sell', { method: 'POST', body: { itemId, qty, idempotencyKey } });
}

export async function cloudQuests() {
  return authed('/quests');
}

export async function cloudClaimQuest(questId) {
  return authed('/quests/claim', { method: 'POST', body: { questId } });
}

export async function cloudAchievements() {
  return authed('/achievements');
}

export async function cloudLeaderboard() {
  const session = await ensureSession();
  return request('/leaderboard', { token: session?.token });
}

export async function cloudSpecies() {
  const response = await fetchWithTimeout('/species', { method: 'GET' });
  if (!response.ok) throw new Error(`API ${response.status}`);
  return response.json();
}

/* ------------------------------------------------------------------ battle */

/**
 * Start a server-owned wild battle. The server rolls the encounter, builds the
 * party from D1 and picks the RNG seed. If a battle is already open (for
 * example after a reload) it is forfeited once and a fresh one is requested.
 */
export async function cloudBattleStart({ regionId, starterId, trainerId } = {}) {
  const body = { regionId };
  if (trainerId) body.trainerId = trainerId;
  try {
    return await authed('/battle/start', { method: 'POST', body, starterId });
  } catch (error) {
    // A reload can leave an open server battle behind. Forfeit it once and
    // start clean rather than trapping the player in a battle they never see.
    if (error.code === 'ACTIVE_BATTLE' && error.status === 409 && error.data?.battleId) {
      await cloudBattleFinish(error.data.battleId, { forfeit: true }).catch(() => {});
      return authed('/battle/start', { method: 'POST', body, starterId });
    }
    throw error;
  }
}

export async function cloudBattleTurn(battleId, turn, action) {
  return authed('/battle/turn', { method: 'POST', body: { battleId, turn, action } });
}

export async function cloudBattleFinish(battleId, { forfeit = false, idempotencyKey } = {}) {
  return authed('/battle/finish', {
    method: 'POST',
    body: { battleId, forfeit, idempotencyKey },
  });
}

/** Capture inside an authoritative battle (server owns the roll). */
export async function cloudCaptureInBattle(battleId, ballId) {
  return authed('/capture', { method: 'POST', body: { battleId, ballId } });
}

/* --------------------------------------------------------------- legacy --- */

export async function cloudCapture(payload) {
  const session = await ensureSession();
  if (!session) throw new Error('Cloud API unavailable');
  return request('/capture', { method: 'POST', body: payload, token: session.token });
}

export function cloudPlayerId() {
  return readSession()?.playerId || null;
}

export function cloudReset() {
  writeSession(null);
  probe = { at: 0, available: false };
}
