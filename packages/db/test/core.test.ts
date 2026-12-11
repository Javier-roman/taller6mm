// Migración 0001_catalogo de `core`: crea las tablas y la propia base impone las reglas de honestidad
// (principios 2, 3 y 5) con CHECK y claves foráneas, además de Zod en el código.
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, test } from 'vitest';

const db = env.CORE;

beforeAll(async () => {
  await applyD1Migrations(db, env.CORE_MIGRATIONS);
});

/** Ejecuta una sentencia y devuelve si la base la rechazó. */
async function rejects(sql: string, ...binds: unknown[]): Promise<boolean> {
  try {
    await db
      .prepare(sql)
      .bind(...binds)
      .run();
    return false;
  } catch {
    return true;
  }
}

const run = (sql: string, ...binds: unknown[]) =>
  db
    .prepare(sql)
    .bind(...binds)
    .run();

describe('0001_catalogo', () => {
  test('se aplica tras 0000_meta, es idempotente y crea las tablas del catálogo', async () => {
    await applyD1Migrations(db, env.CORE_MIGRATIONS);
    const applied = await db.prepare('SELECT name FROM d1_migrations ORDER BY id').all<{ name: string }>();
    expect(applied.results.map((r) => r.name)).toEqual([
      '0000_meta.sql',
      '0001_catalogo.sql',
      '0002_partes_nombre_y_poses.sql',
      '0003_interfaz_nota.sql',
      '0004_replica_assets_publicacion.sql',
      '0005_replica_assets_revision_no_vacia.sql',
    ]);
    const tables = await db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%' ORDER BY name",
      )
      .all<{ name: string }>();
    expect(tables.results.map((r) => r.name)).toEqual([
      'assets',
      'brands',
      'categories',
      'd1_migrations',
      'dimensions',
      'interfaces',
      'meta',
      'part_families',
      'part_family_interfaces',
      'part_family_platform_families',
      'part_interfaces',
      'parts',
      'platform_brands',
      'platform_families',
      'platform_interfaces',
      'platforms',
      'replicas',
    ]);
  });

  test('la migración es aditiva: no toca la tabla meta ni sus filas', async () => {
    const rows = await db.prepare('SELECT key, value FROM meta ORDER BY key').all<{ key: string; value: string }>();
    expect(rows.results).toEqual([
      { key: 'base', value: 'core' },
      { key: 'migracion', value: '0000_meta' },
    ]);
  });
});

describe('claves foráneas y niveles', () => {
  test('una plataforma exige una familia existente', async () => {
    expect(
      await rejects(
        "INSERT INTO platforms (id, name, family_id, mechanisms, variants, status, is_demo) VALUES ('x', 'X', 'no-existe', '[]', '[]', 'pending', 1)",
      ),
    ).toBe(true);
  });

  test('el nivel de una pieza solo admite T0 a T3', async () => {
    await run("INSERT INTO parts (id, name, kind, level, is_demo) VALUES ('ok-t3', 'ok', 'part', 'T3', 1)");
    expect(
      await rejects("INSERT INTO parts (id, name, kind, level, is_demo) VALUES ('mal', 'mal', 'part', 'T4', 1)"),
    ).toBe(true);
    const defaulted = await run("INSERT INTO parts (id, name, kind, is_demo) VALUES ('def', 'def', 'part', 1)");
    expect(defaulted.success).toBe(true);
    const row = await db.prepare("SELECT level FROM parts WHERE id = 'def'").first<string>('level');
    expect(row).toBe('T0'); // sin nivel dado, el más honesto
  });

  test('una interfaz marcada verified exige fuente, fecha y confianza', async () => {
    expect(
      await rejects("INSERT INTO interfaces (id, name, status, is_demo) VALUES ('v-sin-fuente', 'V', 'verified', 1)"),
    ).toBe(true);
    const ok = await run(
      "INSERT INTO interfaces (id, name, status, source_url, source_checked_on, confidence, is_demo) VALUES ('v-ok', 'V', 'verified', 'https://example.test', '2026-11-01', 'medium', 1)",
    );
    expect(ok.success).toBe(true);
    expect(
      (await run("INSERT INTO interfaces (id, name, status, is_demo) VALUES ('p-ok', 'P', 'pending', 1)")).success,
    ).toBe(true);
  });
});

