// Sesiones del personal. El token (256 bits aleatorios) solo vive en la cookie; la base guarda su SHA-256, de modo que un
// volcado de `staff_sessions` no da sesiones válidas. Caducidad absoluta de 12 h e inactividad de 2 h. Cerrar sesión borra la fila
// (revocación real) y reiniciar la contraseña borra todas las de la cuenta.
import type { AlmacenDatos, SentenciaEnlazada } from '@taller6mm/platform';
import { sha256Hex, tokenAleatorio } from './cripto.ts';

export const DURACION_SESION_MS = 12 * 60 * 60 * 1000;
export const INACTIVIDAD_MAX_MS = 2 * 60 * 60 * 1000;
/** Se anota «visto por última vez» como mucho cada 5 minutos: una escritura por petición sería carga inútil. */
const REFRESCO_MS = 5 * 60 * 1000;

export type Rol = 'staff' | 'admin';
export interface UsuarioSesion {
  readonly id: string;
  readonly email: string;
  readonly rol: Rol;
}
export interface SesionActiva {
  readonly usuario: UsuarioSesion;
  /** Identificador interno (hash del token): es el «enlace» del token CSRF. */
  readonly sesionId: string;
  readonly expiraEn: string;
}

export const idDeToken = (token: string): Promise<string> => sha256Hex(token);

/** Prepara el INSERT de una sesión nueva (para el batch del inicio de sesión). El token se devuelve UNA vez. */
export async function nuevaSesion(
  db: AlmacenDatos,
  userId: string,
  ahoraMs: number,
): Promise<{ token: string; sentencia: SentenciaEnlazada; expiraEn: string }> {
  const token = tokenAleatorio();
  const ahora = new Date(ahoraMs).toISOString();
  const expiraEn = new Date(ahoraMs + DURACION_SESION_MS).toISOString();
  const sentencia = db
    .prepare('INSERT INTO staff_sessions (id, user_id, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?)')
    .bind(await idDeToken(token), userId, ahora, ahora, expiraEn);
  return { token, sentencia, expiraEn };
}

interface FilaSesion {
  id: string;
  user_id: string;
  last_seen_at: string;
  expires_at: string;
  email: string;
  role: Rol;
}

/** Sesión vigente de un token, o `null` (no existe, caducada o inactiva). Lo caducado se borra al verlo. */
export async function resolverSesion(
  db: AlmacenDatos,
  token: string | undefined,
  ahoraMs: number,
): Promise<SesionActiva | null> {
  if (!token || token.length < 32 || token.length > 128) return null;
  const id = await idDeToken(token);
  const fila = await db
    .prepare(
      'SELECT s.id, s.user_id, s.last_seen_at, s.expires_at, u.email, u.role FROM staff_sessions s JOIN staff_users u ON u.id = s.user_id WHERE s.id = ?',
    )
    .bind(id)
    .first<FilaSesion>();
  if (!fila) return null;
  const ahora = new Date(ahoraMs).toISOString();
  const inactivaDesde = new Date(ahoraMs - INACTIVIDAD_MAX_MS).toISOString();
  if (fila.expires_at <= ahora || fila.last_seen_at <= inactivaDesde) {
    await db.prepare('DELETE FROM staff_sessions WHERE id = ?').bind(id).run();
    return null;
  }
  if (Date.parse(fila.last_seen_at) + REFRESCO_MS <= ahoraMs) {
    await db.prepare('UPDATE staff_sessions SET last_seen_at = ? WHERE id = ?').bind(ahora, id).run();
  }
  return { usuario: { id: fila.user_id, email: fila.email, rol: fila.role }, sesionId: id, expiraEn: fila.expires_at };
}

export function sentenciaCerrarSesion(db: AlmacenDatos, sesionId: string): SentenciaEnlazada {
  return db.prepare('DELETE FROM staff_sessions WHERE id = ?').bind(sesionId);
}

export function sentenciaRevocarTodas(db: AlmacenDatos, userId: string): SentenciaEnlazada {
  return db.prepare('DELETE FROM staff_sessions WHERE user_id = ?').bind(userId);
}
