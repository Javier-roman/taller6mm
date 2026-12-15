// Migraciones SQL de las bases de Node: aplica los `.sql` de una carpeta en orden, una sola vez cada uno, y lo apunta
// en `d1_migrations` (misma tabla y forma que usa D1/wrangler: el estado de una base se entiende igual en los dos mundos).
// Cada archivo va en su propia transacción: si falla, no queda a medias y la base se queda en la migración anterior.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { BaseDeDatosNode } from './sqlite.ts';

export interface ResultadoMigracion {
  readonly aplicadas: string[];
  readonly yaAplicadas: number;
}

/** Aplica las migraciones pendientes de `carpeta` (archivos `NNNN_nombre.sql`, por orden alfabético). */
export function migrarCarpeta(bd: BaseDeDatosNode, carpeta: string): ResultadoMigracion {
  bd.exec(
    'CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)',
  );
  const hechas = new Set(bd.consultar<{ name: string }>('SELECT name FROM d1_migrations').map((f) => f.name));
  const archivos = readdirSync(carpeta)
    .filter((f) => /^\d{4}_[\w-]+\.sql$/.test(f))
    .sort();
  const aplicadas: string[] = [];
  for (const archivo of archivos) {
    if (hechas.has(archivo)) continue;
    const sql = readFileSync(path.join(carpeta, archivo), 'utf8');
    bd.exec('BEGIN');
    try {
      bd.exec(sql);
      bd.exec(`INSERT INTO d1_migrations (name) VALUES ('${archivo.replaceAll("'", "''")}')`);
      bd.exec('COMMIT');
    } catch (error) {
      bd.exec('ROLLBACK');
      throw new Error(`Migración ${archivo} fallida: ${error instanceof Error ? error.message : String(error)}`);
    }
    aplicadas.push(archivo);
  }
  return { aplicadas, yaAplicadas: hechas.size };
}
