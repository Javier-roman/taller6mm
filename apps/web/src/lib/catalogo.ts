// Puente entre el Worker y las consultas del catálogo: bases D1 y URLs absolutas.
import type { Bases } from '@taller6mm/db/consultas';
import type { AlmacenDatos } from '@taller6mm/platform';

interface Bindings {
  CORE: AlmacenDatos;
  BUSQUEDA: AlmacenDatos;
}

export const basesDe = (env: Bindings): Bases => ({ core: env.CORE, busqueda: env.BUSQUEDA });

/**
 * Origen público del sitio (B3 de la revisión de seguridad): `SITE_ORIGIN` por entorno (wrangler.jsonc), que
 * debe ser una URL https o, solo en local, http. Si no está o no es válida, se usa el origen de la petición:
 * no se inventa ningún dominio mientras no exista el de producción (ADR-0008). En producción, `SITE_ORIGIN`
 * es obligatorio (el Worker lo avisa en el log).
 */
export function origenDelSitio(siteOrigin: string | undefined, requestUrl: URL): string {
  if (siteOrigin) {
    try {
      const u = new URL(siteOrigin);
      if (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)))
        return u.origin;
    } catch {
      // Valor inválido: se cae al origen de la petición.
    }
  }
  return requestUrl.origin;
}

/** URL absoluta de una ruta sobre el origen del sitio. */
export const urlAbsoluta = (origen: string, ruta: string): string => new URL(ruta, origen).toString();

/** Las fichas cambian con las semillas, no con cada visita: caché corta del navegador y del borde. */
export const CACHE_FICHA = 'public, max-age=60, stale-while-revalidate=600';
