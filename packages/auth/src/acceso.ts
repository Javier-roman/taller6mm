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
  /** Límite por correo, más holgado que el de IP: una sola IP no debe poder mantener fuera al admin (revisión de seguridad B4). Sin él, usa `limitador`. */
  readonly limitadorCuenta?: LimitadorRitmo | undefined;
  /** Tope de las filas `sesion.limite` de la auditoría (no se pueden purgar: no se infla desde fuera). Sin él, no se audita el límite. */
  readonly limitadorAuditoria?: LimitadorRitmo | undefined;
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
    // Primero la IP; si ya está denegada, el cubo del correo no se consume (si no, una IP vaciaría el de la cuenta sin coste).
    let denegado = await deps.limitador.comprobar(claveIp, ahoraMs);
    if (denegado.permitido) denegado = await (deps.limitadorCuenta ?? deps.limitador).comprobar(claveCorreo, ahoraMs);
    if (!denegado.permitido) {
      if (deps.limitadorAuditoria) {
        const cupo = await deps.limitadorAuditoria.comprobar(claveIp, ahoraMs);
        if (cupo.permitido) {
          await (
            await auditar('sesion.limite', null, { emailHash: await hashCorreo(secreto, correo ?? 'invalido') })
          ).run();
        }
      }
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
  await db.batch([await auditar('sesion.fallida', usuario?.id ?? null, { emailHash, motivo })]);
  if (usuario && !bloqueada) {
    // Incremento ATÓMICO en SQL (revisión de seguridad M1): con intentos en paralelo, leer-y-escribir perdía fallos y el bloqueo no llegaba.
    const fila = await db
      .prepare('UPDATE staff_users SET failed_logins = failed_logins + 1 WHERE id = ? RETURNING failed_logins')
      .bind(usuario.id)
      .first<{ failed_logins: number }>();
    const minutos = bloqueoTrasFallos(fila?.failed_logins ?? 0);
    if (minutos > 0) {
      const hasta = new Date(ahoraMs + minutos * 60_000).toISOString();
      // Solo alarga el bloqueo, nunca lo acorta (otra petición concurrente pudo fijar uno mayor).
      await db
        .prepare('UPDATE staff_users SET locked_until = ? WHERE id = ? AND (locked_until IS NULL OR locked_until < ?)')
        .bind(hasta, usuario.id, hasta)
        .run();
    }
  }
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
