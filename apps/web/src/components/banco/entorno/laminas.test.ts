// La procedencia de cada binario publicado del Banco está registrada y al día (docs/05: hash, licencia y origen).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const raiz = path.resolve(import.meta.dirname, '../../../../../..');
const m = JSON.parse(readFileSync(path.join(raiz, 'assets-src/banco-entorno/manifiesto.json'), 'utf8'));

describe('láminas del Banco', () => {
  it('cada archivo está en el manifiesto con su huella, y son propias y T0', () => {
    const carpeta = path.join(raiz, m.carpeta);
    const reales = readdirSync(carpeta)
      .filter((f) => /\.(webp|bin)$/.test(f))
      .map((f) => [
        f,
        createHash('sha256')
          .update(readFileSync(path.join(carpeta, f)))
          .digest('hex'),
      ]);
    expect(m.sha256).toEqual(Object.fromEntries(reales));
    expect([m.license_status, m.nivel]).toEqual(['propio', 'T0']);
  });
});
