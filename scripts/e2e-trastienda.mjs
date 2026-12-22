// Cuentas de la Trastienda para los e2e (Cloudflare local y Node). Las credenciales las genera Playwright en cada ejecución
// (playwright.config.ts) y llegan por variables de entorno: nunca hay valores fijos en el repo. Convención de cuentas (un cubo de
// límite por cuenta: las pruebas no se pisan entre sí): la base (`E2E_ADMIN_EMAIL`) y `<uso>-<proyecto>.<base>`.

import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crearOReiniciarAdmin, hashContrasena, registrarAuditoria } from '../packages/auth/src/index.ts';
import { BaseDeDatosNode } from '../packages/platform/src/node/sqlite.ts';

const USOS = [
  'sesion',
  'bloqueo',
  'lectura',
  'staff',
  'ritmo',
  'edita1',
  'edita2',
  'edita3',
  'edita4',
  'edita5',
  'edita6',
  'ux1',
  'ux2',
  'ux3',
  'ux4',
  'cata1',
  'cata2',
  'cata3',
  'cata4',
  'cata5',
  'cata6',
  'cata-ritmo',
];
const PROYECTOS = ['movil-390', 'escritorio-1440'];

export const cuentasE2E = (base) => [base, ...USOS.flatMap((u) => PROYECTOS.map((p) => `${u}-${p}.${base}`))];

/** Node: crea las cuentas en `core.sqlite` con el mismo código que el script de alta. */
export async function sembrarCuentasNode(datos, base, contrasena) {
  const db = new BaseDeDatosNode(path.join(datos, 'core.sqlite'));
  try {
    for (const correo of cuentasE2E(base)) {
      await crearOReiniciarAdmin(db, '', { correo, contrasena }, { ipAgrupada: null, requestId: 'e2e' }, Date.now());
    }
    // Las cuentas `staff-…` son personal sin rol de administrador (la lectura es para los dos roles).
    await db.prepare("UPDATE staff_users SET role = 'staff' WHERE email LIKE 'staff-%'").run();
    await sembrarCatalogoLectura(db, base);
    // Solo en la base de los e2e: una auditoría que «se cae» cuando el cambio lleva esta marca, para probar que el cambio no se guarda
    // si falla su fila de auditoría (T3a). No existe fuera de las pruebas y las demás no la activan.
    db.exec(
      "CREATE TRIGGER IF NOT EXISTS e2e_fallo_auditoria BEFORE INSERT ON audit_log WHEN NEW.despues_json LIKE '%e2e-fallo-auditoria%' BEGIN SELECT RAISE(ABORT, 'e2e: auditoría caída'); END",
    );
  } finally {
    db.close();
  }
}

const literal = (t) => `'${t.replaceAll("'", "''")}'`;

/** Cloudflare local: SQL temporal (con hashes, no contraseñas) para `wrangler d1 execute --local`; se borra siempre. */
export async function sembrarCuentasD1(base, contrasena, ejecutarArchivo) {
  const hash = await hashContrasena(contrasena);
  const ahora = new Date().toISOString();
  // Solo las cuentas de e2e (ids `e2e…`): una D1 local con otras cuentas no se toca.
  const sentencias = [
    "DELETE FROM staff_sessions WHERE user_id LIKE 'e2e%';",
    "DELETE FROM staff_users WHERE id LIKE 'e2e%';",
  ];
  cuentasE2E(base).forEach((correo, i) => {
    sentencias.push(
      `INSERT INTO staff_users (id, email, role, password_hash, created_at, password_changed_at) VALUES ('e2e${i}', ${literal(correo)}, 'admin', ${literal(hash)}, ${literal(ahora)}, ${literal(ahora)});`,
    );
  });
  const carpeta = mkdtempSync(path.join(tmpdir(), 'trastienda-e2e-'));
  try {
    const archivo = path.join(carpeta, 'cuentas.sql');
    writeFileSync(archivo, sentencias.join('\n'));
    return ejecutarArchivo('CORE', archivo);
  } finally {
    rmSync(carpeta, { recursive: true, force: true });
  }
}

/** Sufijo de los datos de ejemplo de una ejecución: derivado del correo base (aleatorio por ejecución), así la prueba lo recalcula. */
export const sufijoE2E = (base) => createHash('sha256').update(base).digest('hex').slice(0, 8);

/**
 * Catálogo de ejemplo para los e2e de lectura de la Trastienda (T2): todo `is_demo = 1`, con ids generados por ejecución (nunca
 * valores fijos ni reales) y SOLO en la base de pruebas. Incluye texto hostil para comprobar el escapado y una cota pendiente.
 */
