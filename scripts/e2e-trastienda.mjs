// Cuentas de la Trastienda para los e2e (Cloudflare local y Node). Las credenciales las genera Playwright en cada ejecución
// (playwright.config.ts) y llegan por variables de entorno: nunca hay valores fijos en el repo. Convención de cuentas (un cubo de
// límite por cuenta: las pruebas no se pisan entre sí): la base (`E2E_ADMIN_EMAIL`) y `<uso>-<proyecto>.<base>`.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crearOReiniciarAdmin, hashContrasena } from '../packages/auth/src/index.ts';
import { BaseDeDatosNode } from '../packages/platform/src/node/sqlite.ts';

const USOS = ['sesion', 'bloqueo'];
const PROYECTOS = ['movil-390', 'escritorio-1440'];

export const cuentasE2E = (base) => [base, ...USOS.flatMap((u) => PROYECTOS.map((p) => `${u}-${p}.${base}`))];

/** Node: crea las cuentas en `core.sqlite` con el mismo código que el script de alta. */
export async function sembrarCuentasNode(datos, base, contrasena) {
  const db = new BaseDeDatosNode(path.join(datos, 'core.sqlite'));
  try {
    for (const correo of cuentasE2E(base)) {
      await crearOReiniciarAdmin(db, '', { correo, contrasena }, { ipAgrupada: null, requestId: 'e2e' }, Date.now());
    }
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
