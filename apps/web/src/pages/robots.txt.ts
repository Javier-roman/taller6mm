import type { APIRoute } from 'astro';
import { entorno } from '#entorno';
import { robotsTxt } from '../lib/seo';
import { origenActual } from '../lib/sitio';

export const prerender = false;

export const GET: APIRoute = ({ url }) =>
  new Response(robotsTxt(entorno().ENVIRONMENT, origenActual(url)), {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
