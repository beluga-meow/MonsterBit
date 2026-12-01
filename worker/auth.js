/**
 * Guest sessions.
 *
 * A session token is base64url(payload).base64url(HMAC-SHA256(payload)) and
 * payload = {sid, pid, exp}. The signature only proves the secret signed it.
 * The D1 sessions row is the real authority: the exact token hash must match,
 * the row must not be expired or revoked, and its device hash must still match
 * the player's device hash. Rotating or revoking a row invalidates any token
 * that still carries a valid HMAC.
 */
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function base64url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64url(value) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function hmacKey(secret) {
  return crypto.subtle.importKey(
    'raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
}

export async function signToken(payload, secret) {
  const body = base64url(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(body));
  return `${body}.${base64url(new Uint8Array(signature))}`;
}

async function equalBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function verifyToken(token, secret, now = Date.now()) {
  if (typeof token !== 'string') return null;
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;
  let expected;
  try {
    expected = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(body));
  } catch {
    return null;
  }
  let given;
  try {
    given = fromBase64url(signature);
  } catch {
    return null;
  }
  if (!equalBytes(new Uint8Array(expected), given)) return null;
  let payload;
  try {
    payload = JSON.parse(decoder.decode(fromBase64url(body)));
  } catch {
    return null;
  }
  if (!payload || typeof payload.sid !== 'string' || typeof payload.pid !== 'string') return null;
  if (typeof payload.exp !== 'number' || payload.exp <= now) return null;
  return payload;
}

export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomId(prefix) {
  return `${prefix}${crypto.randomUUID().replace(/-/g, '')}`;
}

export function randomToken(bytes = 32) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return base64url(buf);
}

/** CSPRNG-backed uint32 for seeds. Never zero so mulberry32 never sticks. */
export function randomSeed() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] || 0x9e3779b9;
}

/** sha256 of the raw token, stored so a database leak cannot be replayed. */
export const tokenHash = (token) => sha256Hex(`mb.session.${token}`);

/** Hash a client device key; the key itself never reaches D1. */
export const deviceHash = (deviceKey) => sha256Hex(`mb.device.${deviceKey}`);

export async function createSession(env, player, device, now = Date.now()) {
  const id = randomId('s_');
  const expiresAt = now + SESSION_TTL_MS;
  const token = await signToken({ sid: id, pid: player.id, exp: expiresAt }, env.SESSION_SECRET);
  await env.DB.prepare(
    `insert into sessions (id, player_id, token_hash, device_hash, created_at, expires_at)
     values (?, ?, ?, ?, ?, ?)`,
  ).bind(id, player.id, await tokenHash(token), device, now, expiresAt).run();
  return { sessionId: id, token, expiresAt };
}

/** Resolve a bearer token to { player, session }, or null. */
export async function authenticate(request, env, now = Date.now()) {
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  const payload = await verifyToken(token, env.SESSION_SECRET, now);
  if (!payload) return null;

  const row = await env.DB.prepare(
    `select s.id as session_id, s.token_hash, s.device_hash as session_device,
            s.expires_at, s.revoked_at, s.last_seen_at,
            p.*
       from sessions s join players p on p.id = s.player_id
      where s.id = ? and s.player_id = ?`,
  ).bind(payload.sid, payload.pid).first();
  if (!row) return null;
  if (row.expires_at <= now) return null;
  if (row.revoked_at) return null;
  if (!(await equalBytes(
    encoder.encode(row.token_hash),
    encoder.encode(await tokenHash(token)),
  ))) return null;
  if (row.session_device !== row.device_hash) return null;

  const { session_id, token_hash, session_device, expires_at, revoked_at, last_seen_at, ...player } = row;
  if (!last_seen_at || now - last_seen_at > 60_000) {
    env.DB.prepare('update sessions set last_seen_at = ? where id = ?')
      .bind(now, session_id).run().catch(() => {});
  }
  return { player, session: { id: session_id, expiresAt: expires_at } };
}
