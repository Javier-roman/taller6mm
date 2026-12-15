// Sustituye a `cloudflare:test` y `cloudflare:workers` cuando los tests de consultas corren en Node (paridad M1,
// ADR-0013): el MISMO archivo `test/consultas.test.ts` contra SQLite de Node con las migraciones y semillas reales.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { BaseDeDatosNode } from '@taller6mm/platform/node';
import { buildCoreSeed, buildSearchSeed } from '../src/seed/build.ts';
import { loadCatalog } from '../src/seed/load.ts';

const raiz = path.join(import.meta.dirname, '..');
const migraciones = (base: string) =>
  readdirSync(path.join(raiz, 'migrations', base))
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => ({ name: f, queries: [readFileSync(path.join(raiz, 'migrations', base, f), 'utf8')] }));
const catalogo = loadCatalog(path.join(raiz, '..', '..', 'catalogo'));

export const env = {
  CORE: new BaseDeDatosNode(),
  MERCADO: new BaseDeDatosNode(),
  BUSQUEDA: new BaseDeDatosNode(),
  CORE_MIGRATIONS: migraciones('core'),
  MERCADO_MIGRATIONS: migraciones('mercado'),
  BUSQUEDA_MIGRATIONS: migraciones('busqueda'),
  CORE_SEED: buildCoreSeed(catalogo).statements,
  BUSQUEDA_SEED: buildSearchSeed(catalogo).statements,
};

export async function applyD1Migrations(
  db: BaseDeDatosNode,
  migrations: { name: string; queries: string[] }[],
): Promise<void> {
  for (const m of migrations) for (const q of m.queries) db.exec(q);
}
