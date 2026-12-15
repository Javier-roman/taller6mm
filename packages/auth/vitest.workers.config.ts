import path from 'node:path';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-pool-workers';
import { defineConfig } from 'vitest/config';

// La misma batería que en Node, contra D1 real (miniflare en workerd) y las migraciones de `core`.
const migraciones = path.join(import.meta.dirname, '..', 'db', 'migrations', 'core');

export default defineConfig(async () => ({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: { bindings: { CORE_MIGRATIONS: await readD1Migrations(migraciones) } },
    }),
  ],
  test: { include: ['test/workers.test.ts'], testTimeout: 30_000 },
}));
