// Planificador de cron en proceso (servidor propio, ADR-0013 M3c). Equivale al `scheduled()` de un Worker con Cron Triggers,
// con estas diferencias que importan (detalle en el addendum M3c de ADR-0013):
//  - UN proceso: la exclusión mutua es en memoria; con dos procesos sobre la misma base se ejecutarían los dos.
//  - Recuperación: si el proceso estuvo parado, al volver ejecuta UNA vez el último hueco perdido (no uno por cada hueco).
//  - Sin garantías de puntualidad: se comprueba cada `intervaloMs` (15 s por defecto), no al segundo exacto.
// Lógica pura sobre `AlmacenDatos` y `Reloj`: el temporizador real solo lo arma `iniciar()`; los tests llaman a `tick()`.
import type { AlmacenDatos, Reloj } from '@taller6mm/platform';
import { type Cron, parsearCron, proximaEjecucion } from './cron.ts';

export interface EventoProgramado {
  /** Hueco del reloj que toca (ms, minuto exacto), no el instante en que arrancó: igual que `scheduledTime` de Cloudflare. */
  readonly horaProgramada: number;
  readonly cron: string;
}
export interface Programacion {
  readonly nombre: string;
  readonly cron: string;
  ejecutar(evento: EventoProgramado): Promise<void>;
}
export interface Registro {
  info(msg: string, extra?: Record<string, unknown>): void;
  error(msg: string, extra?: Record<string, unknown>): void;
}

interface Fila {
  programada: number;
}

export interface Planificador {
  /** Lanza lo que toque y espera a que acabe lo lanzado ahora. Nunca rechaza: un trabajo que falla se registra. */
  tick(): Promise<void>;
  iniciar(intervaloMs?: number): void;
  /** Para el temporizador y espera a que terminen los trabajos en curso. */
  detener(): Promise<void>;
  enCurso(): string[];
}

const MAX_ERROR = 500;
const TOPE_HUECOS = 200_000;

export function crearPlanificador(opciones: {
  db: AlmacenDatos;
  reloj: Reloj;
  programaciones: readonly Programacion[];
  registro: Registro;
}): Planificador {
  const { db, reloj, registro } = opciones;
  const lista = opciones.programaciones.map((p) => ({ ...p, parseado: parsearCron(p.cron) as Cron }));
  const nombres = new Set<string>();
  for (const p of lista) {
    if (nombres.has(p.nombre)) throw new Error(`Programación duplicada: ${p.nombre}`);
    nombres.add(p.nombre);
  }
  const corriendo = new Map<string, Promise<void>>();
  let temporizador: ReturnType<typeof setInterval> | undefined;
  let inicializado: Promise<void> | undefined;
  let parado = false;

  /** Un proceso que murió a mitad deja `en_curso`: al arrancar se marca como interrumpido (y se ve en la base). */
  const inicializar = async () => {
    await db.prepare(`UPDATE cron_ejecuciones SET estado = 'interrumpido' WHERE estado = 'en_curso'`).run();
  };

  const ultimoHueco = (cron: Cron, desde: number, ahora: number): number => {
    let hueco = desde;
    for (let i = 0; i < TOPE_HUECOS; i++) {
      const sig = proximaEjecucion(cron, hueco);
      if (sig > ahora) return hueco;
      hueco = sig;
    }
    return hueco;
  };

  const ejecutar = async (p: (typeof lista)[number], hueco: number): Promise<void> => {
    const inicio = reloj.ahora();
    await db
      .prepare(
        `UPDATE cron_ejecuciones SET programada = ?, inicio = ?, fin = NULL, estado = 'en_curso', error = NULL, expresion = ? WHERE trabajo = ?`,
      )
      .bind(hueco, inicio, p.parseado.expresion, p.nombre)
      .run();
    let estado: 'ok' | 'error' = 'ok';
    let error: string | null = null;
    try {
      await p.ejecutar({ horaProgramada: hueco, cron: p.parseado.expresion });
    } catch (e) {
      estado = 'error';
      error = (e instanceof Error ? `${e.name}: ${e.message}` : String(e)).slice(0, MAX_ERROR);
      registro.error('cron_fallido', { trabajo: p.nombre, error });
    }
    await db
      .prepare(
        `UPDATE cron_ejecuciones SET fin = ?, estado = ?, error = ?, ejecuciones = ejecuciones + 1 WHERE trabajo = ?`,
      )
      .bind(reloj.ahora(), estado, error, p.nombre)
      .run();
    if (estado === 'ok') registro.info('cron_ok', { trabajo: p.nombre, ms: reloj.ahora() - inicio });
  };

  const revisar = async (p: (typeof lista)[number]): Promise<Promise<void> | undefined> => {
    const ahora = reloj.ahora();
    const fila = await db
      .prepare('SELECT programada FROM cron_ejecuciones WHERE trabajo = ?')
      .bind(p.nombre)
      .first<Fila>();
    if (!fila) {
      // Primera vez que se ve: se toma el instante actual como punto de partida (Cloudflare tampoco dispara al desplegar).
      await db
        .prepare('INSERT INTO cron_ejecuciones (trabajo, expresion, programada) VALUES (?, ?, ?)')
        .bind(p.nombre, p.parseado.expresion, ahora)
        .run();
      return undefined;
    }
    if (proximaEjecucion(p.parseado, fila.programada) > ahora) return undefined;
    // Exclusión mutua: si la anterior sigue en marcha, este hueco se salta (ya se recuperará con el siguiente).
    if (corriendo.has(p.nombre)) {
      registro.info('cron_solapado', { trabajo: p.nombre });
      return undefined;
    }
    const hueco = ultimoHueco(p.parseado, fila.programada, ahora);
    const promesa = ejecutar(p, hueco).finally(() => corriendo.delete(p.nombre));
    corriendo.set(p.nombre, promesa);
    return promesa;
  };

  const tick = async (): Promise<void> => {
    if (parado) return;
    try {
      inicializado ??= inicializar();
      await inicializado;
      const lanzadas: Promise<void>[] = [];
      for (const p of lista) {
        try {
          const r = await revisar(p);
          if (r) lanzadas.push(r);
        } catch (e) {
          registro.error('cron_revision_fallida', {
            trabajo: p.nombre,
            error: e instanceof Error ? e.message : String(e),
          });
        }
      }
      await Promise.allSettled(lanzadas);
    } catch (e) {
      registro.error('planificador_fallido', { error: e instanceof Error ? e.message : String(e) });
    }
  };

  return {
    tick,
    iniciar(intervaloMs = 15_000) {
      if (temporizador) return;
      temporizador = setInterval(() => void tick(), intervaloMs);
      void tick();
    },
    async detener() {
      parado = true;
      if (temporizador) clearInterval(temporizador);
      temporizador = undefined;
      await Promise.allSettled([...corriendo.values()]);
    },
    enCurso: () => [...corriendo.keys()],
  };
}
