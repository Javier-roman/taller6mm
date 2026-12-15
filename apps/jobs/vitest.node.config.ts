import { defineConfig } from 'vitest/config';

// Pruebas del proceso Node (cron, consumidor, API interna): sin workerd, con SQLite en memoria y reloj falso.
export default defineConfig({
  test: { include: ['test-node/**/*.test.ts'], testTimeout: 30_000 },
});