describe('cotas: lo desconocido es NULL + bandera, nunca inventado', () => {
  const insert = (key: string, cols: string, values: string) =>
    run(
      `INSERT INTO dimensions (subject_type, subject_id, key, unit, ${cols}, is_demo) VALUES ('part', 'p', '${key}', 'mm', ${values}, 1)`,
    );

  test('una cota desconocida (pending, todo NULL) es válida', async () => {
    const r = await insert('largo', 'status, sources', "'pending', '[]'");
    expect(r.success).toBe(true);
    const row = await db.prepare("SELECT value, confidence, checked_on FROM dimensions WHERE key = 'largo'").first();
    expect(row).toEqual({ value: null, confidence: null, checked_on: null });
  });

  test('una cota pending con valor se rechaza (sería un dato inventado)', async () => {
    expect(
      await rejects(
        "INSERT INTO dimensions (subject_type, subject_id, key, unit, status, sources, value, is_demo) VALUES ('part','p','inv','mm','pending','[]', 5, 1)",
      ),
    ).toBe(true);
  });

  test('una cota conocida sin fuente, sin confianza o sin fecha se rechaza', async () => {
    const base = (extra: string) =>
      `INSERT INTO dimensions (subject_type, subject_id, key, unit, status, value, ${extra}, is_demo)`;
    expect(
      await rejects(
        `${base('sources, confidence, checked_on')} VALUES ('part','p','sinfuente','mm','cited', 5, '[]', 'low', '2026-11-01', 1)`,
      ),
    ).toBe(true);
    expect(
      await rejects(
        `${base('sources, checked_on')} VALUES ('part','p','sinconf','mm','cited', 5, '["https://e.test"]', '2026-11-01', 1)`,
      ),
    ).toBe(true);
    expect(
      await rejects(
        `${base('sources, confidence')} VALUES ('part','p','sinfecha','mm','cited', 5, '["https://e.test"]', 'low', 1)`,
      ),
    ).toBe(true);
    const ok = await run(
      "INSERT INTO dimensions (subject_type, subject_id, key, unit, status, value, sources, confidence, checked_on, is_demo) VALUES ('part','p','conocida','mm','cited', 5.23, '[\"https://e.test\"]', 'low', '2026-11-01', 1)",
    );
    expect(ok.success).toBe(true);
  });

  test('rango sin valor central válido; rango invertido, negativos y claves repetidas, no', async () => {
    const ins = (key: string, min: number, max: number, value = 'NULL') =>
      `INSERT INTO dimensions (subject_type, subject_id, key, unit, status, value, value_min, value_max, sources, confidence, checked_on, is_demo) VALUES ('part','p','${key}','mm','cited',${value},${min},${max},'["https://e.test"]','medium','2026-11-01',1)`;
    expect((await run(ins('rango', 785, 889))).success).toBe(true);
    expect(await rejects(ins('invertido', 9, 3))).toBe(true);
    expect(await rejects(ins('negativo', -1, 3))).toBe(true);
    expect(await rejects(ins('rango', 1, 2))).toBe(true); // misma (sujeto, clave)
  });

  test('la unidad y el estado están acotados', async () => {
    expect(
      await rejects(
        "INSERT INTO dimensions (subject_type, subject_id, key, unit, status, sources, is_demo) VALUES ('part','p','u','cm','pending','[]',1)",
      ),
    ).toBe(true);
    expect(
      await rejects(
        "INSERT INTO dimensions (subject_type, subject_id, key, unit, status, sources, is_demo) VALUES ('part','p','s','mm','estimada','[]',1)",
      ),
    ).toBe(true);
  });
});

