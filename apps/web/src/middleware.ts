// Límite de ritmo de las rutas públicas que consultan D1 (revisión de seguridad de C3, A1): búsqueda, API de
// búsqueda, fichas y sitemap. Cada petición cuesta lecturas del plan gratuito de D1; sin freno, una sola IP
// podría agotar el cupo diario. Es un freno de mejor esfuerzo por isolate (ver src/lib/ritmo.ts).

import { defineMiddleware } from 'astro:middleware';
import { env } from 'cloudflare:workers';
import { frenarSiProcede, limiteDeRuta, secretoDeRitmo } from './lib/ritmo';

export const onRequest = defineMiddleware(async ({ request, url }, next) => {
  const limite = limiteDeRuta(url.pathname);
  if (limite) {
    const secreto = secretoDeRitmo((env as { RITMO_SECRET?: string }).RITMO_SECRET);
    const frenada = await frenarSiProcede(request, limite, secreto);
    if (frenada) return frenada;
  }
  return next();
});
