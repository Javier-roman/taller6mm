// Manejador del consumidor de la cola `ingesta` en Node. Hoy solo deja un RECIBO idempotente de cada lote (la escritura de
// los cambios en `mercado` llega con la ingesta real, Fase 4). Reprocesar el mismo mensaje no duplica nada: la clave es única.
import type { AlmacenDatos, Reloj } from '@taller6mm/platform';
import type { MensajeIngesta } from './ingesta.ts';

export function manejarIngesta(db: AlmacenDatos, reloj: Reloj) {
  return async (m: MensajeIngesta): Promise<void> => {
    await db
      .prepare(
        'INSERT INTO ingesta_recibida (clave, fuente, elementos, recibida, procesada) VALUES (?, ?, ?, ?, ?) ON CONFLICT (clave) DO NOTHING',
      )
      .bind(m.clave, m.lote.fuente, m.lote.elementos.length, m.recibido, reloj.ahora())
      .run();
  };
}
