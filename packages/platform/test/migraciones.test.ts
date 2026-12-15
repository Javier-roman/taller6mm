import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BaseDeDatosNode, migrarCarpeta } from '../src/node/index.ts';

const carpetas: string[] = [];
const carpetaCon = (archivos: Record<string, string>) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'migraciones-'));
  carpetas.push(dir);
  for (const [nombre, sql] of Object.entries(archivos)) writeFileSync(path.join(dir, nombre), sql);
  return dir;
};
afterEach(() => {
  for (const c of carpetas.splice(0)) rmSync(c, { recursive: true, force: true });
});

describe('migrarCarpeta', () => {
  it('aplica en orden, una sola vez, y lo apunta en d1_migrations', async () => {
    const dir = carpetaCon({
      '0002_b.sql': 'INSERT INTO t (v) VALUES (2);',
      '0001_a.sql': 'CREATE TABLE t (v INTEGER);',
      'LEEME.md': 'no es una migración',
    });
    const bd = new BaseDeDatosNode();
    expect(migrarCarpeta(bd, dir)).toEqual({ aplicadas: ['0001_a.sql', '0002_b.sql'], yaAplicadas: 0 });
    expect(migrarCarpeta(bd, dir)).toEqual({ aplicadas: [], yaAplicadas: 2 });
    expect((await bd.prepare('SELECT COUNT(*) AS n FROM t').first<{ n: number }>())?.n).toBe(1);
  });

  it('una migración fallida no deja nada a medias ni se apunta', async () => {
    const dir = carpetaCon({
      '0001_a.sql': 'CREATE TABLE t (v INTEGER);',
      '0002_mala.sql': 'INSERT INTO t (v) VALUES (1); INSERT INTO no_existe VALUES (1);',
    });
    const bd = new BaseDeDatosNode();
    expect(() => migrarCarpeta(bd, dir)).toThrow(/0002_mala\.sql/);
    expect((await bd.prepare('SELECT COUNT(*) AS n FROM t').first<{ n: number }>())?.n).toBe(0);
    expect(bd.consultar<{ name: string }>('SELECT name FROM d1_migrations').map((f) => f.name)).toEqual(['0001_a.sql']);
  });
});
