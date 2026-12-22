import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { contactoLegal, origenConfigurado } from './proteccion';
import { RUTA_POLITICA_TDM } from './security-headers';

const leerJson = (ruta: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../public/.well-known/${ruta}`, import.meta.url), 'utf8'));

describe('reserva TDM legible por máquinas (TDMRep, W3C)', () => {
  test('tdmrep.json es un array con una regla que reserva todo el sitio', () => {
    const reglas = leerJson('tdmrep.json') as Array<Record<string, unknown>>;
    expect(Array.isArray(reglas)).toBe(true);
    expect(reglas[0]).toMatchObject({ location: '/', 'tdm-reservation': 1 });
    // Un `tdm-policy` relativo no es válido: el documento estático no lo lleva y la cabecera lo da con URL absoluta.
    for (const r of reglas) expect(r['tdm-policy']).toBeUndefined();
  });

  test('la política (JSON-LD ODRL del perfil TDMRep) tiene los campos obligatorios', () => {
    const p = leerJson('tdm-policy.json') as Record<string, unknown>;
    expect(p['@type']).toBe('Offer');
    expect(p['profile']).toBe('http://www.w3.org/ns/tdmrep');
    expect(p['@context']).toEqual(['http://www.w3.org/ns/odrl.jsonld', 'http://www.w3.org/ns/tdmrep.jsonld']);
    expect(typeof p['uid']).toBe('string');
    expect(p['assigner']).toMatchObject({ 'vcard:fn': expect.any(String) });
    const permisos = p['permission'] as Array<Record<string, unknown>>;
    expect(permisos[0]?.['action']).toBe('tdm:mine');
    // Sin datos personales en un repositorio público: ni correo ni teléfono.
    expect(JSON.stringify(p)).not.toMatch(/@[a-z0-9-]+\.[a-z]|mailto:|tel:/i);
    expect(RUTA_POLITICA_TDM).toBe('/.well-known/tdm-policy.json');
  });
});

describe('origenConfigurado', () => {
  test('solo https (o http en localhost); lo demás, nada', () => {
    expect(origenConfigurado('https://x.test/ruta')).toBe('https://x.test');
    expect(origenConfigurado('http://localhost:4321')).toBe('http://localhost:4321');
    expect(origenConfigurado('http://x.test')).toBeUndefined();
    expect(origenConfigurado('javascript:alert(1)')).toBeUndefined();
    expect(origenConfigurado('')).toBeUndefined();
    expect(origenConfigurado(undefined)).toBeUndefined();
  });
});

describe('contactoLegal', () => {
  test('un correo válido se usa; cualquier otra cosa remite al repositorio', () => {
    expect(contactoLegal(' avisos@ejemplo.test ')).toEqual({ tipo: 'correo', correo: 'avisos@ejemplo.test' });
    for (const malo of [
      undefined,
      '',
      'sin-arroba',
      'a@b',
      'a b@c.d',
      'a@b.c?subject=x&body=y',
      'a@b.c#x',
      'a@b.c/x',
      'x@y.z"><script>',
      `${'a'.repeat(300)}@x.test`,
    ])
      expect(contactoLegal(malo)).toEqual({ tipo: 'repositorio' });
  });
});
