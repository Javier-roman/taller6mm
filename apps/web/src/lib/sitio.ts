// Origen público de esta petición según `SITE_ORIGIN` del entorno (solo se importa desde páginas y endpoints).
import { env } from 'cloudflare:workers';
import { origenDelSitio } from './catalogo';

export const origenActual = (requestUrl: URL): string =>
  origenDelSitio((env as { SITE_ORIGIN?: string }).SITE_ORIGIN, requestUrl);
