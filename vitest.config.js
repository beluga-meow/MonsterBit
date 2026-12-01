import { defineConfig } from 'vitest/config';
import { cloudflareTest } from '@cloudflare/vitest-pool-workers';

/**
 * Worker tests run inside workerd through @cloudflare/vitest-pool-workers with
 * local D1 and KV from wrangler.toml. No remote resources are touched and no
 * Cloudflare credentials are needed.
 */
export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.toml' },
      miniflare: {
        bindings: {
          SESSION_SECRET: 'test-session-secret-value-0123456789',
          ENVIRONMENT: 'test',
        },
      },
    }),
  ],
  test: {
    include: ['test/**/*.test.js'],
    setupFiles: ['./test/setup.js'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
