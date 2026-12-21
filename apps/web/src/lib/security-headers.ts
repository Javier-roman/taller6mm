// Cabeceras de seguridad de Taller6mm (docs/08 §6.2), en un solo sitio:
//   - src/worker.ts las pone en TODAS las respuestas del Worker (SSR, API, el 403 de checkOrigin,
//     los 404 y los 500), porque envuelve el handler del adaptador: un único punto de salida;
//   - `public/_headers` las repite para los estáticos, que no pasan por el Worker (un test comprueba
//     que coinciden con `staticHeaders('production')`);
//   - la integración `security-headers` añade X-Robots-Tag a `_headers` fuera de producción.
// La CSP con hashes la genera Astro (`security.csp`): en SSR como cabecera y en las páginas
// prerenderizadas como <meta>. Lo que una <meta> no admite (frame-ancestors) va siempre por cabecera.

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

export type Environment = 'local' | 'preview' | 'production' | (string & {});

/** Lo que el Worker o el servidor Node saben de la petición y no está en el entorno: ruta y origen público configurado. */
export interface ContextoRespuesta {
  readonly pathname?: string;
  /** Origen público (`https://…`) ya validado; sin él no se emite `tdm-policy` (necesita URL absoluta). */
  readonly origen?: string;
}

/** Ruta de los assets servidos desde el almacén de objetos (vistas de La Armería y modelos de réplica). */
export const esRutaDeActivo = (pathname: string | undefined): boolean => !!pathname?.startsWith('/assets/');

/** Cabeceras comunes a todas las respuestas (sin la CSP de Astro). */
export function baseHeaders(environment: Environment, contexto: ContextoRespuesta = {}): Record<string, string> {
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
    // Reserva de derechos de minería de textos y datos (TDMRep, W3C; art. 4 de la Directiva (UE) 2019/790): todo el sitio.
    'tdm-reservation': '1',
  };
  if (contexto.origen) headers['tdm-policy'] = `${contexto.origen}${RUTA_POLITICA_TDM}`;
  // Las previews y el entorno local nunca se indexan; producción sí. `noai, noimageai` (convención de facto, no
  // estándar; la respetan algunos rastreadores de imágenes y de IA) solo en los assets, no en las fichas: no toca el SEO.
  const directivas = [
    ...(environment !== 'production' ? ['noindex', 'nofollow'] : []),
    ...(esRutaDeActivo(contexto.pathname) ? ['noai', 'noimageai'] : []),
  ];
  if (directivas.length > 0) headers['x-robots-tag'] = directivas.join(', ');
  return headers;
}

/** Documento de política TDM (JSON-LD ODRL del perfil TDMRep): `public/.well-known/tdm-policy.json`. */
export const RUTA_POLITICA_TDM = '/.well-known/tdm-policy.json';

/** Cabeceras de los estáticos (`_headers`): las comunes más `frame-ancestors`. */
export function staticHeaders(environment: Environment, contexto: ContextoRespuesta = {}): Record<string, string> {
  return { ...baseHeaders(environment, contexto), 'content-security-policy': HEADER_ONLY_CSP };
}

const isHtml = (contentType: string | null) => /^\s*text\/html\b/i.test(contentType ?? '');

/**
 * CSP final de una respuesta del Worker:
 * - con la CSP de Astro (SSR): se le añade `frame-ancestors`;
 * - HTML sin CSP en cabecera (p. ej. una página de error prerenderizada que trae su <meta>): solo
 *   `frame-ancestors`, como los estáticos de `_headers`, para no intersecar con su <meta>;
 * - lo que no es HTML (JSON, texto, el 403 de checkOrigin): una CSP cerrada.
 */
export function mergeCsp(existing: string | null, contentType: string | null = null): string {
  if (!existing) return isHtml(contentType) ? HEADER_ONLY_CSP : NON_HTML_CSP;
  if (/(?:^|;)\s*frame-ancestors\b/.test(existing)) return existing;
  return `${existing.replace(/;\s*$/, '')}; ${HEADER_ONLY_CSP}`;
}

/** Aplica todas las cabeceras a una respuesta del Worker (las cabeceras deben ser mutables). */
export function applySecurityHeaders(
  headers: Headers,
  environment: Environment,
  contexto: ContextoRespuesta = {},
): void {
  for (const [name, value] of Object.entries(baseHeaders(environment, contexto))) headers.set(name, value);
  headers.set('content-security-policy', mergeCsp(headers.get('content-security-policy'), headers.get('content-type')));
}