export async function sembrarCatalogoLectura(db, base) {
  const x = sufijoE2E(base);
  const id = (n) => `e2e-${n}-${x}`;
  const run = (sql, ...v) =>
    db
      .prepare(sql)
      .bind(...v)
      .run();
  const hostil = '<img src=x onerror=alert(1)>';
  await run('INSERT INTO platform_families (id, name, is_demo) VALUES (?, ?, 1)', id('fam'), `Familia ${x}`);
  await run(
    'INSERT INTO brands (id, name, is_demo) VALUES (?, ?, 1), (?, ?, 1)',
    id('marca-a'),
    `Marca A ${x}`,
    id('marca-b'),
    `Marca B ${x}`,
  );
  await run(
    "INSERT INTO interfaces (id, name, kind, status, source_url, source_checked_on, confidence, is_demo) VALUES (?, ?, 'raíl', 'verified', 'https://ejemplo.test/raíl', '2026-12-01', 'high', 1)",
    id('rail'),
    `Raíl ${x}`,
  );
  await run(
    "INSERT INTO interfaces (id, name, kind, status, is_demo) VALUES (?, ?, 'rosca', 'pending', 1)",
    id('rosca'),
    `Rosca ${x}`,
  );
  for (let i = 0; i < 60; i++) {
    await run(
      "INSERT INTO platforms (id, name, family_id, mechanisms, variants, status, notes, is_demo) VALUES (?, ?, ?, '[\"AEG\"]', '[]', 'pending', ?, 1)",
      id(`plat-${String(i).padStart(2, '0')}`),
      i === 0 ? `${hostil} ${x}` : `Plataforma ${String(i).padStart(2, '0')} ${x}`,
      id('fam'),
      i === 0 ? `javascript:alert(1) ${hostil}` : null,
    );
  }
  await run(
    "INSERT INTO platform_interfaces (platform_id, interface_id, note) VALUES (?, ?, 'según variante')",
    id('plat-01'),
    id('rail'),
  );
  await run(
    'INSERT INTO replicas (id, platform_id, brand_id, model, level, source_url, source_checked_on, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
    id('rep-a'),
    id('plat-01'),
    id('marca-a'),
    `Modelo A ${x}`,
    'T1',
    'javascript:alert(1)',
    '2026-12-02',
  );
  await run(
    "INSERT INTO replicas (id, platform_id, brand_id, model, level, is_demo) VALUES (?, ?, ?, ?, 'T0', 1)",
    id('rep-b'),
    id('plat-01'),
    id('marca-b'),
    `Modelo B ${x}`,
  );
  await run(
    "INSERT INTO assets (id, replica_id, view, level, license_status, publication_state, attribution, is_demo) VALUES (?, ?, '3d', 'T1', 'cc-by', 'preview', 'Autor de ejemplo, CC BY 4.0', 1)",
    id('activo'),
    id('rep-a'),
  );
  await run("INSERT INTO categories (id, name, is_demo) VALUES (?, 'Categoría de ejemplo', 1)", id('cat'));
  await run(
    "INSERT INTO part_families (id, name, category_id, expected_level, applies_to_all, parameters, example_brands, status, is_demo) VALUES (?, 'Familia de piezas', ?, 'T0', 1, '{}', '[]', 'pending', 1)",
    id('pf'),
    id('cat'),
  );
  await run(
    "INSERT INTO parts (id, part_family_id, name, kind, level, is_demo) VALUES (?, ?, ?, 'accessory', 'T0', 1)",
    id('pieza'),
    id('pf'),
    `Pieza ${x}`,
  );
  await run(
    "INSERT INTO part_interfaces (part_id, interface_id, role) VALUES (?, ?, 'requires')",
    id('pieza'),
    id('rail'),
  );
  await run(
    "INSERT INTO dimensions (subject_type, subject_id, key, value, unit, status, sources, confidence, checked_on, is_demo) VALUES ('interface', ?, 'ancho', 21.2, 'mm', 'verified', '[\"https://ejemplo.test/raíl\"]', 'high', '2026-12-01', 1)",
    id('rail'),
  );
  await run(
    "INSERT INTO dimensions (subject_type, subject_id, key, unit, status, sources, note, is_demo) VALUES ('replica', ?, 'peso', 'mm', 'pending', '[]', 'Sin medir todavía', 1)",
    id('rep-a'),
  );
  // Historial: tres entradas de un actor real y una de un actor que ya no existe, sobre la réplica A.
  const actor = await db.prepare('SELECT id FROM staff_users WHERE email = ?').bind(base).first();
  const ctx = { ipAgrupada: null, requestId: 'e2e' };
  const t0 = Date.now() - 3_600_000;
  const filas = [
    [actor?.id ?? null, 'catalogo.crear', t0],
    [actor?.id ?? null, 'catalogo.editar', t0 + 60_000],
    ['cuenta-que-ya-no-existe', 'catalogo.editar', t0 + 120_000],
  ];
  for (const [actorId, accion, cuando] of filas) {
    await registrarAuditoria(
      db,
      { actorId, accion, entidad: 'replica', entidadId: id('rep-a'), despues: { campo: 'ejemplo' } },
      ctx,
      '',
      cuando,
    );
  }
}
