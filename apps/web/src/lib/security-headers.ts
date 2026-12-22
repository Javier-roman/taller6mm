// Cabeceras de seguridad de Taller6mm (docs/08 §6.2), en un solo sitio:
//   - src/worker.ts las pone en TODAS las respuestas del Worker (SSR, API, el 403 de checkOrigin,
//     los 404 y los 500), porque envuelve el handler del adaptador: un único punto de salida;
//   - `public/_headers` las repite para los estáticos, que no pasan por el Worker (un test comprueba
//     que coinciden con `staticHeaders('production')`);
//   - la integración `security-headers` añade X-Robots-Tag a `_headers` fuera de producción.
import { MAX_PARTNER_ORIGINS, OriginSchema } from '@taller6mm/compat';

// La CSP con hashes la genera Astro (`security.csp`): en SSR como cabecera y en las páginas
// prerenderizadas como <meta>. Lo que una <meta> no admite (frame-ancestors) va siempre por cabecera.
// Excepción controlada (ADR-0015 §4): `/embed/banco` puede enmarcarse SOLO desde los orígenes de un socio. La página no escribe
// `frame-ancestors` ella misma: deja la lista en una cabecera INTERNA (`EMBED_ANCESTORS_HEADER`) que este módulo valida,
// convierte en CSP y retira antes de responder. Lista inválida, vacía o demasiado larga = `'none'` (falla cerrado).

/** Directivas de la CSP que gestiona Astro (todas válidas también en <meta>). */
export const CSP_DIRECTIVES = [
  "default-src 'self'",
  // `blob:`: el visor 3D de las fichas (GLTFLoader) convierte las texturas WebP incrustadas del GLB en URL `blob:`
  // y las lee con `fetch` (Chromium, `connect-src`) o `<img>` (Firefox y Safari, `img-src`). Solo origen propio.
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' blob:",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
] as const;

/** Solo por cabecera: los navegadores la ignoran (con aviso en consola) si llega en una <meta>. */
export const HEADER_ONLY_CSP = "frame-ancestors 'none'";

/** CSP para respuestas que no son HTML (JSON, errores): no cargan nada. */
export const NON_HTML_CSP = `default-src 'none'; ${HEADER_ONLY_CSP}`;

/** Cabecera interna (la pone la página, nunca sale al cliente): orígenes separados por espacio. */
export const EMBED_ANCESTORS_HEADER = 'x-t6m-frame-ancestors';

/** Orígenes válidos de la cabecera interna, o `null` (ausente o inválida: la respuesta sigue sin poder enmarcarse). */
export function parseEmbedAncestors(raw: string | null | undefined): string[] | null {
  if (!raw) return null;
  const list = raw.split(' ').filter(Boolean);
  if (list.length === 0 || list.length > MAX_PARTNER_ORIGINS) return null;
  return list.every((o) => OriginSchema.safeParse(o).success) ? list : null;
}

export type Environment = 'local' | 'preview' | 'production' | (string & {});

/** Cabeceras comunes a todas las respuestas (sin la CSP de Astro). */
export function baseHeaders(environment: Environment, embed = false): Record<string, string> {
  const headers: Record<string, string> = {
    // Dos años; `preload` cuando el dominio definitivo esté listo (docs/08 §6.2).
    'strict-transport-security': 'max-age=63072000; includeSubDomains',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    // Mínima: solo los sensores de movimiento para el parallax opcional de La Armería (docs/02 §3.3).
    'permissions-policy':
      'accelerometer=(self), gyroscope=(self), magnetometer=(), camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
    'x-frame-options': 'DENY',
  };
  // Las previews y el entorno local nunca se indexan; producción sí. El embebido, nunca.
  if (environment !== 'production' || embed) headers['x-robots-tag'] = 'noindex, nofollow';
  if (embed) {
    // `X-Frame-Options` no sabe de listas de orígenes (ALLOW-FROM está obsoleto): con DENY el navegador bloquearía el iframe del
    // socio y con SAMEORIGIN también. Se omite y manda `frame-ancestors`, que todos los navegadores actuales respetan.
    delete headers['x-frame-options'];
    // Sin sensores: el embebido no usa el parallax de La Armería.
    headers['permissions-policy'] =
      'accelerometer=(), gyroscope=(), magnetometer=(), camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()';
    headers['cache-control'] = 'no-store';
    // Documento sin datos privados. OJO: un socio con COEP `require-corp` necesita además que ESTA página envíe su propio COEP;
    // hoy no lo hace (docs/informes/revision-adr-0015-0016.md), así que en esas páginas el iframe no carga.
    headers['cross-origin-resource-policy'] = 'cross-origin';
  }
  return headers;
}

/** Cabeceras de los estáticos (`_headers`): las comunes más `frame-ancestors`. */
export function staticHeaders(environment: Environment): Record<string, string> {
  return { ...baseHeaders(environment), 'content-security-policy': HEADER_ONLY_CSP };
}

/**
 * Bloque de `_headers` del cargador del socio (`/embed/loader.js`): es un script que OTRO origen carga con `<script src>`, así que
 * `Cross-Origin-Resource-Policy: same-origin` (la de `/*`) lo bloquearía. En Cloudflare las cabeceras de varias reglas se SUMAN:
 * por eso se retira primero (`!`) y se vuelve a fijar. Es el único estático público entre orígenes.
 * `Access-Control-Allow-Origin: *`: es código público sin credenciales, y sin CORS el socio no puede usar `integrity` (SRI).
 */
export const LOADER_PATH = '/embed/loader.js';
export const LOADER_HEADERS: Record<string, string> = {
  'cross-origin-resource-policy': 'cross-origin',
  'access-control-allow-origin': '*',
  'cache-control': 'public, max-age=3600, stale-while-revalidate=86400',
};

const isHtml = (contentType: string | null) => /^\s*text\/html\b/i.test(contentType ?? '');

/**
 * CSP final de una respuesta del Worker:
 * - con la CSP de Astro (SSR): se le añade `frame-ancestors`;
 * - HTML sin CSP en cabecera (p. ej. una página de error prerenderizada que trae su <meta>): solo
 *   `frame-ancestors`, como los estáticos de `_headers`, para no intersecar con su <meta>;
 * - lo que no es HTML (JSON, texto, el 403 de checkOrigin): una CSP cerrada.
 */
export function mergeCsp(
  existing: string | null,
  contentType: string | null = null,
  ancestors: readonly string[] | null = null,
): string {
  const frame = ancestors ? `frame-ancestors ${ancestors.join(' ')}` : HEADER_ONLY_CSP;
  if (!existing) return isHtml(contentType) ? frame : NON_HTML_CSP;
  if (/(?:^|;)\s*frame-ancestors\b/.test(existing)) return existing;
  return `${existing.replace(/;\s*$/, '')}; ${frame}`;
}

/** Aplica todas las cabeceras a una respuesta del Worker (las cabeceras deben ser mutables). */
export function applySecurityHeaders(headers: Headers, environment: Environment): void {
  const ancestors = parseEmbedAncestors(headers.get(EMBED_ANCESTORS_HEADER));
  headers.delete(EMBED_ANCESTORS_HEADER);
  for (const [name, value] of Object.entries(baseHeaders(environment, ancestors !== null))) headers.set(name, value);
  if (ancestors) headers.delete('x-frame-options');
  headers.set(
    'content-security-policy',
    mergeCsp(headers.get('content-security-policy'), headers.get('content-type'), ancestors),
  );
}
