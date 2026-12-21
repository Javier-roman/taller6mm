// Punto de entrada del Worker `web` (wrangler.jsonc → main): el handler del adaptador de Astro más
// las cabeceras de seguridad en TODAS las respuestas. Va aquí y no en un middleware porque Astro
// genera algunas respuestas fuera de los middlewares: el 403 de checkOrigin, los 500 por excepción
// y los 404 con página de error prerenderizada (revisión de seguridad de S4, hallazgo B1).
// Los estáticos no pasan por aquí: llevan las mismas cabeceras por `public/_headers`.
// La cadena (objetos públicos, error 500, cabeceras) es la misma que usa el servidor Node: lib/servidor-comun.ts.
import { handle } from '@astrojs/cloudflare/handler';
import { entorno } from './entorno/cloudflare';
import { frenadorDeActivos, origenConfigurado } from './lib/proteccion';
import { responder } from './lib/servidor-comun';

export default {
  async fetch(request, env, ctx) {
    // `entorno()` lee el `env` de la petición en curso (cloudflare:workers): se compone aquí, no al cargar el módulo.
    const ent = entorno();
    return responder(
      request,
      {
        vistas: env.VISTAS,
        entorno: env.ENVIRONMENT,
        origen: origenConfigurado(ent.SITE_ORIGIN),
        frenar: frenadorDeActivos(ent),
      },
      () => handle(request, env, ctx),
    );
  },
} satisfies ExportedHandler<Env>;
