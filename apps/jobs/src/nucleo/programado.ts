// Trabajos programados (docs/07 §6). ADR-0008 fija UN solo cron cada 15 min por entorno y que el manejador decida qué
// trabajos tocan según la hora programada: eso es `despachar`, idéntico para el `scheduled()` de Cloudflare y para el
// planificador de Node. Los trabajos reales llegan con su fase; aquí van los que ya tienen sentido sin lógica de negocio.
import type { AlmacenDatos } from '@taller6mm/platform';
import { limpiarIngesta } from './ingesta.ts';
import type { EventoProgramado, Programacion, Registro } from './planificador.ts';

/** El cron único de los Workers (`triggers.crons`) y del planificador de Node. */
export const CRON_UNICO = '*/15 * * * *';

export type Frecuencia = '15min' | 'hora' | 'dia' | 'semana' | 'mes';
export interface TrabajoProgramado {
  readonly nombre: string;
  readonly frecuencia: Frecuencia;
  ejecutar(hora: Date): Promise<void>;
}

/** ¿Toca este trabajo en el hueco `hora`? Hora y día en UTC; la semana, el lunes; el mes, el día 1. */
export function toca(frecuencia: Frecuencia, hora: Date): boolean {
  const primerHueco = hora.getUTCMinutes() < 15;
  switch (frecuencia) {
    case '15min':
      return true;
    case 'hora':
      return primerHueco;
    case 'dia':
      return primerHueco && hora.getUTCHours() === 3; // 03:00 UTC: madrugada en España, poco tráfico
    case 'semana':
      return primerHueco && hora.getUTCHours() === 3 && hora.getUTCDay() === 1;
    case 'mes':
      return primerHueco && hora.getUTCHours() === 3 && hora.getUTCDate() === 1;
  }
}

/** Ejecuta los trabajos que tocan; uno que falla no impide a los demás. Lanza un error agregado al final si alguno falló. */
export async function despachar(
  trabajos: readonly TrabajoProgramado[],
  evento: EventoProgramado,
  registro: Registro,
): Promise<void> {
  const hora = new Date(evento.horaProgramada);
  const fallos: string[] = [];
  for (const t of trabajos) {
    if (!toca(t.frecuencia, hora)) continue;
    try {
      await t.ejecutar(hora);
    } catch (e) {
      fallos.push(t.nombre);
      registro.error('trabajo_fallido', { trabajo: t.nombre, error: e instanceof Error ? e.message : String(e) });
    }
  }
  if (fallos.length > 0) throw new Error(`fallaron: ${fallos.join(', ')}`);
}

export function trabajosPorDefecto(db: AlmacenDatos, ahora: () => number, registro: Registro): TrabajoProgramado[] {
  return [
    {
      nombre: 'limpieza-ingesta',
      frecuencia: 'dia',
      async ejecutar() {
        registro.info('limpieza_ingesta', await limpiarIngesta(db, ahora()));
      },
    },
  ];
}

export function programacionUnica(trabajos: readonly TrabajoProgramado[], registro: Registro): Programacion {
  return { nombre: 'jobs', cron: CRON_UNICO, ejecutar: (evento) => despachar(trabajos, evento, registro) };
}
