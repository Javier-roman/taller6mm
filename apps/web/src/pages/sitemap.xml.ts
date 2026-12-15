import { rutasDeFichas } from '@taller6mm/db/consultas';
import type { APIRoute } from 'astro';
import { entorno } from '#entorno';
import { sitemapXml } from '../lib/seo';
import { origenActual } from '../lib/sitio';

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  try {
    const rutas = await rutasDeFichas(entorno().CORE, entorno().ENVIRONMENT);
    return new Response(sitemapXml(origenActual(url), rutas), {
      headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' },
    });
  } catch (error) {
    console.error('sitemap: fallo de consulta', error instanceof Error ? error.name : typeof error);
    return new Response('No disponible', { status: 503, headers: { 'cache-control': 'no-store' } });
  }
};
