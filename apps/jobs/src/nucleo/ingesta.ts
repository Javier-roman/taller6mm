// `POST /internal/ingest` (docs/04 §5, docs/07 §4): lotes firmados del crawler. Valida (tamaño, firma HMAC, marca de tiempo,
// nonce, idempotencia), encola y responde 202; un consumidor procesa después. Nada de lógica de tiendas aquí: ese trabajo es de la Fase 4.
// Código común (Hono + Web Crypto + contratos de plataforma): solo se monta hoy en el servidor Node; el Worker lo montará con sus bindings.
import type { AlmacenDatos, Cola, LimitadorRitmo, Reloj } from '@taller6mm/platform';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  CABECERA_FIRMA,
  CABECERA_IDEMPOTENCIA,
  CABECERA_MARCA,
  CABECERA_NONCE,
  huellaCuerpo,
  RE_CLAVE,
  RE_NONCE,
  VENTANA_MARCA_SEG,
  verificarFirma,
} from './firma.ts';

export const RUTA_INGESTA = '/internal/ingest';
export const MAX_CUERPO_BYTES = 1_048_576; // 1 MiB: igual que el tope de Caddy; el cuerpo se corta al leerlo, no antes (README)
export const MAX_ELEMENTOS = 500;

export const LoteIngestaSchema = z.strictObject({
  fuente: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
  elementos: z.array(z.record(z.string(), z.unknown())).min(1).max(MAX_ELEMENTOS),
});
/** Lo que viaja por la cola: el lote validado más lo necesario para deduplicar y auditar. */
export const MensajeIngestaSchema = z.strictObject({
  clave: z.string().regex(RE_CLAVE),
  recibido: z.iso.datetime(),
  lote: LoteIngestaSchema,
});
export type MensajeIngesta = z.infer<typeof MensajeIngestaSchema>;

export interface DepsIngesta {
  /** Secretos válidos (el actual y, durante una rotación, el anterior). Vacío = API desactivada (503): falla cerrado. */
  secretos: readonly string[];
  cola: Cola<MensajeIngesta>;
  db: AlmacenDatos;
  /** Reloj de SEGURIDAD: nunca el acelerado de las pruebas locales. */
  reloj: Reloj;
  limitador: LimitadorRitmo;
}
export interface Conexion {
  /** IP de la conexión (la pone el servidor; el cliente no puede fijarla). */
  ip?: string;
}

const falla = (
  c: { json: (b: unknown, s: 400 | 401 | 409 | 413 | 415 | 429 | 503) => Response },
  s: 400 | 401 | 409 | 413 | 415 | 429 | 503,
  error: string,
) => c.json({ error }, s);

