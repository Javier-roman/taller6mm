// Batería del almacén de datos: la ejecutan D1 (workerd) y SQLite de Node. Solo importa vitest y los contratos.
import { describe, expect, test } from 'vitest';
import type { AlmacenDatos } from '../../src/contratos.ts';

export function probarAlmacenDatos(nombre: string, fabrica: () => Promise<AlmacenDatos>): void {
  describe(`AlmacenDatos · ${nombre}`, () => {
    const preparar = async () => {
      const db = await fabrica();
      await db.prepare('DROP TABLE IF EXISTS piezas').run();
      await db.prepare('DROP TABLE IF EXISTS piezas_fts').run();
      await db
        .prepare('CREATE TABLE piezas (id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, mm REAL, nota TEXT)')
        .run();
      return db;
    };

    test('run informa de las filas cambiadas y del último id', async () => {
      const db = await preparar();
      const r = await db.prepare('INSERT INTO piezas (slug, mm) VALUES (?, ?)').bind('mira', 12.5).run();
      expect(r.success).toBe(true);
      expect(r.meta.changes).toBe(1);
      expect(r.meta.last_row_id).toBe(1);
      const u = await db.prepare('UPDATE piezas SET mm = mm + 1').run();
      expect(u.meta.changes).toBe(1);
    });

    test('all devuelve objetos planos; first devuelve null (no undefined) sin filas', async () => {
      const db = await preparar();
      await db.prepare('INSERT INTO piezas (slug, mm, nota) VALUES (?, ?, ?)').bind('a', 1, null).run();
      const { results } = await db.prepare('SELECT slug, mm, nota FROM piezas').bind().all<{ slug: string }>();
      expect(results).toEqual([{ slug: 'a', mm: 1, nota: null }]);
      expect(Object.getPrototypeOf(results[0])).toBe(Object.prototype);
      expect(await db.prepare('SELECT * FROM piezas WHERE slug = ?').bind('no-existe').first()).toBeNull();
      expect(await db.prepare('SELECT slug FROM piezas WHERE slug = ?').bind('a').first()).toEqual({ slug: 'a' });
    });

    test('first(columna) devuelve el valor de esa columna, o null sin filas', async () => {
      const db = await preparar();
      expect(await db.prepare('SELECT count(*) AS n FROM piezas').first<number>('n')).toBe(0);
      expect(await db.prepare('SELECT mm FROM piezas WHERE id = ?').bind(9).first<number>('mm')).toBeNull();
    });

    test('los parámetros enlazados neutralizan la inyección', async () => {
      const db = await preparar();
      const hostil = `x'); DROP TABLE piezas; --`;
      await db.prepare('INSERT INTO piezas (slug) VALUES (?)').bind(hostil).run();
      const fila = await db.prepare('SELECT slug FROM piezas').bind().first<{ slug: string }>();
      expect(fila?.slug).toBe(hostil);
    });

    test('rechaza un parámetro undefined (nunca se guarda como null en silencio)', async () => {
      const db = await preparar();
      await expect(
        (async () => db.prepare('INSERT INTO piezas (slug, mm) VALUES (?, ?)').bind('u', undefined).run())(),
      ).rejects.toThrow();
      expect(await db.prepare('SELECT 1 FROM piezas').first()).toBeNull();
    });

    test('batch aplica todo en una transacción y deshace todo si una sentencia falla', async () => {
      const db = await preparar();
      const ins = (slug: string) => db.prepare('INSERT INTO piezas (slug) VALUES (?)').bind(slug);
      const ok = await db.batch([ins('a'), ins('b')]);
      expect(ok).toHaveLength(2);
      expect(ok.map((r) => r.meta.changes)).toEqual([1, 1]);

      await expect(db.batch([ins('c'), ins('a')])).rejects.toThrow(); // «a» ya existe (UNIQUE)
      const { results } = await db.prepare('SELECT slug FROM piezas ORDER BY slug').bind().all<{ slug: string }>();
      expect(results.map((r) => r.slug)).toEqual(['a', 'b']);
    });

    test('batch devuelve las filas de las consultas', async () => {
      const db = await preparar();
      await db.prepare('INSERT INTO piezas (slug) VALUES (?)').bind('q').run();
      const [r] = await db.batch([db.prepare('SELECT slug FROM piezas').bind()]);
      expect(r?.results).toEqual([{ slug: 'q' }]);
    });

    test('FTS5 y bm25 funcionan igual (la búsqueda del catálogo depende de ello)', async () => {
      const db = await preparar();
      await db.prepare('CREATE VIRTUAL TABLE piezas_fts USING fts5(nombre)').run();
      await db.batch([
        db.prepare('INSERT INTO piezas_fts (nombre) VALUES (?)').bind('Cañón interno 6.03 mm'),
        db.prepare('INSERT INTO piezas_fts (nombre) VALUES (?)').bind('Mira holográfica'),
      ]);
      const { results } = await db
        .prepare('SELECT nombre FROM piezas_fts WHERE piezas_fts MATCH ? ORDER BY bm25(piezas_fts)')
        .bind('"cañón"*')
        .all<{ nombre: string }>();
      expect(results.map((r) => r.nombre)).toEqual(['Cañón interno 6.03 mm']);
    });
  });
}
