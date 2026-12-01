import { defineConfig } from 'vite';

/**
 * The dev server binds to 0.0.0.0 for cloud previews. Vite blocks unknown Host
 * headers by default, so the preview hostname is supplied explicitly through
 * VITE_ALLOWED_HOST instead of allowlisting an entire domain.
 */
export default defineConfig({
  // Relative asset URLs so the same build works at a domain root (Cloudflare)
  // and under a project subpath (beluga-meow.github.io/MonsterBit/).
  base: './',
  server: {
    host: '0.0.0.0',
    // Optional Cloudflare API Worker (`npm run dev:api` on :8787). When it is
    // not running the game detects the failure and uses local rules.
    proxy: {
      '/api': { target: 'http://127.0.0.1:8787', changeOrigin: false },
    },
    allowedHosts: process.env.VITE_ALLOWED_HOST
      ? process.env.VITE_ALLOWED_HOST.split(',').map((host) => host.trim()).filter(Boolean)
      : undefined,
  },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 2200,
  },
});
