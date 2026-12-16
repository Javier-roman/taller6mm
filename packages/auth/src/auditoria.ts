// Registro de auditoría de solo añadir (tabla `audit_log`, disparadores en la migración 0006). La fila se devuelve como
// sentencia para meterla en el MISMO `batch` que la escritura que audita: o se aplican las dos o ninguna.
// Privacidad (RGPD): ni IP en claro ni contraseñas. `ip_hash` = HMAC(secreto, día UTC | IP agrupada): el día hace de sal diaria,
// así que el mismo cliente no se puede enlazar entre días.
import type { AlmacenDatos, SentenciaEnlazada } from '@taller6mm/platform';
import { hmacHex } from './cripto.ts';
import { ulid } from './ids.ts';

export interface ContextoPeticion {
  /** IP del cliente ya agrupada (IPv6 por /64) o `null` si no se conoce (scripts locales). */
  readonly ipAgrupada: string | null;
  readonly requestId: string;
}
export interface EntradaAuditoria {
  readonly actorId: string | null;
  /** `sesion.inicio`, `sesion.fallida`, `sesion.cierre`, `sesion.limite`, `admin.creado`, `admin.reiniciado`, `acceso.denegado`… */
  readonly accion: string;
  readonly entidad: string;
  readonly entidadId: string | null;
  readonly antes?: unknown;
  readonly despues?: unknown;
}

const CLAVE_SECRETA = /pass|contrase|secret|token|hash|cookie|csrf/i;

/** Defensa en profundidad: nada que parezca un secreto entra en `antes_json` ni en `despues_json`, ni por descuido. */
function sinSecretos(valor: unknown, ruta = ''): void {
  if (valor === null || typeof valor !== 'object') return;
  for (const [clave, interior] of Object.entries(valor)) {
    if (CLAVE_SECRETA.test(clave) && !/^(?:emailHash|ipHash)$/.test(clave)) {
      throw new Error(`auditoría: la clave «${ruta}${clave}» parece un secreto y no se registra`);
    }
    sinSecretos(interior, `${ruta}${clave}.`);
  }
}
const aJson = (v: unknown): string | null => {
  if (v === undefined) return null;
  sinSecretos(v);
  return JSON.stringify(v);
};

export async function hashIp(secreto: string, ipAgrupada: string | null, ahoraMs: number): Promise<string | null> {
  if (!ipAgrupada) return null;
  const dia = new Date(ahoraMs).toISOString().slice(0, 10);
  return (await hmacHex(secreto, `ip|${dia}|${ipAgrupada}`)).slice(0, 32);
}

/** Hash estable del correo intentado (para correlacionar fallos sin guardar el correo). Rota con el secreto. */
export async function hashCorreo(secreto: string, correo: string): Promise<string> {
  return (await hmacHex(secreto, `correo|${correo}`)).slice(0, 32);
}

export async function sentenciaAuditoria(
  db: AlmacenDatos,
  entrada: EntradaAuditoria,
  contexto: ContextoPeticion,
  secreto: string,
  ahoraMs: number,
): Promise<SentenciaEnlazada> {
  return db
    .prepare(
      'INSERT INTO audit_log (id, actor_id, accion, entidad, entidad_id, antes_json, despues_json, cuando, ip_hash, request_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .bind(
      ulid(ahoraMs),
      entrada.actorId,
      entrada.accion,
      entrada.entidad,
      entrada.entidadId,
      aJson(entrada.antes),
      aJson(entrada.despues),
      new Date(ahoraMs).toISOString(),
      await hashIp(secreto, contexto.ipAgrupada, ahoraMs),
      contexto.requestId,
    );
}

/** Fragmento SQL con sus valores enlazados (siempre constantes del código en `sql`; lo del usuario va en `valores`). */
export interface FragmentoSql {
  readonly sql: string;
  readonly valores: readonly unknown[];
}
export interface EntradaAuditoriaCondicionada extends Omit<EntradaAuditoria, 'entidadId'> {
  /** Identificador de la entidad: un texto, o un fragmento SQL que lo calcula dentro del batch (altas con id autoincremental). */
  readonly entidadId: string | FragmentoSql | null;
  /** Condición: si no se cumple, la fila NO se escribe. Es lo que hace que un cambio rechazado (versión vieja) no deje rastro de éxito. */
  readonly donde?: FragmentoSql;
}

/**
 * Como `sentenciaAuditoria`, pero la fila solo se inserta si se cumple `donde` y el identificador puede salir de una subconsulta.
 * Va en el MISMO batch que la escritura que audita, DETRÁS de las condiciones de estado: con una versión desfasada la escritura no
 * cambia nada y la auditoría tampoco (de lo contrario el historial diría que se guardó algo que no se guardó).
 */
export async function sentenciaAuditoriaSi(
  db: AlmacenDatos,
  entrada: EntradaAuditoriaCondicionada,
  contexto: ContextoPeticion,
  secreto: string,
  ahoraMs: number,
): Promise<SentenciaEnlazada> {
  const id = typeof entrada.entidadId === 'object' && entrada.entidadId !== null ? entrada.entidadId : null;
  const expresionId = id ? `(${id.sql})` : '?';
  const valoresId = id ? [...id.valores] : [typeof entrada.entidadId === 'string' ? entrada.entidadId : null];
  const donde = entrada.donde ?? { sql: '1', valores: [] };
  return db
    .prepare(
      `INSERT INTO audit_log (id, actor_id, accion, entidad, entidad_id, antes_json, despues_json, cuando, ip_hash, request_id) SELECT ?, ?, ?, ?, ${expresionId}, ?, ?, ?, ?, ? WHERE ${donde.sql}`,
    )
    .bind(
      ulid(ahoraMs),
      entrada.actorId,
      entrada.accion,
      entrada.entidad,
      ...valoresId,
      aJson(entrada.antes),
      aJson(entrada.despues),
      new Date(ahoraMs).toISOString(),
      await hashIp(secreto, contexto.ipAgrupada, ahoraMs),
      contexto.requestId,
      ...donde.valores,
    );
}

export async function registrarAuditoria(
  db: AlmacenDatos,
  entrada: EntradaAuditoria,
  contexto: ContextoPeticion,
  secreto: string,
  ahoraMs: number,
): Promise<void> {
  await (await sentenciaAuditoria(db, entrada, contexto, secreto, ahoraMs)).run();
}
