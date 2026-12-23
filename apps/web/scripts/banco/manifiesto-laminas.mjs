#!/usr/bin/env node
// Manifiesto de procedencia de las láminas y la malla del Banco (assets-src/banco-entorno/manifiesto.json): huella de cada binario,
// licencia, nivel y con qué se hizo. Se ejecuta después de volver a hornear; `laminas.test.ts` falla si se olvida.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const raiz = path.resolve(import.meta.dirname, '../../../..');
const laminas = 'apps/web/src/components/banco/entorno/laminas';
const archivos = Object.fromEntries(
  readdirSync(path.join(raiz, laminas))
    .filter((f) => /\.(webp|bin)$/.test(f))
    .sort()
    .map((f) => [
      f,
      createHash('sha256')
        .update(readFileSync(path.join(raiz, laminas, f)))
        .digest('hex'),
    ]),
);
const manifiesto = {
  asset: 'banco-entorno',
  license_status: 'propio',
  licencia: 'Propia: modelado paramétrico y render del proyecto. Sin mallas, fotos, texturas ni marcas de terceros.',
  origen: 'generador',
  generador: 'apps/pipeline/blender/banco_entorno',
  herramienta: 'Blender 5.2.3 LTS (Cycles)',
  nivel: 'T0',
  fidelidad: 'ilustrativa',
  is_demo: true,
  carpeta: laminas,
  sha256: archivos,
};
writeFileSync(
  path.join(raiz, 'assets-src/banco-entorno/manifiesto.json'),
  `${JSON.stringify(manifiesto, null, 2)}\n`,
  'utf8',
);
console.log(`${Object.keys(archivos).length} archivos`);
