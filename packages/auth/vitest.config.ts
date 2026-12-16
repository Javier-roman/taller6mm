import { defineConfig } from 'vitest/config';

// Tests en Node: lógica pura (contraseñas, política, CSRF) y la batería completa contra SQLite de Node con las migraciones reales.
export default defineConfig({
  test: { include: ['test/node.test.ts', 'test/puro.test.ts', 'test/edicion.test.ts'], testTimeout: 30_000 },
});
