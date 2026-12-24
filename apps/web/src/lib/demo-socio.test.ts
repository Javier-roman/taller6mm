import { parsePartnerConfig, ThemeSchema } from '@taller6mm/compat';
import { describe, expect, test } from 'vitest';
import { demoDisponible, resumirEvento, SOCIO_DEMO, TEMAS_SOCIO } from './demo-socio.ts';
import { ARCHIVOS_SOCIOS, cargarSocios, conOrigenPropio, sociosDe } from './embed-banco.ts';

describe('demo de integración para tiendas', () => {
  test('solo existe en local y preview; todo lo demás cuenta como producción', () => {
    expect(demoDisponible('local')).toBe(true);
    expect(demoDisponible('preview')).toBe(true);
    for (const e of ['production', 'prod', '', undefined, 'Preview', 'preview ', 'LOCAL', 'staging'])
      expect(demoDisponible(e)).toBe(false);
  });

  test('producción: la lista de socios queda vacía (la demo no se carga)', () => {
    expect(cargarSocios(ARCHIVOS_SOCIOS, 'production').size).toBe(0);
    expect(sociosDe('production').has(SOCIO_DEMO)).toBe(false);
  });

  test('el socio de demostración solo tiene orígenes locales, sin comodines', () => {
    const socio = cargarSocios(ARCHIVOS_SOCIOS, 'local').get(SOCIO_DEMO);
    expect(socio?.demo).toBe(true);
    for (const o of socio?.origenes ?? []) expect(o).toMatch(/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  });

  test('origen propio: se añade uno exacto y válido; el resto se rechaza y no toca a socios reales', () => {
    const demo = cargarSocios(ARCHIVOS_SOCIOS, 'preview').get(SOCIO_DEMO);
    if (!demo) throw new Error('falta tienda-demo');
    const propio = 'https://pr-1-demo.example.workers.dev';
    expect(conOrigenPropio(demo, propio).origenes).toEqual([...demo.origenes, propio]);
    expect(conOrigenPropio(conOrigenPropio(demo, propio), propio).origenes).toHaveLength(demo.origenes.length + 1);
    for (const malo of [
      '*',
      'https://*.example.com',
      'https://a.example/ruta',
      'javascript:alert(1)',
      'https://a.example; script-src *',
      'http://evil.example',
    ])
      expect(conOrigenPropio(demo, malo)).toBe(demo);
    const real = { ...demo, demo: false };
    expect(conOrigenPropio(real, propio)).toBe(real);
  });

  test('los temas claro y oscuro cumplen el contrato (contraste AA incluido)', () => {
    for (const tema of Object.values(TEMAS_SOCIO)) expect(ThemeSchema.safeParse(tema).success).toBe(true);
    const archivo = ARCHIVOS_SOCIOS['../socios/demo/tienda-demo.json'];
    expect(parsePartnerConfig(archivo).ok).toBe(true);
  });

  test('resumirEvento solo cree lo que puede comprobar y acota lo demás', () => {
    expect(resumirEvento('build-changed', { verdict: 'compatible', nodeVerdicts: [{}, {}] })?.resumen).toContain(
      '2 piezas · resultado: compatible',
    );
    // Un montaje sin piezas no se presenta como «compatible»: no se ha comprobado nada.
    for (const verdict of ['sin_piezas', 'compatible']) {
      const vacio = resumirEvento('build-changed', { verdict, nodeVerdicts: [] })?.resumen;
      expect(vacio).toContain('nada que comprobar');
      expect(vacio).not.toContain('compatible');
    }
    expect(resumirEvento('build-changed', { verdict: 'toString', nodeVerdicts: [{}] })).toBeNull();
    expect(resumirEvento('build-changed', { verdict: 'desconocido', nodeVerdicts: [{}] })?.resumen).toContain(
      'no lo sabemos',
    );
    expect(resumirEvento('build-changed', { verdict: '<img onerror=x>', nodeVerdicts: [] })).toBeNull();
    expect(resumirEvento('build-changed', null)).toBeNull();
    expect(resumirEvento('desconocido', {})).toBeNull();
    const largo = resumirEvento('go-to-shop', { partSlug: 'a'.repeat(500), sku: 'x\u0000y'.repeat(100) });
    expect(largo?.resumen.length).toBeLessThan(200);
    expect(largo?.resumen).not.toContain('\u0000');
    expect(resumirEvento('ready', { platformSlug: 5 })?.resumen).toContain('sin indicar');
  });
});