describe('activos: referencia al nivel y la licencia, sin binarios', () => {
  beforeAll(async () => {
    await run("INSERT INTO parts (id, name, kind, is_demo) VALUES ('pieza-a', 'A', 'part', 0)");
  });
  const asset = (
    id: string,
    license: string,
    publishable: number,
    isDemo: number,
    partId: string | null = "'pieza-a'",
  ) =>
    `INSERT INTO assets (id, part_id, view, level, license_status, publishable, is_demo) VALUES ('${id}', ${partId}, '3d', 'T0', '${license}', ${publishable}, ${isDemo})`;

  test('lo propio y real puede ser publicable', async () => {
    expect((await run(asset('own-ok', 'own', 1, 0))).success).toBe(true);
  });

  test('una referencia de terceros o un activo de demostración nunca es publicable (principio 5)', async () => {
    expect(await rejects(asset('tercero', 'third-party-reference', 1, 0))).toBe(true);
    expect(await rejects(asset('demo', 'own', 1, 1))).toBe(true);
    expect((await run(asset('tercero-interno', 'third-party-reference', 0, 0))).success).toBe(true);
  });

  test('un activo pertenece a una pieza o a una réplica, nunca a ninguna ni a las dos', async () => {
    expect(await rejects(asset('huerfano', 'own', 0, 1, 'NULL'))).toBe(true);
  });

  test('licencias y vistas fuera de la lista se rechazan', async () => {
    expect(await rejects(asset('lic', 'copyright-desconocido', 0, 1))).toBe(true);
  });
});

describe('0002_partes_nombre_y_poses (aditiva)', () => {
  test('añade solo columnas anulables a `parts` y no toca las de antes', async () => {
    const columnas = await db
      .prepare('SELECT name, "notnull" AS obligatoria FROM pragma_table_info(\'parts\')')
      .all<{ name: string; obligatoria: number }>();
    const porNombre = Object.fromEntries(columnas.results.map((c) => [c.name, c.obligatoria]));
    for (const nueva of ['display_name', 'pose_of', 'pose_label']) expect(porNombre[nueva], nueva).toBe(0);
    expect(porNombre['name']).toBe(1);
    expect(porNombre['level']).toBe(1);
  });

  test('pose_of es una clave foránea a parts: no admite una pieza inexistente', async () => {
    expect(
      await rejects(
        "INSERT INTO parts (id, name, kind, level, is_demo, pose_of) VALUES ('t-pose-huerfana', 'x', 'part', 'T0', 1, 'no-existe')",
      ),
    ).toBe(true);
  });
});

describe('0003_interfaz_nota (aditiva)', () => {
  test('añade solo `note` anulable a platform_interfaces', async () => {
    const columnas = await db
      .prepare('SELECT name, "notnull" AS obligatoria FROM pragma_table_info(\'platform_interfaces\')')
      .all<{ name: string; obligatoria: number }>();
    const porNombre = Object.fromEntries(columnas.results.map((c) => [c.name, c.obligatoria]));
    expect(porNombre['note']).toBe(0);
    expect(porNombre['platform_id']).toBe(1);
    expect(porNombre['interface_id']).toBe(1);
  });
});

