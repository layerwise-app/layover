import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^cloudflare:workers$/, replacement: path('tests/stubs/workers.ts') },
      { find: /^@tanstack\/react-start(\/server)?$/, replacement: path('tests/stubs/start.ts') },
      { find: /^~\//, replacement: `${path('src')}/` }
    ]
  },
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    testTimeout: 20_000,
    // Wrangler keeps its own files inside the project while tests run.
    env: {
      XDG_CONFIG_HOME: path('.wrangler/tests'),
      WRANGLER_LOG_PATH: path('.wrangler/tests/logs'),
      WRANGLER_REGISTRY_PATH: path('.wrangler/tests/registry'),
      MINIFLARE_REGISTRY_PATH: path('.wrangler/tests/registry'),
      WRANGLER_SEND_METRICS: 'false'
    }
  }
});
