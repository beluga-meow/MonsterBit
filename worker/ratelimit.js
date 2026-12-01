/**
 * Fixed-window rate limiting backed by KV.
 *
 * KV is eventually consistent, so this is a traffic brake rather than an
 * exact ledger; it is deliberately paired with D1 ownership checks and the
 * battle turn log, which are exact. When no KV binding exists (unit tests of a
 * single handler) the limiter fails open instead of taking the API down.
 */
export const LIMITS = {
  session: { max: 20, windowSec: 60 },
  battle: { max: 180, windowSec: 60 },
  capture: { max: 60, windowSec: 60 },
  shop: { max: 90, windowSec: 60 },
  save: { max: 30, windowSec: 60 },
  read: { max: 240, windowSec: 60 },
  write: { max: 120, windowSec: 60 },
};

export function clientIdentity(request, player) {
  if (player?.id) return `p:${player.id}`;
  return `ip:${request.headers.get('CF-Connecting-IP') || 'unknown'}`;
}

/**
 * @returns {Promise<{allowed: boolean, retryAfter?: number, remaining?: number}>}
 */
export async function rateLimit(env, bucket, identity, now = Date.now()) {
  const limit = LIMITS[bucket] || LIMITS.read;
  if (!env.RATE_LIMIT) return { allowed: true, remaining: limit.max };

  const window = Math.floor(now / (limit.windowSec * 1000));
  const key = `rl:${bucket}:${identity}:${window}`;
  let count = 0;
  try {
    count = Number(await env.RATE_LIMIT.get(key)) || 0;
  } catch {
    return { allowed: true, remaining: limit.max };
  }
  if (count >= limit.max) {
    const resetAt = (window + 1) * limit.windowSec * 1000;
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((resetAt - now) / 1000)), remaining: 0 };
  }
  try {
    await env.RATE_LIMIT.put(key, String(count + 1), { expirationTtl: limit.windowSec + 5 });
  } catch {
    /* a KV write failure must not deny legitimate traffic */
  }
  return { allowed: true, remaining: limit.max - count - 1 };
}
