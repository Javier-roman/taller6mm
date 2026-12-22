// Láminas horneadas del entorno: el manifiesto que escribe `apps/pipeline/blender/banco_entorno` y la URL con huella de cada
// archivo. Todo es modelado y render propio (T0, ilustrativo); no hay fotos ni modelos de terceros.
import type { Luz, Manifiesto } from './geometria';
import datos from './laminas/capas.json';

const archivos = import.meta.glob<string>('./laminas/*.webp', { eager: true, query: '?url', import: 'default' });

export const MANIFIESTO = datos as unknown as Manifiesto;

export function urlLamina(archivo: string): string | null {
  return archivos[`./laminas/${archivo}`] ?? null;
}
export const urlFondo = (luz: Luz): string => urlLamina(`fondo-${luz}.webp`) ?? '';

/** Réplicas que hoy tienen lámina base. El resto se enseña como lista (nunca con la lámina de otra). */
export const REPLICAS_ILUSTRADAS: ReadonlySet<string> = new Set(['carabina-ar-ejemplo']);
/** Cajas de cartón cerradas: lo que se ve cuando una pieza o una réplica no tiene ilustración todavía. */
export const CAJA_PIEZA = 'caja-pieza';
export const CAJA_REPLICA = 'caja-replica';
