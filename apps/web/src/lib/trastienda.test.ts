import { describe, expect, test } from 'vitest';
import {
  atributosCookie,
  esRutaTrastienda,
  ipAgrupadaDe,
  marcarPrivada,
  modoCookies,
  origenPermitido,
  rutaNormalizada,
  secretoValido,
} from './trastienda';

describe('rutas', () => {
  test('solo /trastienda y lo que cuelga de ella', () => {
    expect(esRutaTrastienda('/trastienda')).toBe(true);
    expect(esRutaTrastienda('/trastienda/api/yo')).toBe(true);
    expect(esRutaTrastienda('/trastienda.html')).toBe(true);
    expect(esRutaTrastienda('/trastienda/entrar.html')).toBe(true);
    expect(esRutaTrastienda('/trastiendaX')).toBe(false);
    expect(esRutaTrastienda('/')).toBe(false);
  });
  test('normaliza barras finales y dobles', () => {
    expect(rutaNormalizada('/trastienda/')).toBe('/trastienda');
    expect(rutaNormalizada('/trastienda//entrar')).toBe('/trastienda/entrar');
    expect(rutaNormalizada('/')).toBe('/');
  });
});

describe('secreto', () => {
  test('exige 32 caracteres', () => {
    expect(secretoValido(undefined)).toBe(false);
    expect(secretoValido('corto')).toBe(false);
    expect(secretoValido('x'.repeat(32))).toBe(true);
  });
});

describe('cookies', () => {
  test('HTTPS: __Host- y Secure', () => {
    const m = modoCookies(new URL('https://t.ejemplo.test/trastienda'), null);
    expect(m).toEqual({ seguro: true, sesion: '__Host-t6_sesion', csrf: '__Host-t6_csrf' });
  });
  test('http en localhost: sin Secure ni prefijo', () => {
    for (const u of ['http://localhost:4321/', 'http://127.0.0.1:4321/', 'http://[::1]:4321/']) {
      expect(modoCookies(new URL(u), null).seguro, u).toBe(false);
    }
  });
  test('http en otro host: sigue siendo Secure (falla cerrado); detrás de un proxy TLS, el reenviado cuenta', () => {
    expect(modoCookies(new URL('http://100.64.0.5:8080/'), null).seguro).toBe(true);
    expect(modoCookies(new URL('http://app:8080/'), 'https').seguro).toBe(true);
  });
  test('atributos: HttpOnly, SameSite=Lax y Path=/ siempre', () => {
    const a = atributosCookie({ seguro: true, sesion: 's', csrf: 'c' }, 60);
    expect(a).toEqual({ httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 60 });
    expect(atributosCookie({ seguro: false, sesion: 's', csrf: 'c' })).not.toHaveProperty('maxAge');
  });
});

describe('origen de las mutaciones', () => {
  const h = (o: Record<string, string>) => new Headers(o);
  test('acepta el propio host', () => {
    expect(origenPermitido(h({ origin: 'https://t.ejemplo.test' }), 't.ejemplo.test')).toBe(true);
    expect(
      origenPermitido(h({ origin: 'http://localhost:4321', 'sec-fetch-site': 'same-origin' }), 'localhost:4321'),
    ).toBe(true);
  });
  test('rechaza otro origen, sin origen, origen roto o fetch cruzado', () => {
    expect(origenPermitido(h({ origin: 'https://malo.test' }), 't.ejemplo.test')).toBe(false);
    expect(origenPermitido(h({}), 't.ejemplo.test')).toBe(false);
    expect(origenPermitido(h({ origin: 'null' }), 't.ejemplo.test')).toBe(false);
    expect(
      origenPermitido(h({ origin: 'https://t.ejemplo.test', 'sec-fetch-site': 'cross-site' }), 't.ejemplo.test'),
    ).toBe(false);
    expect(
      origenPermitido(h({ origin: 'https://t.ejemplo.test', 'sec-fetch-site': 'same-site' }), 't.ejemplo.test'),
    ).toBe(false);
  });
});

describe('respuestas privadas', () => {
  test('no-store, noindex y Vary: Cookie', () => {
    const c = new Headers();
    marcarPrivada(c);
    expect(c.get('cache-control')).toBe('no-store');
    expect(c.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(c.get('vary')).toBe('Cookie');
  });
  test('la IP se agrupa (IPv6 por /64) y sin cabecera es null', () => {
    expect(ipAgrupadaDe(new Headers({ 'cf-connecting-ip': '198.51.100.9' }), 'cf-connecting-ip')).toBe('198.51.100.9');
    expect(ipAgrupadaDe(new Headers({ 'cf-connecting-ip': '2001:db8:1:2:3:4:5:6' }), 'cf-connecting-ip')).toBe(
      '2001:0db8:0001:0002::/64',
    );
    expect(ipAgrupadaDe(new Headers(), 'cf-connecting-ip')).toBeNull();
  });
});