export function crearApiIngesta(deps: DepsIngesta): Hono<{ Bindings: Conexion }> {
  const app = new Hono<{ Bindings: Conexion }>();
  const enCurso = new Set<string>(); // misma clave a la vez: la segunda espera su turno (409), no se encola dos veces

  app.post(RUTA_INGESTA, async (c) => {
    const ahora = deps.reloj.ahora();
    c.header('cache-control', 'no-store');

    // 1. Límite de ritmo ANTES de gastar CPU en criptografía. Por IP de conexión.
    const ritmo = await deps.limitador.comprobar(c.env?.ip ?? 'desconocida', ahora);
    if (!ritmo.permitido) {
      c.header('retry-after', String(ritmo.reintentarEn));
      return falla(c, 429, 'rate_limited');
    }
    if (deps.secretos.length === 0) return falla(c, 503, 'ingest_disabled');

    // 2. Tamaño: se rechaza por la cabecera y, aun así, se comprueba lo realmente leído (la cabecera puede mentir o faltar).
    const declarado = Number(c.req.header('content-length') ?? '0');
    if (Number.isFinite(declarado) && declarado > MAX_CUERPO_BYTES) return falla(c, 413, 'payload_too_large');
    if (!(c.req.header('content-type') ?? '').toLowerCase().startsWith('application/json'))
      return falla(c, 415, 'unsupported_media_type');
    const cuerpo = new Uint8Array(await c.req.arrayBuffer());
    if (cuerpo.byteLength > MAX_CUERPO_BYTES) return falla(c, 413, 'payload_too_large');

    // 3. Autenticación. Todos los fallos devuelven el MISMO 401 (no se dice si falló la marca, el nonce o la firma).
    const nonce = c.req.header(CABECERA_NONCE) ?? '';
    const clave = c.req.header(CABECERA_IDEMPOTENCIA) ?? '';
    const marcaTexto = c.req.header(CABECERA_MARCA) ?? '';
    const firma = c.req.header(CABECERA_FIRMA) ?? '';
    const marca = /^\d{1,12}$/.test(marcaTexto) ? Number(marcaTexto) : Number.NaN;
    if (
      !RE_NONCE.test(nonce) ||
      !RE_CLAVE.test(clave) ||
      !Number.isFinite(marca) ||
      Math.abs(Math.floor(ahora / 1000) - marca) > VENTANA_MARCA_SEG
    ) {
      return falla(c, 401, 'unauthorized');
    }
    const huella = await huellaCuerpo(cuerpo);
    const datos = { metodo: 'POST', ruta: RUTA_INGESTA, marca, nonce, clave, huella };
    let valida = false;
    for (const s of deps.secretos) valida = (await verificarFirma(s, datos, firma)) || valida; // sin cortocircuito: tiempo parejo
    if (!valida) return falla(c, 401, 'unauthorized');

    // 4. Anti-reenvío: solo tras verificar la firma (un atacante sin clave no puede llenar la tabla de nonces).
    // El nonce se recuerda hasta que su marca deja de ser válida (marca + ventana).
    await deps.db.prepare('DELETE FROM ingesta_nonces WHERE caduca <= ?').bind(ahora).run();
    const nuevo = await deps.db
      .prepare('INSERT INTO ingesta_nonces (nonce, caduca) VALUES (?, ?) ON CONFLICT (nonce) DO NOTHING')
      .bind(nonce, (marca + VENTANA_MARCA_SEG + 1) * 1000) // ligado a la marca: nunca caduca antes que ella
      .run();
    if (nuevo.meta.changes === 0) return falla(c, 401, 'unauthorized');

    // 5. Contenido (ya autenticado, así que los detalles del error no regalan nada).
    let json: unknown;
    try {
      json = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(cuerpo));
    } catch {
      return falla(c, 400, 'invalid_json');
    }
    const lote = LoteIngestaSchema.safeParse(json);
    if (!lote.success) return falla(c, 400, 'invalid_body');

    // 6. Idempotencia: misma clave y mismo cuerpo = ya recibido (200); misma clave y otro cuerpo = conflicto.
    if (enCurso.has(clave)) return falla(c, 409, 'in_progress');
    enCurso.add(clave);
    try {
      const previa = await deps.db
        .prepare('SELECT huella FROM ingesta_claves WHERE clave = ?')
        .bind(clave)
        .first<{ huella: string }>();
      if (previa) {
        return previa.huella === huella ? c.json({ status: 'duplicate' }, 200) : falla(c, 409, 'idempotency_conflict');
      }
      // Primero encolar y después anotar la clave: si el proceso muere en medio, el reintento del cliente encola otra vez
      // (el consumidor deduplica por clave) en vez de perder el lote.
      await deps.cola.enviar({ clave, recibido: new Date(ahora).toISOString(), lote: lote.data });
      await deps.db
        .prepare('INSERT INTO ingesta_claves (clave, huella, creada) VALUES (?, ?, ?)')
        .bind(clave, huella, ahora)
        .run();
      return c.json({ status: 'accepted', elementos: lote.data.elementos.length }, 202);
    } finally {
      enCurso.delete(clave);
    }
  });

  return app;
}

/** Limpieza diaria (docs/07 §6, «referencias internas caducadas»): claves de idempotencia de más de 7 días y nonces vencidos. */
export async function limpiarIngesta(db: AlmacenDatos, ahora: number): Promise<{ claves: number; nonces: number }> {
  const c = await db
    .prepare('DELETE FROM ingesta_claves WHERE creada <= ?')
    .bind(ahora - 7 * 86_400_000)
    .run();
  const n = await db.prepare('DELETE FROM ingesta_nonces WHERE caduca <= ?').bind(ahora).run();
  return { claves: c.meta.changes, nonces: n.meta.changes };
}