describe('0004_replica_assets_publicacion (aditiva)', () => {
  const insertar = (id: string, extra: string, valores: string) =>
    `INSERT INTO assets (id, part_id, view, level, license_status, is_demo, publishable ${extra}) VALUES ('${id}', 'pieza-a', '3d', 'T0', ${valores})`;

  test('añade columnas nuevas y las filas existentes quedan «interno» y sin atribución', async () => {
    const columnas = await db
      .prepare('SELECT name, "notnull" AS obligatoria FROM pragma_table_info(\'assets\')')
      .all<{ name: string; obligatoria: number }>();
    const porNombre = Object.fromEntries(columnas.results.map((c) => [c.name, c.obligatoria]));
    expect(porNombre['publication_state']).toBe(1);
    for (const nueva of ['attribution', 'derivation', 'provenance_reviewed_by', 'provenance_reviewed_on'])
      expect(porNombre[nueva], nueva).toBe(0);
    await run(
      "INSERT INTO assets (id, part_id, view, level, license_status, is_demo) VALUES ('antes-0004', 'pieza-a', '3d', 'T0', 'own', 1)",
    );
    const fila = await db
      .prepare("SELECT publication_state AS e, attribution AS a FROM assets WHERE id = 'antes-0004'")
      .first<{ e: string; a: string | null }>();
    expect(fila).toEqual({ e: 'interno', a: null });
  });

  test('un estado fuera de la lista se rechaza', async () => {
    expect(await rejects(insertar('mal-estado', ', publication_state', "'cc0', 1, 0, 'oculto'"))).toBe(true);
  });

  test('«preview» admite CC con atribución, pero no una referencia de terceros', async () => {
    expect(
      (await run(insertar('prev-ok', ', publication_state, attribution', "'cc-by', 1, 0, 'preview', 'Atribución'")))
        .success,
    ).toBe(true);
    expect(
      await rejects(insertar('prev-tercero', ', publication_state', "'third-party-reference', 1, 0, 'preview'")),
    ).toBe(true);
  });

  test('«publico» exige publishable, no ser demo, la revisión humana y una licencia propia o abierta', async () => {
    const cols = ', publication_state, provenance_reviewed_by, provenance_reviewed_on';
    const revision = "'publico', 'Javi', '2026-12-11'";
    expect((await run(insertar('pub-ok', cols, `'cc0', 0, 1, ${revision}`))).success).toBe(true);
    expect(await rejects(insertar('pub-demo', cols, `'cc0', 1, 1, ${revision}`))).toBe(true);
    expect(await rejects(insertar('pub-no-publishable', cols, `'cc0', 0, 0, ${revision}`))).toBe(true);
    expect(await rejects(insertar('pub-sin-revision', ', publication_state', "'cc0', 0, 1, 'publico'"))).toBe(true);
    expect(await rejects(insertar('pub-tercero', cols, `'third-party-reference', 0, 1, ${revision}`))).toBe(true);
  });
});

describe('0005_replica_assets_revision_no_vacia (aditiva)', () => {
  const insertar = (id: string, por: string, el: string) =>
    `INSERT INTO assets (id, part_id, view, level, license_status, is_demo, publishable, publication_state, provenance_reviewed_by, provenance_reviewed_on) VALUES ('${id}', 'pieza-a', '3d', 'T0', 'cc0', 0, 1, 'publico', ${por}, ${el})`;

  // El CHECK vive solo en la migración (Drizzle no modela CHECK de columna añadidos con ALTER): este test es su red.
  test('el CHECK assets_publication_ck y los disparadores existen en sqlite_master', async () => {
    const tabla = await db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'assets'")
      .first<{ sql: string }>();
    expect(tabla?.sql).toContain('assets_publication_ck');
    const disparadores = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'assets' ORDER BY name")
      .all<{ name: string }>();
    expect(disparadores.results.map((t) => t.name)).toEqual([
      'assets_publico_revision_ins',
      'assets_publico_revision_upd',
    ]);
  });

  test('«publico» rechaza revisor vacío o en blanco y una fecha que no es ISO', async () => {
    expect((await run(insertar('rev-ok', "'Javi'", "'2026-12-11'"))).success).toBe(true);
    expect(await rejects(insertar('rev-vacio', "''", "'2026-12-11'"))).toBe(true);
    expect(await rejects(insertar('rev-blanco', "'   '", "'2026-12-11'"))).toBe(true);
    expect(await rejects(insertar('rev-fecha', "'Javi'", "'ayer'"))).toBe(true);
  });

  test('un UPDATE a «publico» sin revisor con texto también se rechaza', async () => {
    await run(
      "INSERT INTO assets (id, part_id, view, level, license_status, is_demo, publishable, provenance_reviewed_by, provenance_reviewed_on) VALUES ('upd-1', 'pieza-a', '3d', 'T0', 'cc0', 0, 1, ' ', '2026-12-11')",
    );
    expect(await rejects("UPDATE assets SET publication_state = 'publico' WHERE id = 'upd-1'")).toBe(true);
  });
});
