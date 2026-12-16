// GET /trastienda/api/yo: la sesión actual en JSON. Ruta API protegida de ejemplo para T1 (el middleware exige sesión).
import type { APIRoute } from 'astro';
import { exigirLectura } from '../../../lib/trastienda-lectura';

export const prerender = false;

export const GET: APIRoute = ({ locals }) => {
  const usuario = exigirLectura(locals);
  if (usuario instanceof Response) return usuario;
  const { sesionExpiraEn } = locals;
  return new Response(JSON.stringify({ usuario: { email: usuario.email, rol: usuario.rol }, sesionExpiraEn }), {
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
};
