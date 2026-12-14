import { describe, expect, test } from 'vitest';
import { origenDelSitio, urlAbsoluta } from './catalogo';

const peticion = new URL('https://taller6mm-web-preview.example.workers.dev/plataformas/m4a1?x=1');

describe('origenDelSitio (B3)', () => {
  test('con SITE_ORIGIN https válido, manda; el Host de la petición se ignora', () => {
    expect(origenDelSitio('https://www.ejemplo.test/ruta?x', peticion)).toBe('https://www.ejemplo.test');
  });
  test('sin valor o con un valor inválido, el origen de la petición', () => {
    for (const v of [undefined, '', 'no es url', 'ftp://x.test', 'javascript:alert(1)', 'http://evil.test'])
      expect(origenDelSitio(v, peticion)).toBe(peticion.origin);
  });
  test('http solo se admite en localhost', () => {
    expect(origenDelSitio('http://127.0.0.1:4321', peticion)).toBe('http://127.0.0.1:4321');
  });
  test('urlAbsoluta une origen y ruta', () => {
    expect(urlAbsoluta('https://www.ejemplo.test', '/plataformas/m4a1')).toBe(
      'https://www.ejemplo.test/plataformas/m4a1',
    );
  });
});
