// Punto de entrada del Worker `web` (wrangler.jsonc → main): el handler del adaptador de Astro más
// las cabeceras de seguridad en TODAS las respuestas. Va aquí y no en un middleware porque Astro
// genera algunas respuestas fuera de los middlewares: el 403 de checkOrigin, los 500 por excepción
// y los 404 con página de error prerenderizada (revisión de seguridad de S4, hallazgo B1).
// Los estáticos no pasan por aquí: llevan las mismas cabeceras por `public/_headers`.
import { handle } from '@astrojs/cloudflare/handler';
import { ReplicasWebSchema } from '@taller6mm/domain';
import manifiestoVistas from './components/armeria/vistas.json';
import replicasWeb from './components/replicas/replicas-web.json';
import { clavesPermitidas, servirReplica } from './lib/replicas-web';
import { applySecurityHeaders } from './lib/security-headers';
import { clavesDelManifiesto, servirVista } from './lib/vistas';

const VISTAS_PERMITIDAS = clavesDelManifiesto(manifiestoVistas);

// Modelos y vistas de las fichas de réplica: la lista blanca depende del entorno (en producción, solo `publico`).
const DATOS_REPLICAS = ReplicasWebSchema.parse(replicasWeb);
const replicasPermitidas = new Map<string, ReadonlySet<string>>();
const permitidasEn = (entorno: string | undefined) => {
  const clave = entorno === 'local' || entorno === 'preview' ? entorno : 'production';
  let lista = replicasPermitidas.get(clave);
  if (!lista) {
    lista = clavesPermitidas(DATOS_REPLICAS, clave);
    replicasPermitidas.set(clave, lista);
  }
  return lista;
};

const internalError = () =>
  new Response('Error interno. Inténtalo de nuevo en unos minutos.', {
    status: 500,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });

export default {
  async fetch(request, env, ctx) {
    let response: Response;
    try {
      // Pases horneados de La Armería: desde R2 con caché inmutable; si no están, sigue la cadena normal.
      response =
        (await servirVista(request, env.VISTAS, VISTAS_PERMITIDAS)) ??
        (await servirReplica(request, env.VISTAS, permitidasEn(env.ENVIRONMENT))) ??
        (await handle(request, env, ctx));
    } catch (error) {
      // Sin detalles en la respuesta ni datos personales en el log (docs/08 §6.3).
      console.error('web: excepción no controlada', error instanceof Error ? error.name : typeof error);
      response = internalError();
    }
    // Un WebSocket aceptado (101) no admite cambiar la respuesta.
    if (response.status === 101) return response;
    const secured = new Response(response.body, response);
    applySecurityHeaders(secured.headers, env.ENVIRONMENT);
    return secured;
  },
} satisfies ExportedHandler<Env>;
