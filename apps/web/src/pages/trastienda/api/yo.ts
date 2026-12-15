// GET /trastienda/api/yo: la sesión actual en JSON. Ruta API protegida de ejemplo para T1 (el middleware exige sesión).
import type { APIRoute } from 'astro';

export const prerender = false;

export const GET: APIRoute = ({ locals }) => {
  const { usuario, sesionExpiraEn } = locals;
  if (!usuario) return new Response(null, { status: 404 });
  return new Response(JSON.stringify({ usuario: { email: usuario.email, rol: usuario.rol }, sesionExpiraEn }), {
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
};
