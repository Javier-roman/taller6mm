// Alta o reinicio del administrador (lo usa `pnpm trastienda:crear-admin` y las pruebas). No hay registro abierto: esta es la
// única forma de que exista una cuenta. Nunca recibe, devuelve ni registra la contraseña más allá de verificarla y hashearla.
import type { AlmacenDatos } from '@taller6mm/platform';
import { normalizarCorreo } from './acceso.ts';
import { type ContextoPeticion, sentenciaAuditoria } from './auditoria.ts';
import { ulid } from './ids.ts';
import { hashContrasena } from './password.ts';
import { validarContrasena } from './politica.ts';

export class ErrorDeAdmin extends Error {
  readonly motivos: string[];
  constructor(mensaje: string, motivos: string[] = []) {
    super(mensaje);
    this.name = 'ErrorDeAdmin';
    this.motivos = motivos;
  }
}

export async function crearOReiniciarAdmin(
  db: AlmacenDatos,
  secreto: string,
  entrada: { correo: string; contrasena: string },
  contexto: ContextoPeticion,
  ahoraMs: number,
): Promise<{ creado: boolean; id: string }> {
  const correo = normalizarCorreo(entrada.correo);
  if (!correo) throw new ErrorDeAdmin('El correo no es válido.');
  const motivos = validarContrasena(entrada.contrasena, { email: correo });
  if (motivos.length > 0) throw new ErrorDeAdmin('La contraseña no cumple la política.', motivos);

  const hash = await hashContrasena(entrada.contrasena);
  const ahoraIso = new Date(ahoraMs).toISOString();
  const existente = await db
    .prepare('SELECT id, role FROM staff_users WHERE email = ?')
    .bind(correo)
    .first<{ id: string; role: string }>();
  const auditar = (accion: string, id: string, antes?: unknown, despues?: unknown) =>
    sentenciaAuditoria(
      db,
      { actorId: null, accion, entidad: 'staff_user', entidadId: id, antes, despues },
      contexto,
      secreto,
      ahoraMs,
    );

  if (existente) {
    await db.batch([
      db
        .prepare(
          "UPDATE staff_users SET password_hash = ?, password_changed_at = ?, role = 'admin', failed_logins = 0, locked_until = NULL WHERE id = ?",
        )
        .bind(hash, ahoraIso, existente.id),
      // Reiniciar la contraseña cierra todas las sesiones abiertas de la cuenta.
      db.prepare('DELETE FROM staff_sessions WHERE user_id = ?').bind(existente.id),
      await auditar(
        'admin.reiniciado',
        existente.id,
        { rol: existente.role },
        { rol: 'admin', sesionesRevocadas: true },
      ),
    ]);
    return { creado: false, id: existente.id };
  }
  const id = ulid(ahoraMs);
  await db.batch([
    db
      .prepare(
        "INSERT INTO staff_users (id, email, role, password_hash, created_at, password_changed_at) VALUES (?, ?, 'admin', ?, ?, ?)",
      )
      .bind(id, correo, hash, ahoraIso, ahoraIso),
    await auditar('admin.creado', id, undefined, { rol: 'admin' }),
  ]);
  return { creado: true, id };
}

/** Cierra todas las sesiones de una cuenta sin tocar la contraseña (por si se sospecha de una cookie robada). */
export async function revocarSesionesDe(
  db: AlmacenDatos,
  secreto: string,
  correo: string,
  contexto: ContextoPeticion,
  ahoraMs: number,
): Promise<boolean> {
  const c = normalizarCorreo(correo);
  const usuario = c
    ? await db.prepare('SELECT id FROM staff_users WHERE email = ?').bind(c).first<{ id: string }>()
    : null;
  if (!usuario) return false;
  await db.batch([
    db.prepare('DELETE FROM staff_sessions WHERE user_id = ?').bind(usuario.id),
    await sentenciaAuditoria(
      db,
      { actorId: null, accion: 'admin.sesiones_revocadas', entidad: 'staff_user', entidadId: usuario.id },
      contexto,
      secreto,
      ahoraMs,
    ),
  ]);
  return true;
}
