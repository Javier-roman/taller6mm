// Composición del entorno en Cloudflare Workers: los bindings de wrangler tal cual (D1 y R2 ya cumplen los contratos).
// Es el único archivo de la web que importa `cloudflare:workers`.
import { env } from 'cloudflare:workers';
import { relojSistema } from '@taller6mm/platform';
import { CABECERA_IP_CLOUDFLARE } from '../lib/ritmo';
import type { EntornoWeb } from './tipos';

/** Se compone en cada llamada: `env` es el de la petición en curso. */
export function entorno(): EntornoWeb {
  const extra = env as { SITE_ORIGIN?: string; RITMO_SECRET?: string; TRASTIENDA_SECRET?: string };
  return {
    CORE: env.CORE,
    MERCADO: env.MERCADO,
    BUSQUEDA: env.BUSQUEDA,
    VISTAS: env.VISTAS,
    ENVIRONMENT: env.ENVIRONMENT,
    SITE_ORIGIN: extra.SITE_ORIGIN,
    RITMO_SECRET: extra.RITMO_SECRET,
    TRASTIENDA_SECRET: extra.TRASTIENDA_SECRET,
    reloj: relojSistema,
    cabeceraIpCliente: CABECERA_IP_CLOUDFLARE,
    limitadorRitmo: undefined, // el contador en memoria del isolate (lib/ritmo.ts)
  };
}
