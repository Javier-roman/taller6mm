import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Paridad D1 ↔ SQLite de Node (ADR-0013, M1): las consultas del catálogo se prueban con el mismo archivo de tests,
// sustituyendo los módulos de workerd por un shim que monta SQLite con las migraciones y semillas reales.
const shim = path.join(import.meta.dirname, 'test-node', 'shim-cloudflare-test.ts');
export default defineConfig({
  resolve: { alias: { 'cloudflare:test': shim, 'cloudflare:workers': shim } },
  test: {
    include: [
      'test/consultas.test.ts',
      'test/banco.test.ts',
      'test/banco-montable.test.ts',
      'test/banco-ak-hicapa.test.ts',
      'test/banco-glock.test.ts',
      'test/trastienda.test.ts',
      'test/trastienda-lectura.test.ts',
      'test/trastienda-edicion.test.ts',
      'test/trastienda-validacion.test.ts',
      'test-node/**/*.test.ts',
    ],
  },
});
