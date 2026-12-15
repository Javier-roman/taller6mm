// Límite de ritmo de las rutas públicas que consultan D1 (revisión de seguridad de C3, A1): búsqueda, API de
// búsqueda, fichas y sitemap. Cada petición cuesta lecturas del plan gratuito de D1; sin freno, una sola IP
// podría agotar el cupo diario. Es un freno de mejor esfuerzo por isolate (ver src/lib/ritmo.ts).

import { defineMiddleware } from 'astro:middleware';
import { entorno } from '#entorno';
import { frenarSiProcede, limiteDeRuta, nombreLimiteDeRuta, secretoDeRitmo } from './lib/ritmo';

export const onRequest = defineMiddleware(async ({ request, url }, next) => {
  const nombre = nombreLimiteDeRuta(url.pathname);
  if (nombre) {
    const ent = entorno();
    const limite = ent.limitadorRitmo?.(nombre) ?? limiteDeRuta(url.pathname);
    if (!limite) return next();
    const secreto = secretoDeRitmo(ent.RITMO_SECRET);
    const frenada = await frenarSiProcede(request, limite, secreto, Date.now(), ent.cabeceraIpCliente);
    if (frenada) return frenada;
  }
  return next();
});
