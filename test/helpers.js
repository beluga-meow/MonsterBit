import { env, SELF } from 'cloudflare:test';
import migrationSql from '../migrations/0001_init.sql?raw';
import seedSql from '../worker/seed.sql?raw';

export const BASE = 'https://monsterbit.pages.dev';

/** D1 cannot exec files that start with comments; run statement by statement. */
export async function applySql(sql) {
  const statements = sql
    .replace(/--[^\n]*/g, '')
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);
  for (const statement of statements) await env.DB.prepare(statement).run();
}

export async function migrateFresh() {
  await applySql(migrationSql);
  await applySql(seedSql);
}

let ipCounter = 0;
export const nextIp = () => `10.10.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;

export async function api(path, {
  method = 'GET', body, token, origin, ip, headers = {},
} = {}) {
  const finalHeaders = { 'cf-connecting-ip': ip || nextIp(), ...headers };
  if (body !== undefined && !finalHeaders['content-type']) finalHeaders['content-type'] = 'application/json';
  if (token) finalHeaders.authorization = `Bearer ${token}`;
  if (origin) finalHeaders.origin = origin;

  const response = await SELF.fetch(`${BASE}${path}`, {
    method,
    headers: finalHeaders,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { status: response.status, data, headers: response.headers };
}

let playerCounter = 0;
export async function createPlayer({ starterId = 'MB001', deviceKey, ip } = {}) {
  const key = deviceKey || `device-${Date.now()}-${++playerCounter}-${Math.random().toString(16).slice(2)}`;
  const body = { deviceKey: key };
  if (starterId) body.starterId = starterId;
  const response = await api('/api/session', { method: 'POST', body, ip });
  if (response.status !== 201) {
    throw new Error(`session failed: ${response.status} ${JSON.stringify(response.data)}`);
  }
  return { ...response.data, deviceKey: key };
}

export async function startWild(token, regionId = 'verdantia', ip) {
  return api('/api/battle/start', { method: 'POST', token, body: { regionId }, ip });
}

/**
 * Force every foe into a near-victory state and empty their move list so the
 * test can finish the battle deterministically without the foe retaliating.
 */
export async function weakenFoe(battleId, { hp = 1, status = null } = {}) {
  const row = await env.DB.prepare('select state from battle_records where id = ?')
    .bind(battleId).first();
  const snapshot = JSON.parse(row.state);
  for (const foe of snapshot.foeTeam) {
    foe.hp = hp;
    foe.fainted = false;
    foe.status = status;
    // Keep a valid move id (the engine needs one) but no PP, so the foe cannot
    // retaliate while the test drives the battle to its end.
    foe.moves = (foe.moves || []).map((move) => ({ ...move, pp: 0 }));
  }
  await env.DB.prepare('update battle_records set state = ? where id = ?')
    .bind(JSON.stringify(snapshot), battleId).run();
  return snapshot;
}

export { env, SELF };
