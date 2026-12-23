// Láminas horneadas del entorno: el manifiesto que escribe `apps/pipeline/blender/banco_entorno` y la URL con huella de cada
// archivo. Todo es modelado y render propio (T0, ilustrativo); no hay fotos ni modelos de terceros.
import type { Luz, Manifiesto } from './geometria';
import datos from './laminas/capas.json';

const archivos = import.meta.glob<string>('./laminas/*.webp', { eager: true, query: '?url', import: 'default' });

export const MANIFIESTO = datos as unknown as Manifiesto;

export function urlLamina(archivo: string): string | null {
  return archivos[`./laminas/${archivo}`] ?? null;
}
/** El fondo; en la vista 3D, el mismo banco pero vacío (`fondo3d-*`) en cuanto esté horneado: allí los objetos son mallas. */
export const urlFondo = (luz: Luz, en3d = false): string =>
  (en3d ? urlLamina(`fondo3d-${luz}.webp`) : null) ?? urlLamina(`fondo-${luz}.webp`) ?? '';

/** Réplicas que hoy tienen lámina base. El resto se enseña como lista (nunca con la lámina de otra). */
export const REPLICAS_ILUSTRADAS: ReadonlySet<string> = new Set(['carabina-ar-ejemplo']);
/**
 * Plataformas con plantilla impresa en el tapete: el esquema T0 de su familia, para las réplicas reales sin lámina propia. No es
 * el dibujo de ninguna réplica y así se dice en pantalla.
 */
export const PLATAFORMAS_CON_PLANTILLA: ReadonlySet<string> = new Set(['m4a1']);
/** Cajas de cartón cerradas: lo que se ve cuando una pieza o una réplica no tiene ilustración todavía. */
export const CAJA_PIEZA = 'caja-pieza';
export const CAJA_REPLICA = 'caja-replica';
