// POST /trastienda/salir: cierra la sesión (revocación en la base y cookie fuera). El middleware ya exigió sesión, origen y CSRF.
import type { APIRoute } from 'astro';
import { salir } from '../../lib/trastienda-glue';

export const prerender = false;

export const POST: APIRoute = async (ctx) => {
  await salir(ctx);
  return new Response(null, { status: 303, headers: { location: '/trastienda/entrar' } });
};
