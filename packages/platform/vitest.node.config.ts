import { defineConfig } from 'vitest/config';

// Batería compartida contra las implementaciones de Node (SQLite, sistema de ficheros).
export default defineConfig({
  test: { include: ['test/node.test.ts', 'test/migraciones.test.ts', 'test/ritmo-volcado.test.ts'] },
});
