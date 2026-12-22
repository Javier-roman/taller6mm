// Protección contra la extracción automática (docs/08 §6.4): piezas compartidas por el Worker y el servidor Node.
// Sin E/S propia: reciben lo que necesitan del entorno.
import type { LimitadorRitmo } from '@taller6mm/platform';
import { frenarSiProcede, limiteEnMemoria, type NombreLimite, secretoDeRitmo } from './ritmo';

/** Lo que hace falta del entorno para frenar assets (subconjunto de `EntornoWeb`). */
export interface EntornoFreno {
  readonly ENVIRONMENT: string;
  readonly RITMO_SECRET: string | undefined;
  readonly cabeceraIpCliente: string;
  readonly limitadorRitmo: ((nombre: NombreLimite) => LimitadorRitmo) | undefined;
}

/**
 * Freno de ritmo de los assets (límite `activos`, falla cerrado con respaldo en memoria). Solo se aplica a peticiones con IP de cliente.
 */
export function frenadorDeActivos(ent: EntornoFreno): (request: Request) => Promise<Response | null> {
  return async (request) => {
    // Sin IP de cliente (local, pruebas) todo cuenta como la clave `anon` y se frenaría a todos juntos: no se aplica. Se decide
    // por la IP y no por el nombre del entorno (el de primer nivel de wrangler es `local`: un deploy sin entorno quedaría abierto).
    if (!request.headers.get(ent.cabeceraIpCliente)) return null;
    const limite = ent.limitadorRitmo?.('activos') ?? limiteEnMemoria('activos');
    return frenarSiProcede(
      request,
      limite,
      secretoDeRitmo(ent.RITMO_SECRET),
      Date.now(),
      ent.cabeceraIpCliente,
      'activos',
    );
  };
}

/**
 * Origen público configurado (`SITE_ORIGIN`) si es válido: `https`, o `http` solo en localhost. Sin él, `undefined`:
 * no se inventa un origen a partir de la petición cuando el servidor está detrás de un proxy.
 */
export function origenConfigurado(siteOrigin: string | undefined): string | undefined {
  if (!siteOrigin) return undefined;
  try {
    const u = new URL(siteOrigin);
    const local = u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname);
    return u.protocol === 'https:' || local ? u.origin : undefined;
  } catch {
    return undefined;
  }
}

export type ContactoLegal = { readonly tipo: 'correo'; readonly correo: string } | { readonly tipo: 'repositorio' };

/**
 * Canal de avisos de terceros y retirada de contenido. Es configuración (`CONTACTO_LEGAL`), nunca un dato del repositorio:
 * sin una dirección con forma de correo se usa el canal público del repositorio.
 */
export function contactoLegal(valor: string | undefined): ContactoLegal {
  const v = valor?.trim() ?? '';
  return v.length <= 254 && /^[^\s@<>"'()\\,;:?&=#%/]+@[^\s@<>"'()\\,;:?&=#%/]+\.[^\s@<>"'()\\,;:?&=#%/]+$/.test(v)
    ? { tipo: 'correo', correo: v }
    : { tipo: 'repositorio' };
}
