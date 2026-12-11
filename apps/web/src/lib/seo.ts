// robots.txt y sitemap.xml: lógica pura. Fuera de producción todo es noindex (ADR-0008): robots lo
// cierra y las cabeceras `X-Robots-Tag` también. No hay dominio de producción todavía: las URLs
// absolutas usan el origen de la petición.

// Escape XML con una sola pasada y una tabla de entidades (sin cadena de reemplazos).
const ENTIDADES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escapar = (s: string) => s.replace(/[&<>"]/g, (c) => ENTIDADES[c] ?? c);

export function robotsTxt(entorno: string, origen: string): string {
  if (entorno !== 'production') return 'User-agent: *\nDisallow: /\n';
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /buscar',
    'Disallow: /estado',
    'Disallow: /trastienda',
    `Sitemap: ${origen}/sitemap.xml`,
    '',
  ].join('\n');
}

/** Rutas fijas indexables (la búsqueda no entra: es noindex). */
export const RUTAS_FIJAS = ['/'] as const;

export function sitemapXml(origen: string, rutas: readonly string[]): string {
  const urls = [...RUTAS_FIJAS, ...rutas].map(
    (r) => `  <url><loc>${escapar(new URL(r, origen).toString())}</loc></url>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}
