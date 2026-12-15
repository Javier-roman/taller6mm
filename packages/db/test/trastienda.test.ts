// Migración 0006_trastienda_auth de `core`: personal, sesiones y registro de auditoría de solo añadir.
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, test } from 'vitest';

const db = env.CORE;

beforeAll(async () => {
  await applyD1Migrations(db, env.CORE_MIGRATIONS);
});

async function mensajeDeError(sql: string, ...binds: unknown[]): Promise<string | null> {
  try {
    await db
      .prepare(sql)
      .bind(...binds)
      .run();
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
const run = (sql: string, ...binds: unknown[]) =>
  db
    .prepare(sql)
    .bind(...binds)
    .run();

const USUARIO =
  "INSERT INTO staff_users (id, email, role, password_hash, created_at, password_changed_at) VALUES (?, ?, ?, 'h', 'x', 'x')";

describe('0006_trastienda_auth', () => {
  test('crea las tablas y los dos disparadores de audit_log, y no toca la tabla meta', async () => {
    const triggers = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'audit_log' ORDER BY name")
      .all<{ name: string }>();
    expect(triggers.results.map((r) => r.name)).toEqual(['audit_log_sin_delete', 'audit_log_sin_update']);
    const meta = await db.prepare("SELECT value FROM meta WHERE key = 'base'").first<string>('value');
    expect(meta).toBe('core');
  });

  test('el correo va en minúsculas, es único y el rol es staff o admin', async () => {
    expect(await mensajeDeError(USUARIO, 'u1', 'Mayus@Ejemplo.test', 'admin')).toMatch(/CHECK|constraint/i);
    expect(await mensajeDeError(USUARIO, 'u2', 'sin-arroba', 'admin')).toMatch(/CHECK|constraint/i);
    expect(await mensajeDeError(USUARIO, 'u3', 'a@ejemplo.test', 'root')).toMatch(/CHECK|constraint/i);
    expect(await mensajeDeError(USUARIO, 'u4', 'a@ejemplo.test', 'admin')).toBeNull();
    expect(await mensajeDeError(USUARIO, 'u5', 'a@ejemplo.test', 'staff')).toMatch(/UNIQUE|constraint/i);
  });

  test('una sesión exige un usuario existente', async () => {
    const sql =
      "INSERT INTO staff_sessions (id, user_id, created_at, last_seen_at, expires_at) VALUES (?, ?, 'x', 'x', 'x')";
    expect(await mensajeDeError(sql, 's1', 'no-existe')).toMatch(/FOREIGN KEY|constraint/i);
    expect(await mensajeDeError(sql, 's2', 'u4')).toBeNull();
  });

  test('audit_log admite INSERT pero rechaza UPDATE y DELETE', async () => {
    await run("INSERT INTO audit_log (id, accion, entidad, cuando) VALUES ('a1', 'x', 'y', '2026-12-15T00:00:00Z')");
    expect(await mensajeDeError("UPDATE audit_log SET accion = 'otra' WHERE id = 'a1'")).toMatch(
      /solo se puede añadir/,
    );
    expect(await mensajeDeError("DELETE FROM audit_log WHERE id = 'a1'")).toMatch(/solo se puede añadir/);
    expect(await mensajeDeError('DELETE FROM audit_log')).toMatch(/solo se puede añadir/);
    // Retención: solo se pueden purgar filas de más de 400 días.
    await run("INSERT INTO audit_log (id, accion, entidad, cuando) VALUES ('vieja', 'x', 'y', '2020-01-01T00:00:00Z')");
    expect(await mensajeDeError("DELETE FROM audit_log WHERE id = 'vieja'")).toBeNull();
    expect(await db.prepare("SELECT id FROM audit_log WHERE id = 'a1'").first()).not.toBeNull();
    const fila = await db.prepare("SELECT accion FROM audit_log WHERE id = 'a1'").first<string>('accion');
    expect(fila).toBe('x');
  });
});
