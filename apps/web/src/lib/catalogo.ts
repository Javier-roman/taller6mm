// Puente entre el Worker y las consultas del catálogo: bases D1 y URLs absolutas.
import type { Bases } from '@taller6mm/db/consultas';

interface Bindings {
  CORE: D1Database;
  BUSQUEDA: D1Database;
}

export const basesDe = (env: Bindings): Bases => ({ core: env.CORE, busqueda: env.BUSQUEDA });

/**
 * URL absoluta de una ruta. Todavía no hay dominio de producción (ADR-0008): se usa el origen de la
 * petición, que Cloudflare enruta por Host; no se inventa ninguno. Al lanzar, se fijará aquí.
 */
export const urlAbsoluta = (requestUrl: URL, ruta: string): string => new URL(ruta, requestUrl.origin).toString();

/** Las fichas cambian con las semillas, no con cada visita: caché corta del navegador y del borde. */
export const CACHE_FICHA = 'public, max-age=60, stale-while-revalidate=600';
