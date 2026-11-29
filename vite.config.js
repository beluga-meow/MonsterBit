import { defineConfig } from 'vite';

/**
 * The dev server binds to 0.0.0.0 for cloud previews. Vite blocks unknown Host
 * headers by default, so the preview hostname is supplied explicitly through
 * VITE_ALLOWED_HOST instead of allowlisting an entire domain.
 */
export default defineConfig({
  server: {
    host: '0.0.0.0',
    allowedHosts: process.env.VITE_ALLOWED_HOST
      ? process.env.VITE_ALLOWED_HOST.split(',').map((host) => host.trim()).filter(Boolean)
      : undefined,
  },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 2200,
  },
});
