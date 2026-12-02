import { describe, expect, test } from 'vitest';
import { robotsTxt, sitemapXml } from './seo';

describe('robots.txt', () => {
  test('fuera de producción cierra todo', () => {
    for (const e of ['local', 'preview']) expect(robotsTxt(e, 'https://x.test')).toBe('User-agent: *\nDisallow: /\n');
  });
  test('en producción abre, excluye API y búsqueda y enlaza el sitemap', () => {
    const t = robotsTxt('production', 'https://x.test');
    expect(t).toContain('Allow: /');
    expect(t).toContain('Disallow: /api/');
    expect(t).toContain('Disallow: /buscar');
    expect(t).toContain('Sitemap: https://x.test/sitemap.xml');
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
