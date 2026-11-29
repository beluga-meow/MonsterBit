// Static asset worker for MonsterBit.
// Serves the Vite build output and falls back to index.html for client routes.
export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);

    if (response.status === 404) {
      const url = new URL(request.url);
      if (!url.pathname.includes('.')) {
        return env.ASSETS.fetch(new Request(new URL('/index.html', url), request));
      }
    }

    return response;
  },
};
