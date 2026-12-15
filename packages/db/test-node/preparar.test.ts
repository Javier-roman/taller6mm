// `preparar` (scripts/web-node.mjs) deja el servidor propio listo con un solo comando y se puede repetir sin estropear nada:
// migraciones ya aplicadas no se tocan, la semilla sustituye solo lo is_demo y los datos reales sobreviven (ADR-0013, M3a).
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { BaseDeDatosNode } from '@taller6mm/platform/node';
import { afterAll, describe, expect, it } from 'vitest';

const ruta = '../../../scripts/web-node.mjs';
const { preparar, BASES } = (await import(/* @vite-ignore */ new URL(ruta, import.meta.url).href)) as {
  preparar(datos: string, opciones?: { semilla?: boolean }): void;
  BASES: Record<'core' | 'mercado' | 'busqueda', string>;
};

const directorios: string[] = [];
afterAll(async () => {
  for (const d of directorios) await rm(d, { recursive: true, force: true });
});

/** Filas por tabla de una base (sin las internas de SQLite ni las sombra del FTS). */
function recuento(archivo: string): Record<string, number> {
  const bd = new BaseDeDatosNode(archivo);
  try {
    const tablas = bd
      .consultar<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%\\_data' ESCAPE '\\' AND name NOT LIKE '%\\_idx' ESCAPE '\\' AND name NOT LIKE '%\\_docsize' ESCAPE '\\' AND name NOT LIKE '%\\_config' ESCAPE '\\' AND name NOT LIKE '%\\_content' ESCAPE '\\' ORDER BY name",
      )
      .map((t) => t.name);
    return Object.fromEntries(
      tablas.map((t) => [t, bd.consultar<{ n: number }>(`SELECT count(*) AS n FROM "${t}"`)[0]?.n ?? 0]),
    );
  } finally {
    bd.close();
  }
}

describe('preparar (servidor Node)', () => {
  it('migra y siembra, y repetirlo no cambia nada ni borra datos reales', async () => {
    const datos = await mkdtemp(path.join(tmpdir(), 'taller6mm-preparar-'));
    directorios.push(datos);
    const silencio = console.log;
    console.log = () => {};
    try {
      preparar(datos, { semilla: true });
      const core = path.join(datos, BASES.core);
      const antes = { core: recuento(core), busqueda: recuento(path.join(datos, BASES.busqueda)) };
      expect(antes.core['brands']).toBeGreaterThan(0);
      expect(antes.core['d1_migrations']).toBeGreaterThan(0);
      expect(Object.values(antes.busqueda).some((n) => n > 0)).toBe(true);

      // Un dato real (is_demo = 0) que la semilla no debe tocar.
      const bd = new BaseDeDatosNode(core);
      bd.exec("INSERT INTO brands (id, name, is_demo) VALUES ('marca-real', 'Marca real', 0)");
      bd.close();

      preparar(datos, { semilla: true });
      preparar(datos); // sin semilla: solo migraciones
      const despues = { core: recuento(core), busqueda: recuento(path.join(datos, BASES.busqueda)) };
      expect(despues.core['brands']).toBe((antes.core['brands'] ?? 0) + 1);
      expect({ ...despues.core, brands: 0 }).toEqual({ ...antes.core, brands: 0 });
      expect(despues.busqueda).toEqual(antes.busqueda);
      expect(Object.keys(recuento(path.join(datos, BASES.mercado))).length).toBeGreaterThan(0);
    } finally {
      console.log = silencio;
    }
  }, 60_000);
});
