// GET /api/v1/banco/catalogo?plataforma=<slug>: contrato de datos del Banco (ADR-0015). Ver `lib/banco-catalogo.ts`.
import { construirSnapshot } from '@taller6mm/db/banco';
import { soloPublico } from '@taller6mm/db/consultas';
import type { APIRoute } from 'astro';
import { entorno } from '#entorno';
import { responderCatalogo } from '../../../../lib/banco-catalogo';

export const prerender = false;

export const GET: APIRoute = ({ request, url }) => {
  const ent = entorno();
  return responderCatalogo(
    request,
    url,
    (plataforma) => construirSnapshot(ent.CORE, plataforma, ent.ENVIRONMENT),
    soloPublico(ent.ENVIRONMENT) ? 'publico' : 'previa',
  );
};

/** HEAD (monitores): lo mismo que GET; el servidor retira el cuerpo. */
export const HEAD: APIRoute = (contexto) => GET(contexto);

/** Cualquier otro método: 405 (la API es solo de lectura). */
export const ALL: APIRoute = () =>
  new Response(JSON.stringify({ error: 'Método no permitido' }), {
    status: 405,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'x-content-type-options': 'nosniff',
      allow: 'GET, HEAD',
      'cache-control': 'no-store',
    },
  });
