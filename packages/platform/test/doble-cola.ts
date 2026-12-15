// Doble de Cloudflare Queues para los tests: imita lo observable del servicio (retraso, reintentos con `retry`,
// `attempts` y descarte tras `max_retries`). NO es la cola real: workerd no entrega mensajes a un test sin consumidor
// desplegado. Prueba nuestro adaptador (`colaDeCloudflare` y `mensajesDeLote`), no a Cloudflare.
import type { MensajeColaLike, QueueLike } from '../src/cloudflare.ts';

interface Pendiente {
  id: string;
  body: unknown;
  attempts: number;
  visibleDesde: number;
  muerto: boolean;
}

export function dobleCloudflareQueue(ahora: () => number, maxIntentos: number) {
  const mensajes: Pendiente[] = [];
  let n = 0;
  const alta = (body: unknown, delaySeconds = 0) =>
    mensajes.push({ id: `m${++n}`, body, attempts: 0, visibleDesde: ahora() + delaySeconds * 1000, muerto: false });
  const queue: QueueLike = {
    async send(cuerpo, o) {
      alta(cuerpo, o?.delaySeconds);
    },
    async sendBatch(lote) {
      for (const m of lote) alta(m.body, m.delaySeconds);
    },
  };
  /** Lo que haría el runtime: entrega un lote con los mensajes visibles. */
  const entregarLote = (max: number): MensajeColaLike[] => {
    for (const m of mensajes) if (!m.muerto && m.visibleDesde <= ahora() && m.attempts >= maxIntentos) m.muerto = true;
    return mensajes
      .filter((m) => !m.muerto && m.visibleDesde <= ahora())
      .slice(0, max)
      .map((m) => {
        m.attempts += 1;
        // Mientras se procesa, no se vuelve a entregar.
        m.visibleDesde = Number.POSITIVE_INFINITY;
        return {
          id: m.id,
          body: m.body,
          attempts: m.attempts,
          ack: () => {
            mensajes.splice(mensajes.indexOf(m), 1);
          },
          retry: (o) => {
            m.visibleDesde = ahora() + (o?.delaySeconds ?? 0) * 1000;
          },
        };
      });
  };
  return { queue, entregarLote, muertos: () => mensajes.filter((m) => m.muerto).length };
}
