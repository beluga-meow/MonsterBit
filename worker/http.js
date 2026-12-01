/** JSON helpers, strict body parsing and shared validation primitives. */

export const MAX_BODY = 64 * 1024;

const BASE_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...BASE_HEADERS, ...headers },
  });
}

export function fail(status, code, message, extra = {}) {
  return json({ error: code, message, ...extra }, status);
}

/**
 * Parse a JSON object body. Rejects the wrong content type, non-objects and
 * anything over the 64 KiB cap before it reaches a handler.
 */
export async function readJson(request) {
  const type = (request.headers.get('content-type') || '').toLowerCase();
  if (!type.includes('application/json')) {
    return { error: 'Content-Type must be application/json', status: 415 };
  }
  const declared = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > MAX_BODY) {
    return { error: 'Request body exceeds 64 KiB', status: 413 };
  }
  let text;
  try {
    text = await request.text();
  } catch {
    return { error: 'Unreadable request body', status: 400 };
  }
  if (text.length > MAX_BODY) return { error: 'Request body exceeds 64 KiB', status: 413 };
  let value;
  try {
    value = JSON.parse(text || '{}');
  } catch {
    return { error: 'Invalid JSON', status: 400 };
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { error: 'Body must be a JSON object', status: 400 };
  }
  return { value };
}

/** Reject unexpected top-level fields so clients cannot smuggle state. */
export function onlyKeys(value, allowed) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) return `Unexpected field "${key}"`;
  }
  return null;
}

export const isInt = (value) => Number.isInteger(value);
export const isPlainObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export function intBetween(value, min, max) {
  return isInt(value) && value >= min && value <= max;
}

export function strBetween(value, min, max) {
  return typeof value === 'string' && value.length >= min && value.length <= max;
}

export const clampInt = (value, min, max) => Math.max(min, Math.min(max, value));
