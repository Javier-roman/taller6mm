// Cola de mensajes. Dos formas de consumir, igual que en Cloudflare:
// - `Cola<T>` (productor): enviar. La implementan Cloudflare Queues y la cola en base de datos.
// - `ColaConsumible<T>` (pull): además, recibir. Solo la cola en base de datos (Cloudflare empuja los lotes a `queue()`).
// Entrega «al menos una vez»: un mensaje no confirmado vuelve a estar disponible. Los cuerpos se validan con Zod al
// enviar y al recibir.
import { z } from 'zod';
import type { AlmacenDatos, Reloj } from './contratos.ts';

export interface OpcionesEnvio {
  /** Segundos hasta que el mensaje es visible. */
  retrasoSeg?: number;
}
export interface Cola<T> {
  enviar(cuerpo: T, opciones?: OpcionesEnvio): Promise<void>;
  enviarLote(cuerpos: readonly T[], opciones?: OpcionesEnvio): Promise<void>;
}
export interface MensajeCola<T> {
  readonly id: string;
  readonly cuerpo: T;
  /** Entregas hasta ahora, contando esta (la primera vale 1). */
  readonly intentos: number;
  ack(): Promise<void>;
  reintentar(opciones?: OpcionesEnvio): Promise<void>;
}
export interface ColaConsumible<T> extends Cola<T> {
  recibir(max: number): Promise<MensajeCola<T>[]>;
}

export const OpcionesColaSchema = z.object({
  nombre: z.string().regex(/^[a-z][a-z0-9-]{0,62}$/),
  /** Entregas máximas antes de pasar el mensaje a «muerto». */
  maxIntentos: z.number().int().min(1).max(100).default(3),
  /** Tiempo que un mensaje recibido queda invisible: si no se confirma, vuelve a entregarse. */
  arrendamientoSeg: z.number().int().min(1).max(86_400).default(30),
});
export type OpcionesCola = z.input<typeof OpcionesColaSchema>;

const RetrasoSchema = z
  .number()
  .int()
  .min(0)
  .max(86_400 * 14)
  .default(0);
const retraso = (o?: OpcionesEnvio): number => RetrasoSchema.parse(o?.retrasoSeg);

/** Esquema de la tabla. Vive aquí (no en `packages/db`) mientras ningún servicio use la cola: sin migración todavía. */
export const ESQUEMA_COLA: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS cola_mensajes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cola TEXT NOT NULL,
    cuerpo TEXT NOT NULL,
    intentos INTEGER NOT NULL DEFAULT 0,
    visible_desde INTEGER NOT NULL,
    estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'muerto')),
    creado INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS cola_mensajes_listos ON cola_mensajes (cola, estado, visible_desde, id)',
];

export async function crearEsquemaCola(db: AlmacenDatos): Promise<void> {
  for (const sql of ESQUEMA_COLA) await db.prepare(sql).run();
}

interface FilaCola {
  id: number;
  cuerpo: string;
  intentos: number;
}

/**
 * Cola sobre una tabla del `AlmacenDatos` (D1 o SQLite de Node: el mismo código y la misma batería).
 * Recibir es una sola sentencia `UPDATE … RETURNING`, atómica en SQLite: dos consumidores no reciben el mismo mensaje.
 */
export function colaEnBaseDeDatos<T>(
  db: AlmacenDatos,
  esquema: z.ZodType<T>,
  opciones: OpcionesCola,
  reloj: Reloj,
): ColaConsumible<T> & { muertos(): Promise<number> } {
  const cfg = OpcionesColaSchema.parse(opciones);
  const insertar = async (cuerpos: readonly T[], o?: OpcionesEnvio) => {
    const ahora = reloj.ahora();
    const visible = ahora + retraso(o) * 1000;
    const sentencias = cuerpos.map((c) =>
      db
        .prepare('INSERT INTO cola_mensajes (cola, cuerpo, visible_desde, creado) VALUES (?, ?, ?, ?)')
        .bind(cfg.nombre, JSON.stringify(esquema.parse(c)), visible, ahora),
    );
    if (sentencias.length > 0) await db.batch(sentencias);
  };

  return {
    enviar: (cuerpo, o) => insertar([cuerpo], o),
    enviarLote: (cuerpos, o) => insertar(cuerpos, o),

    async recibir(max) {
      const tope = z.number().int().min(1).max(100).parse(max);
      const ahora = reloj.ahora();
      // Mensajes cuyo plazo venció habiendo agotado los intentos: no se vuelven a entregar.
      await db
        .prepare(
          `UPDATE cola_mensajes SET estado = 'muerto'
           WHERE cola = ? AND estado = 'pendiente' AND visible_desde <= ? AND intentos >= ?`,
        )
        .bind(cfg.nombre, ahora, cfg.maxIntentos)
        .run();
      const { results } = await db
        .prepare(
          `UPDATE cola_mensajes SET intentos = intentos + 1, visible_desde = ?
           WHERE id IN (
             SELECT id FROM cola_mensajes
             WHERE cola = ? AND estado = 'pendiente' AND visible_desde <= ?
             ORDER BY visible_desde, id LIMIT ?)
           RETURNING id, cuerpo, intentos`,
        )
        .bind(ahora + cfg.arrendamientoSeg * 1000, cfg.nombre, ahora, tope)
        .all<FilaCola>();
      return results
        .sort((a, b) => a.id - b.id)
        .map((fila): MensajeCola<T> => {
          return {
            id: String(fila.id),
            cuerpo: esquema.parse(JSON.parse(fila.cuerpo)),
            intentos: fila.intentos,
            ack: async () => {
              await db.prepare('DELETE FROM cola_mensajes WHERE id = ?').bind(fila.id).run();
            },
            reintentar: async (o) => {
              await db
                .prepare('UPDATE cola_mensajes SET visible_desde = ? WHERE id = ?')
                .bind(reloj.ahora() + retraso(o) * 1000, fila.id)
                .run();
            },
          };
        });
    },

    async muertos() {
      const fila = await db
        .prepare(`SELECT COUNT(*) AS n FROM cola_mensajes WHERE cola = ? AND estado = 'muerto'`)
        .bind(cfg.nombre)
        .first<{ n: number }>();
      return fila?.n ?? 0;
    },
  };
}
