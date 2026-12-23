// Lee `catalogo/*.json` del disco (solo Node: lo usan scripts/db-seed.mjs y vitest.config.ts, nunca un Worker).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { RawCatalog } from './sources.ts';

/** Archivos de piezas generadas que entran en la semilla (misma forma en todos). */
export const PIECE_FILES = [
  'm4-tanda3',
  'm4-tanda3-culatas',
  'm4-oleada1-cuerpos',
  'm4-oleada1-piezas',
  'ak-piezas',
  'pistolas-piezas',
] as const;

/** Réplicas montables en el Banco: un archivo por réplica, con la misma forma (`SemillaBancoSchema`). */
export const BANCO_FILES = [
  'banco-m4-sopmod',
  'banco-ak-storm',
  'banco-hi-capa-4-3-dor',
  'banco-glock-17-gen4',
] as const;

export function loadCatalog(catalogDir: string): RawCatalog {
  const read = (name: string): unknown => JSON.parse(readFileSync(path.join(catalogDir, `${name}.json`), 'utf8'));
  return {
    interfaces: read('interfaces'),
    plataformas: read('plataformas'),
    familias: read('familias'),
    cotas: read('cotas-airsoft'),
    nombresPiezas: read('nombres-piezas'),
    replicasWeb: read('replicas-web-assets'),
    semillaM4Tanda1: read('semilla-m4-tanda1'),
    semillaAkTanda1: read('semilla-ak-tanda1'),
    semillaM4Tanda2: read('semilla-m4-tanda2'),
    semillaTanda3: read('semilla-tanda3-mp5-g36-scar'),
    semillaPistolasTanda4: read('semilla-pistolas-tanda4'),
    semillasBanco: BANCO_FILES.map(read),
    piezas: Object.fromEntries(PIECE_FILES.map((name) => [name, read(name)])),
  };
}
