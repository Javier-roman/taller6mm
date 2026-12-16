// Lógica sin base de datos: hash de contraseñas, política, CSRF e identificadores.
import { randomBytes } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import {
  bloqueoTrasFallos,
  crearTokenCsrf,
  csrfValido,
  hashContrasena,
  LARGO_MINIMO,
  normalizarCorreo,
  ulid,
  validarContrasena,
  verificarContrasena,
} from '../src/index.ts';

const barata = { N: 1024, r: 8, p: 1 };
const generada = () => `Tx-${randomBytes(18).toString('base64url')}`;

describe('hash de contraseñas (scrypt)', () => {
  test('verifica la correcta, rechaza la incorrecta y usa sal distinta cada vez', async () => {
    const c = generada();
    const h1 = await hashContrasena(c, barata);
    const h2 = await hashContrasena(c, barata);
    expect(h1).not.toBe(h2);
    expect(h1).toMatch(/^scrypt\$1024\$8\$1\$[\w-]+\$[\w-]+$/);
    expect(await verificarContrasena(c, h1)).toBe(true);
    expect(await verificarContrasena(`${c}x`, h1)).toBe(false);
  });
  test('Unicode: la misma contraseña con otra composición sigue valiendo (NFKC)', async () => {
    const h = await hashContrasena('contraseña-ñandú-larga', barata);
    expect(await verificarContrasena('contraseña-ñandú-larga'.normalize('NFD'), h)).toBe(true);
  });
  test('hashes mal formados o con parámetros abusivos: falso, sin lanzar y sin gastar memoria', async () => {
    const c = generada();
    for (const malo of [
      '',
      'scrypt',
      'bcrypt$1$2$3$a$b',
      'scrypt$1024$8$1$a',
      'scrypt$1000$8$1$AAAA$AAAA',
      'scrypt$1073741824$8$1$AAAA$AAAA',
      'scrypt$1024$8$99$AAAA$AAAA',
      'scrypt$1024$8$1$!!$AAAA',
    ]) {
      expect(await verificarContrasena(c, malo)).toBe(false);
    }
  });
});

describe('política de contraseñas', () => {
  test('acepta una larga y aleatoria', () => expect(validarContrasena(generada())).toEqual([]));
  test('mínimo de 12 caracteres', () => {
    expect(validarContrasena('Ab3$eF7!hJ9')).toHaveLength(1);
    expect(LARGO_MINIMO).toBe(12);
  });
  test('rechaza las triviales', () => {
    for (const mala of [
      'password1234',
      'Password123456!',
      'qwertyuiop12',
      'aaaaaaaaaaaaaa',
      '123456789012',
      'abcdefghijklmn',
      'Taller6mm-2026-x',
      'contraseña1234',
    ]) {
      expect(validarContrasena(mala).length, mala).toBeGreaterThan(0);
    }
  });
  test('rechaza la que contiene la parte local del correo', () => {
    expect(validarContrasena('javi-roman-2026-xyz', { email: 'roman@ejemplo.test' })).toHaveLength(1);
  });
  test('máximo de 128 caracteres', () =>
    expect(validarContrasena(`${generada()}${'x1'.repeat(70)}`)).toContain('No puede pasar de 128 caracteres.'));
});

describe('CSRF', () => {
  test('el token depende del secreto y del enlace', async () => {
    const t = await crearTokenCsrf('secreto-a'.repeat(4), 'sesion-1');
    expect(await csrfValido('secreto-a'.repeat(4), 'sesion-1', t)).toBe(true);
    expect(await csrfValido('secreto-a'.repeat(4), 'sesion-2', t)).toBe(false);
    expect(await csrfValido('secreto-b'.repeat(4), 'sesion-1', t)).toBe(false);
    expect(await csrfValido('secreto-a'.repeat(4), null, t)).toBe(false);
    expect(await csrfValido('secreto-a'.repeat(4), 'sesion-1', undefined)).toBe(false);
    expect(await csrfValido('secreto-a'.repeat(4), 'sesion-1', `${t.slice(0, -1)}${t.endsWith('0') ? '1' : '0'}`)).toBe(
      false,
    );
  });
});

describe('utilidades', () => {
  test('ULID: 26 caracteres Crockford y ordenado por tiempo', () => {
    const a = ulid(1_000_000);
    const b = ulid(2_000_000);
    expect(a).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(a < b).toBe(true);
  });
  test('correo normalizado o nulo', () => {
    expect(normalizarCorreo('  Ana@Ejemplo.TEST ')).toBe('ana@ejemplo.test');
    expect(normalizarCorreo('sin-arroba')).toBeNull();
    expect(normalizarCorreo(`${'a'.repeat(260)}@x.test`)).toBeNull();
  });
  test('bloqueo progresivo con tope de 15 minutos', () => {
    expect([4, 5, 6, 7, 8, 9, 30].map(bloqueoTrasFallos)).toEqual([0, 1, 2, 4, 8, 15, 15]);
  });
});

describe('ulid monotónico', () => {
  test('con el mismo milisegundo (o el reloj atrasado) salen estrictamente crecientes y en el orden de petición', () => {
    const t = 1_800_000_000_000;
    const ids = [ulid(t), ulid(t), ulid(t), ulid(t - 5), ulid(t)];
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(ids);
    expect(ulid(t + 1) > (ids[4] ?? '')).toBe(true); // y un milisegundo posterior sigue por delante
  });
});
