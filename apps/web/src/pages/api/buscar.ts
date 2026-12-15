// GET /api/buscar: búsqueda del catálogo en JSON. Solo lectura y pública, sin datos personales.
// Validación con Zod (parámetros acotados), respuesta acotada (≤ 20 filas) y límite de ritmo por cliente
// (src/middleware.ts, que cubre también HEAD, porque ambos consultan D1).

import { buscar, leerParametros } from '@taller6mm/db/consultas';
import type { APIRoute } from 'astro';
import { entorno } from '#entorno';
import { basesDe } from '../../lib/catalogo';

export const prerender = false;

const json = (cuerpo: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...extra },
  });

export const GET: APIRoute = async ({ url }) => {
  const params = leerParametros(url.searchParams);
  if (!params.success) {
    return json(
      {
        error: 'Parámetros no válidos',
        detalle: params.error.issues.map((i) => ({ campo: i.path.join('.'), mensaje: i.message })),
      },
      400,
      { 'cache-control': 'no-store' },
    );
  }
  try {
    return json(await buscar(basesDe(entorno()), params.data, entorno().ENVIRONMENT), 200, {
      'cache-control': 'public, max-age=30',
    });
  } catch (error) {
    // Sin detalles en la respuesta ni datos personales en el log (docs/08 §6.3).
    console.error('api/buscar: fallo de consulta', error instanceof Error ? error.name : typeof error);
    return json({ error: 'No se ha podido buscar. Inténtalo de nuevo en unos minutos.' }, 500, {
      'cache-control': 'no-store',
    });
  }
};

/** HEAD (monitores): lo mismo que GET; el servidor retira el cuerpo. */
export const HEAD: APIRoute = (contexto) => GET(contexto);

/** Cualquier otro método: 405 (la API es solo de lectura). */
export const ALL: APIRoute = () =>
  json({ error: 'Método no permitido' }, 405, { allow: 'GET, HEAD', 'cache-control': 'no-store' });
