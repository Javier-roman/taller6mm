import { describe, expect, test } from 'vitest';
import { AGENTES_IA } from './agentes-ia';
import { RUTAS_CERRADAS, robotsTxt, sitemapXml } from './seo';

describe('robots.txt', () => {
  test('fuera de producción cierra todo', () => {
    for (const e of ['local', 'preview'])
      expect(robotsTxt(e, 'https://x.test')).toBe(
        'User-agent: *\nContent-Signal: search=yes, ai-input=no, ai-train=no\nDisallow: /\n',
      );
  });
  test('en producción abre, excluye API y búsqueda y enlaza el sitemap', () => {
    const t = robotsTxt('production', 'https://x.test');
    expect(t).toContain('Allow: /');
    expect(t).toContain('Disallow: /api/');
    expect(t).toContain('Disallow: /buscar');
    expect(t).toContain('Sitemap: https://x.test/sitemap.xml');
  });
});

describe('robots.txt: protección contra extracción', () => {
  const t = robotsTxt('production', 'https://x.test');
  const grupos = t.split('\n\n');

  test('Content-Signal: buscar sí; entrenar y alimentar IA, no (formato de contentsignals.org)', () => {
    expect(t).toContain('Content-Signal: search=yes, ai-input=no, ai-train=no');
    // Dentro del grupo `User-agent: *`, junto a las reglas de acceso.
    expect(grupos.find((g) => g.includes('User-agent: *'))).toContain('Content-Signal:');
  });

  test('cierra las rutas internas y /embed/', () => {
    for (const r of RUTAS_CERRADAS) expect(t).toContain(`Disallow: ${r}`);
    expect(RUTAS_CERRADAS).toContain('/trastienda');
    expect(RUTAS_CERRADAS).toContain('/embed/');
  });

  test('todos los agentes de IA de la lista, en un grupo con Disallow: / y sin duplicados', () => {
    const grupoIa = grupos.find((g) => g.includes('User-agent: GPTBot')) ?? '';
    expect(grupoIa).toMatch(/^Disallow: \/$/m);
    expect(grupoIa).not.toContain('Allow:');
    for (const a of AGENTES_IA) expect(grupoIa).toContain(`User-agent: ${a.agente}\n`);
    const nombres = AGENTES_IA.map((a) => a.agente.toLowerCase());
    expect(new Set(nombres).size).toBe(nombres.length);
  });

  test('los buscadores clásicos no se cierran', () => {
    for (const buscador of ['Googlebot', 'Bingbot', 'DuckDuckBot']) expect(t).not.toContain(`User-agent: ${buscador}`);
  });

  test('instantánea de robots.txt en producción', () => {
    expect(t).toMatchSnapshot();
  });
});

describe('sitemap.xml', () => {
  test('URLs absolutas del origen, escapadas y sin /buscar', () => {
    const xml = sitemapXml('https://x.test', ['/plataformas/m4a1', '/accesorios/a&b']);
    expect(xml).toContain('<loc>https://x.test/</loc>');
    expect(xml).toContain('<loc>https://x.test/plataformas/m4a1</loc>');
    expect(xml).toContain('a&amp;b');
    expect(xml).not.toContain('/buscar');
  });
});
