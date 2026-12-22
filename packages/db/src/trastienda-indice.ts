// Reindexado de plataformas y piezas en `search_catalog` (T3b). Mismo formato de fila que la semilla (`buildSearchSeed`): nombre,
// marca, modelo (variantes) y alias. Idempotente (borra la fila y la reinserta con el estado actual de `core`) y sin transacción
// entre bases: si falla, la marca de `reindex_pending` sobrevive y se reintenta (ver `drenarReindexados`).
import type { AlmacenDatos } from '@taller6mm/platform';
import { ALIAS_BUSQUEDA, palabrasUnidas } from './busqueda-alias.ts';

const parseLista = (texto: string | null): string[] => {
  try {
    const j: unknown = JSON.parse(texto ?? '[]');
    return Array.isArray(j) ? j.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

export async function reindexarPlataforma(core: AlmacenDatos, busqueda: AlmacenDatos, id: string): Promise<void> {
  const p = await core
    .prepare('SELECT id, name, mechanisms, variants, is_demo, deleted_at FROM platforms WHERE id = ?')
    .bind(id)
    .first<{
      id: string;
      name: string;
      mechanisms: string;
      variants: string;
      is_demo: number;
      deleted_at: string | null;
    }>();
  const sentencias = [
    busqueda.prepare("DELETE FROM search_catalog WHERE kind = 'platform' AND entity_id = ?").bind(id),
  ];
  if (p && p.deleted_at === null) {
    const marcas = await core
      .prepare(
        'SELECT b.name FROM platform_brands pb JOIN brands b ON b.id = pb.brand_id WHERE pb.platform_id = ? ORDER BY b.name',
      )
      .bind(id)
      .all<{ name: string }>();
    sentencias.push(
      busqueda
        .prepare(
          "INSERT INTO search_catalog (kind, entity_id, is_demo, name, brand, model, aliases) VALUES ('platform', ?, ?, ?, ?, ?, ?)",
        )
        .bind(
          id,
          p.is_demo === 1 ? '1' : '0',
          p.name,
          marcas.results.map((m) => m.name).join(' '),
          parseLista(p.variants).join(' '),
          [...parseLista(p.mechanisms), ...palabrasUnidas(p.name), ...(ALIAS_BUSQUEDA[id] ?? [])].join(' '),
        ),
    );
  }
  await busqueda.batch(sentencias);
}

export async function reindexarPieza(core: AlmacenDatos, busqueda: AlmacenDatos, id: string): Promise<void> {
  const p = await core
    .prepare(
      `SELECT t.id, COALESCE(t.display_name, t.name) AS nombre, b.name AS marca, f.name AS familia, t.pose_of, t.is_demo, t.deleted_at
         FROM parts t LEFT JOIN brands b ON b.id = t.brand_id LEFT JOIN part_families f ON f.id = t.part_family_id WHERE t.id = ?`,
    )
    .bind(id)
    .first<{
      id: string;
      nombre: string;
      marca: string | null;
      familia: string | null;
      pose_of: string | null;
      is_demo: number;
      deleted_at: string | null;
    }>();
  const sentencias = [busqueda.prepare("DELETE FROM search_catalog WHERE kind = 'part' AND entity_id = ?").bind(id)];
  // Una pose (plegada, abierta…) no se lista: vive en la ficha de su pieza, igual que en la semilla.
  if (p && p.deleted_at === null && p.pose_of === null) {
    sentencias.push(
      busqueda
        .prepare(
          "INSERT INTO search_catalog (kind, entity_id, is_demo, name, brand, model, aliases) VALUES ('part', ?, ?, ?, ?, '', ?)",
        )
        .bind(id, p.is_demo === 1 ? '1' : '0', p.nombre, p.marca ?? '', p.familia ?? ''),
    );
  }
  await busqueda.batch(sentencias);
}
