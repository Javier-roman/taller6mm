// Origen público de esta petición según `SITE_ORIGIN` del entorno (solo se importa desde páginas y endpoints).
import { entorno } from '#entorno';
import { origenDelSitio } from './catalogo';

export const origenActual = (requestUrl: URL): string => origenDelSitio(entorno().SITE_ORIGIN, requestUrl);
