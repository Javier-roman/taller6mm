// Inicio de sesión con correo y contraseña. Principios:
//   - respuesta UNIFORME: cuenta inexistente, contraseña incorrecta y cuenta bloqueada devuelven lo mismo y tardan lo mismo
//     (siempre se verifica un hash; si no hay cuenta, el señuelo);
//   - límite de ritmo por IP y por correo (el limitador de la plataforma: SQLite en Node, memoria del isolate en Cloudflare);
//   - bloqueo progresivo por cuenta: 5 fallos seguidos → 1 min, y se dobla hasta 15 min;
//   - la sesión y su auditoría se escriben en un único batch; el token nunca se registra.
import type { AlmacenDatos, LimitadorRitmo } from '@taller6mm/platform';
import { z } from 'zod';
import { type ContextoPeticion, hashCorreo, hashIp, sentenciaAuditoria } from './auditoria.ts';
import { hashSenuelo, verificarContrasena } from './password.ts';
import { nuevaSesion, type Rol, type UsuarioSesion } from './sesion.ts';

export const FALLOS_ANTES_DE_BLOQUEAR = 5;
export const BLOQUEO_MAX_MS = 15 * 60 * 1000;

export interface DepsAcceso {
  readonly db: AlmacenDatos;
  readonly secreto: string;
  /** Un limitador por intentos de inicio de sesión (ver `VENTANAS['trastienda-login']`). Sin él, no hay límite por IP (solo tests). */
  readonly limitador?: LimitadorRitmo | undefined;
}
export type ResultadoInicio =
  | { ok: true; token: string; expiraEn: string; usuario: UsuarioSesion }
  | { ok: false; razon: 'credenciales' }
  | { ok: false; razon: 'limite'; reintentarEn: number };

const esquemaCorreo = z.string().max(254).pipe(z.email());
export function normalizarCorreo(entrada: string): string | null {
  const correo = entrada.trim().toLowerCase();
  return esquemaCorreo.safeParse(correo).success ? correo : null;
}

/** Minutos de bloqueo tras `fallos` fallos seguidos (0 = sin bloqueo): 1, 2, 4, 8 y tope de 15. */
export function bloqueoTrasFallos(fallos: number): number {
  if (fallos < FALLOS_ANTES_DE_BLOQUEAR) return 0;
  return Math.min(BLOQUEO_MAX_MS / 60_000, 2 ** (fallos - FALLOS_ANTES_DE_BLOQUEAR));
}

interface FilaUsuario {
  id: string;
  email: string;
  role: Rol;
  password_hash: string;
  failed_logins: number;
  locked_until: string | null;
}

export async function iniciarSesion(
  deps: DepsAcceso,
  entrada: { correo: string; contrasena: string },
  contexto: ContextoPeticion,
  ahoraMs: number,
): Promise<ResultadoInicio> {
  const { db, secreto } = deps;
  const correo = normalizarCorreo(entrada.correo);
  const contrasena = entrada.contrasena.length > 1024 ? '' : entrada.contrasena; // cota: no se hashea basura enorme
  const auditar = (accion: string, actorId: string | null, despues: unknown) =>
    sentenciaAuditoria(
      db,
      { actorId, accion, entidad: 'sesion', entidadId: null, despues },
      contexto,
      secreto,
      ahoraMs,
    );

  // 1. Límite de ritmo: por IP (hash con sal diaria) y por correo. Se cuentan los dos aunque falle el primero.
  if (deps.limitador) {
    const claveIp = `ip:${(await hashIp(secreto, contexto.ipAgrupada, ahoraMs)) ?? 'anon'}`;
    const claveCorreo = `cuenta:${await hashCorreo(secreto, correo ?? 'invalido')}`;
    const veredictos = [
      await deps.limitador.comprobar(claveIp, ahoraMs),
      await deps.limitador.comprobar(claveCorreo, ahoraMs),
    ];
    const denegado = veredictos.find((v) => !v.permitido);
    if (denegado) {
      await (
        await auditar('sesion.limite', null, { emailHash: await hashCorreo(secreto, correo ?? 'invalido') })
      ).run();
      return { ok: false, razon: 'limite', reintentarEn: denegado.reintentarEn };
    }
  }

  // 2. Cuenta y verificación (siempre un scrypt completo).
  const usuario = correo
    ? await db
        .prepare('SELECT id, email, role, password_hash, failed_logins, locked_until FROM staff_users WHERE email = ?')
        .bind(correo)
        .first<FilaUsuario>()
    : null;
  const ahoraIso = new Date(ahoraMs).toISOString();
  const bloqueada = usuario?.locked_until != null && usuario.locked_until > ahoraIso;
  const coincide = await verificarContrasena(contrasena, usuario?.password_hash ?? (await hashSenuelo()));

  if (usuario && coincide && !bloqueada) {
    const sesion = await nuevaSesion(db, usuario.id, ahoraMs);
    await db.batch([
      db.prepare('DELETE FROM staff_sessions WHERE expires_at <= ?').bind(ahoraIso), // limpieza oportunista
      sesion.sentencia,
      db.prepare('UPDATE staff_users SET failed_logins = 0, locked_until = NULL WHERE id = ?').bind(usuario.id),
      await auditar('sesion.inicio', usuario.id, { rol: usuario.role }),
    ]);
    return {
      ok: true,
      token: sesion.token,
      expiraEn: sesion.expiraEn,
      usuario: { id: usuario.id, email: usuario.email, rol: usuario.role },
    };
  }

  // 3. Fallo: mismo resultado hacia fuera; por dentro, contador y bloqueo (solo si la cuenta existe y no estaba ya bloqueada).
  const emailHash = await hashCorreo(secreto, correo ?? 'invalido');
  const motivo = !usuario ? 'desconocida' : bloqueada ? 'bloqueada' : 'contrasena';
  const sentencias = [await auditar('sesion.fallida', usuario?.id ?? null, { emailHash, motivo })];
  if (usuario && !bloqueada) {
    const fallos = usuario.failed_logins + 1;
    const minutos = bloqueoTrasFallos(fallos);
    const hasta = minutos > 0 ? new Date(ahoraMs + minutos * 60_000).toISOString() : null;
    sentencias.unshift(
      db
        .prepare('UPDATE staff_users SET failed_logins = ?, locked_until = ? WHERE id = ?')
        .bind(fallos, hasta, usuario.id),
    );
  }
  await db.batch(sentencias);
  return { ok: false, razon: 'credenciales' };
}

export async function cerrarSesion(
  db: AlmacenDatos,
  secreto: string,
  sesion: { sesionId: string; usuarioId: string },
  contexto: ContextoPeticion,
  ahoraMs: number,
): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM staff_sessions WHERE id = ?').bind(sesion.sesionId),
    await sentenciaAuditoria(
      db,
      { actorId: sesion.usuarioId, accion: 'sesion.cierre', entidad: 'sesion', entidadId: null },
      contexto,
      secreto,
      ahoraMs,
    ),
  ]);
}
