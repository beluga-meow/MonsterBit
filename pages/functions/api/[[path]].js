/**
 * Cloudflare Pages Function: same-origin /api/* proxy to the monsterbit-api
 * Worker over a service binding.
 *
 * The browser only ever talks to https://monsterbit.pages.dev/api/*, so there
 * is no CORS and no public Worker hostname in the client. The Worker still
 * enforces its own origin allowlist and session checks.
 */
export async function onRequest(context) {
  const { request, env } = context;

  if (!env.MONSTERBIT_API || typeof env.MONSTERBIT_API.fetch !== 'function') {
    return new Response(JSON.stringify({
      error: 'API_UNBOUND',
      message: 'The MONSTERBIT_API service binding is not configured for this environment',
    }), {
      status: 503,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  // Forward the original request untouched: path, method, headers and body all
  // reach the Worker exactly as the browser sent them.
  return env.MONSTERBIT_API.fetch(request);
}
