// Reloj inyectable: la lógica con plazos (colas, caducidades) recibe un `Reloj` y los tests lo controlan.
// Las funciones existentes con `ahora = Date.now()` por defecto se quedan como están.
import type { Reloj } from './contratos.ts';

export const relojSistema: Reloj = { ahora: () => Date.now() };

export interface RelojManual extends Reloj {
  avanzar(ms: number): void;
  fijar(ms: number): void;
}
export function relojManual(inicio = Date.UTC(2026, 0, 1)): RelojManual {
  let t = inicio;
  return {
    ahora: () => t,
    avanzar(ms) {
      if (!Number.isFinite(ms) || ms < 0) throw new RangeError('el reloj no retrocede');
      t += ms;
    },
    fijar(ms) {
      t = ms;
    },
  };
}

export const ahoraIso = (reloj: Reloj): string => new Date(reloj.ahora()).toISOString();
