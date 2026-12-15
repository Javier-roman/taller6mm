// Consumidor de una cola en base de datos (servidor propio, ADR-0013 M3c). Equivale al `queue()` de un Worker, pero aquí
// el proceso PIDE los mensajes (pull) en vez de recibirlos empujados. Garantías (y no-garantías) en el addendum M3c:
//  - «Al menos una vez»: el manejador debe ser idempotente (los mensajes llevan clave de idempotencia).
//  - Reintentos con retroceso exponencial; tras `maxIntentos` entregas el mensaje pasa a «muerto» y no se vuelve a entregar.
//  - Concurrencia acotada; un manejador que falla o se cuelga NO tumba el proceso (se registra y se reintenta).
//  - Cierre ordenado: `detener()` no recibe más lotes y espera a que acabe el que está en curso.
import type { ColaConsumible, MensajeCola, Reloj } from '@taller6mm/platform';
import type { Registro } from './planificador.ts';

export interface ContextoMensaje {
  readonly id: string;
  readonly intentos: number;
  /** Se aborta si el manejador tarda más que el plazo (el mensaje volvería a entregarse a otro consumidor). */
  readonly signal: AbortSignal;
}
export type Manejador<T> = (cuerpo: T, contexto: ContextoMensaje) => Promise<void>;

export interface OpcionesConsumidor<T> {
  cola: ColaConsumible<T> & { muertos(): Promise<number> };
  manejar: Manejador<T>;
  reloj: Reloj;
  registro: Registro;
  /** Máximo de mensajes tratados a la vez. */
  concurrencia?: number;
  /** Mensajes pedidos por vuelta. */
  lote?: number;
  /** Entregas máximas: debe coincidir con `maxIntentos` de la cola. */
  maxIntentos: number;
  /** Retroceso exponencial: base · 2^(intentos-1), con tope. */
  retrocesoBaseSeg?: number;
  retrocesoMaxSeg?: number;
  /** Plazo del manejador (ms). Debe ser menor que el arrendamiento de la cola. */
  plazoManejadorMs: number;
  /** Espera entre vueltas cuando la cola está vacía. */
  esperaVaciaMs?: number;
  /** Espera de las vueltas (tests): por defecto `setTimeout`. Debe poder cancelarse con la señal. */
  dormir?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Temporizador del plazo del manejador (tests): aparte de `dormir` para poder falsear cada uno por separado. */
  dormirPlazo?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export interface Consumidor {
  /** Una vuelta: pide un lote y lo trata. Devuelve cuántos mensajes llegaron. Nunca rechaza. */
  procesarLote(): Promise<number>;
  iniciar(): void;
  detener(): Promise<void>;
}

export const dormirReal = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const t = setTimeout(done, ms);
    function done() {
      clearTimeout(t);
      signal?.removeEventListener('abort', done);
      resolve();
    }
    signal?.addEventListener('abort', done, { once: true });
  });

const mensajeDe = (e: unknown): string => (e instanceof Error ? `${e.name}: ${e.message}` : String(e)).slice(0, 300);

export function crearConsumidor<T>(o: OpcionesConsumidor<T>): Consumidor {
  const concurrencia = Math.max(1, o.concurrencia ?? 4);
  const lote = Math.min(100, Math.max(1, o.lote ?? 10));
  const base = o.retrocesoBaseSeg ?? 5;
  const tope = o.retrocesoMaxSeg ?? 900;
  const espera = o.esperaVaciaMs ?? 1000;
  const dormir = o.dormir ?? dormirReal;
  const dormirPlazo = o.dormirPlazo ?? dormirReal;
  const parada = new AbortController();
  let bucle: Promise<void> | undefined;
  let vuelta: Promise<number> | undefined;

  const tratar = async (m: MensajeCola<T>): Promise<void> => {
    const plazo = new AbortController();
    const cortar = dormirPlazo(o.plazoManejadorMs, plazo.signal).then(() => {
      if (plazo.signal.aborted) return;
      plazo.abort();
      throw new Error(`plazo del manejador agotado (${o.plazoManejadorMs} ms)`);
    });
    try {
      // El manejador puede lanzar de forma síncrona: `Promise.resolve().then` lo convierte en rechazo.
      const trabajo = Promise.resolve().then(() =>
        o.manejar(m.cuerpo, { id: m.id, intentos: m.intentos, signal: plazo.signal }),
      );
      await Promise.race([trabajo, cortar]);
      plazo.abort(); // libera el temporizador del plazo
      await m.ack();
    } catch (e) {
      plazo.abort();
      const ultimo = m.intentos >= o.maxIntentos;
      o.registro.error(ultimo ? 'mensaje_muerto' : 'mensaje_fallido', {
        id: m.id,
        intentos: m.intentos,
        error: mensajeDe(e),
      });
      try {
        // En el último intento visible ya: la siguiente vuelta lo marca «muerto» en vez de esperar el retroceso.
        const retrasoSeg = ultimo ? 0 : Math.min(tope, base * 2 ** (m.intentos - 1));
        await m.reintentar({ retrasoSeg });
      } catch (e2) {
        // Si ni siquiera se puede reprogramar, el arrendamiento vencerá y volverá a entregarse.
        o.registro.error('reintento_no_registrado', { id: m.id, error: mensajeDe(e2) });
      }
    }
  };

  const procesarLote = async (): Promise<number> => {
    try {
      const mensajes = await o.cola.recibir(lote);
      let siguiente = 0;
      const trabajador = async () => {
        for (let m = mensajes[siguiente++]; m; m = mensajes[siguiente++]) await tratar(m);
      };
      await Promise.all(Array.from({ length: Math.min(concurrencia, mensajes.length) }, trabajador));
      return mensajes.length;
    } catch (e) {
      o.registro.error('consumidor_vuelta_fallida', { error: mensajeDe(e) });
      return -1;
    }
  };

  const ejecutarVuelta = (): Promise<number> => {
    vuelta = procesarLote();
    return vuelta;
  };

  return {
    procesarLote: ejecutarVuelta,
    iniciar() {
      if (bucle) return;
      bucle = (async () => {
        let fallos = 0;
        while (!parada.signal.aborted) {
          const n = await ejecutarVuelta();
          if (n > 0) {
            fallos = 0;
            const muertos = await o.cola.muertos().catch(() => 0);
            if (muertos > 0) o.registro.info('cola_muertos', { muertos });
            continue;
          }
          // Vacía (0) o error de la vuelta (-1: base ocupada…): espera, y en caso de error con retroceso para no machacar.
          fallos = n < 0 ? Math.min(fallos + 1, 6) : 0;
          await dormir(espera * 2 ** fallos, parada.signal);
        }
      })();
    },
    async detener() {
      parada.abort();
      await bucle;
      await vuelta;
    },
  };
}
