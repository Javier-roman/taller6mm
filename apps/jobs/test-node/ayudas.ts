import { colaEnBaseDeDatos, relojManual } from '@taller6mm/platform';
import { BaseDeDatosNode } from '@taller6mm/platform/node';
import { z } from 'zod';
import { prepararBaseJobs } from '../src/nucleo/estado.ts';
import type { Registro } from '../src/nucleo/planificador.ts';

export const registroMudo = (): Registro & {
  eventos: { nivel: string; msg: string; extra?: Record<string, unknown> | undefined }[];
} => {
  const eventos: { nivel: string; msg: string; extra?: Record<string, unknown> | undefined }[] = [];
  return {
    eventos,
    info: (msg, extra) => void eventos.push({ nivel: 'info', msg, extra }),
    error: (msg, extra) => void eventos.push({ nivel: 'error', msg, extra }),
  };
};

export async function baseDePrueba() {
  const db = new BaseDeDatosNode();
  await prepararBaseJobs(db);
  return db;
}

export const CuerpoPrueba = z.object({ n: z.number() });
export async function colaDePrueba(maxIntentos = 3, arrendamientoSeg = 30) {
  const db = await baseDePrueba();
  const reloj = relojManual(Date.UTC(2026, 2, 1));
  const cola = colaEnBaseDeDatos(db, CuerpoPrueba, { nombre: 'prueba', maxIntentos, arrendamientoSeg }, reloj);
  return { db, reloj, cola };
}

/** `dormir` falso: avanza el reloj el tiempo pedido y cede el turno. */
export const dormirFalso = (reloj: { avanzar(ms: number): void }) => async (ms: number) => {
  reloj.avanzar(ms);
  await Promise.resolve();
};

/** Espera a una condición (sondeo) en vez de dormir un tiempo fijo: en un runner lento un `setTimeout` corto no basta. */
export async function esperarHasta(cond: () => boolean, ms = 5_000): Promise<void> {
  const limite = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > limite) throw new Error('esperarHasta: la condición no se cumplió a tiempo');
    await new Promise((r) => setTimeout(r, 5));
  }
}
