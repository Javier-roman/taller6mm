// robots.txt y sitemap.xml: lógica pura. Fuera de producción todo es noindex (ADR-0008): robots lo
// cierra y las cabeceras `X-Robots-Tag` también. No hay dominio de producción todavía: las URLs
// absolutas usan el origen de la petición.

import { AGENTES_IA } from './agentes-ia';

// Escape XML con una sola pasada y una tabla de entidades (sin cadena de reemplazos).
const ENTIDADES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escapar = (s: string) => s.replace(/[&<>"]/g, (c) => ENTIDADES[c] ?? c);

/** Reserva de usos en robots.txt (Content Signals, contentsignals.org): buscar sí; entrenar y alimentar IA, no. */
export const CONTENT_SIGNAL = 'search=yes, ai-input=no, ai-train=no';

/** Rutas internas o sin valor para un buscador: ningún rastreador entra en ellas. */
export const RUTAS_CERRADAS = ['/api/', '/buscar', '/estado', '/trastienda', '/embed/'] as const;

export function robotsTxt(entorno: string, origen: string): string {
  // Fuera de producción todo cerrado; la reserva de usos va igualmente: una preview no es excusa para entrenar con ella.
  if (entorno !== 'production') return `User-agent: *\nContent-Signal: ${CONTENT_SIGNAL}\nDisallow: /\n`;
  return [
    '# Reserva de derechos de minería de textos y datos (art. 4 Directiva (UE) 2019/790): ver /condiciones',
    '# y /.well-known/tdmrep.json. Los buscadores clásicos están permitidos; la IA generativa, no.',
    'User-agent: *',
    `Content-Signal: ${CONTENT_SIGNAL}`,
    'Allow: /',
    ...RUTAS_CERRADAS.map((r) => `Disallow: ${r}`),
    '',
    '# Agentes de IA (entrenamiento, índices y asistentes): lista y motivo en src/lib/agentes-ia.ts.',
    ...AGENTES_IA.map((a) => `User-agent: ${a.agente}`),
    'Disallow: /',
    '',
    `Sitemap: ${origen}/sitemap.xml`,
    '',
  ].join('\n');
}

/** Rutas fijas indexables (la búsqueda no entra: es noindex). */
export const RUTAS_FIJAS = ['/', '/condiciones'] as const;

export function sitemapXml(origen: string, rutas: readonly string[]): string {
  const urls = [...RUTAS_FIJAS, ...rutas].map(
    (r) => `  <url><loc>${escapar(new URL(r, origen).toString())}</loc></url>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}
