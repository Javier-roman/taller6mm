// Implementaciones de Cloudflare de la capa de plataforma. Interfaces estructurales mínimas (`*Like`) en vez de los
// tipos de `@cloudflare/workers-types`: este paquete no depende de ellos y los bindings reales encajan tal cual.
import type { z } from 'zod';
import { validarClave, validarPrefijo } from './clave.ts';
import type { Cola, MensajeCola, OpcionesEnvio } from './cola.ts';
import type { AlmacenDatos, AlmacenObjetos, ObjetoLeido } from './contratos.ts';

/** D1: `D1Database` ya cumple `AlmacenDatos` por estructura. Esta función existe para que el borde lo declare y el compilador lo compruebe. */
export const desdeD1 = (d1: AlmacenDatos): AlmacenDatos => d1;

export interface R2Like {
  get(clave: string): Promise<ObjetoLeido | null>;
  head(clave: string): Promise<{ httpEtag: string; size: number } | null>;
  put(clave: string, valor: Uint8Array | string): Promise<unknown>;
  delete(clave: string): Promise<void>;
  list(opciones?: { prefix?: string; limit?: number }): Promise<{ objects: { key: string }[]; truncated: boolean }>;
}

/** R2 con la misma política de claves que el sistema de ficheros. */
export function desdeR2(bucket: R2Like): AlmacenObjetos {
  return {
    get: async (clave) => bucket.get(validarClave(clave)),
    head: async (clave) => bucket.head(validarClave(clave)),
    async put(clave, valor) {
      await bucket.put(validarClave(clave), valor);
    },
    delete: async (clave) => bucket.delete(validarClave(clave)),
    async list(opciones) {
      const limit = opciones?.limit ?? 1000;
      const r = await bucket.list({ prefix: validarPrefijo(opciones?.prefix ?? ''), limit });
      return { claves: r.objects.map((o) => o.key), truncada: r.truncated };
    },
  };
}

// ── Cloudflare Queues ───────────────────────────────────────────────────────────────────────────────────────
export interface QueueLike {
  send(cuerpo: unknown, opciones?: { delaySeconds?: number }): Promise<void>;
  sendBatch(mensajes: Iterable<{ body: unknown; delaySeconds?: number }>): Promise<void>;
}
export interface MensajeColaLike {
  readonly id: string;
  readonly body: unknown;
  readonly attempts: number;
  ack(): void;
  retry(opciones?: { delaySeconds?: number }): void;
}

/** Productor: valida el cuerpo con Zod antes de enviarlo. */
export function colaDeCloudflare<T>(queue: QueueLike, esquema: z.ZodType<T>): Cola<T> {
  const retraso = (o?: OpcionesEnvio) => (o?.retrasoSeg ? { delaySeconds: o.retrasoSeg } : {});
  return {
    enviar: async (cuerpo, o) => queue.send(esquema.parse(cuerpo), retraso(o)),
    enviarLote: async (cuerpos, o) => queue.sendBatch(cuerpos.map((c) => ({ body: esquema.parse(c), ...retraso(o) }))),
  };
}

/** Consumidor: adapta el lote que Cloudflare entrega a `queue()` a la misma forma que la cola en base de datos. */
export function mensajesDeLote<T>(mensajes: readonly MensajeColaLike[], esquema: z.ZodType<T>): MensajeCola<T>[] {
  return mensajes.map((m) => ({
    id: m.id,
    cuerpo: esquema.parse(m.body),
    intentos: m.attempts,
    ack: async () => m.ack(),
    reintentar: async (o) => m.retry(o?.retrasoSeg ? { delaySeconds: o.retrasoSeg } : undefined),
  }));
}
