import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { robotsTxt } from '../lib/seo';
import { origenActual } from '../lib/sitio';

export const prerender = false;

export const GET: APIRoute = ({ url }) =>
  new Response(robotsTxt(env.ENVIRONMENT, origenActual(url)), {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
