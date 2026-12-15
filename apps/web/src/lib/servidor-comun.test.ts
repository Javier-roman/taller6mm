import { ReplicasWebSchema } from '@taller6mm/domain';
import { describe, expect, it } from 'vitest';
import datosJson from '../components/replicas/replicas-web.json';
import { clavesPermitidas } from './replicas-web';
import { conCabeceras, responder, servirObjetosPublicos } from './servidor-comun';
import type { CubetaVistas } from './vistas';

const datos = ReplicasWebSchema.parse(datosJson);
const una = [...clavesPermitidas(datos, 'preview')][0] ?? '';
const rutaDe = (clave: string) => `https://web.test/assets/${clave}`;
const almacen = (claves: string[]): CubetaVistas => ({
  async get(clave) {
    if (!claves.includes(clave)) return null;
    return { body: new Blob(['x']).stream(), httpEtag: '"e"', size: 1 };
  },
});

describe('servidor común (Worker y Node)', () => {
  it('sirve un modelo permitido en el entorno y nada fuera de la lista blanca', async () => {
    const peticion = new Request(rutaDe(una));
    expect((await servirObjetosPublicos(peticion, almacen([una]), 'preview'))?.status).toBe(200);
    // En producción (o en un entorno desconocido) lo `preview` no se sirve, aunque el objeto exista.
    expect(await servirObjetosPublicos(peticion, almacen([una]), 'production')).toBeNull();
    expect(await servirObjetosPublicos(peticion, almacen([una]), 'cualquier-cosa')).toBeNull();
    expect(await servirObjetosPublicos(peticion, undefined, 'preview')).toBeNull();
  });

  it('pone las cabeceras de seguridad y noindex fuera de producción', () => {
    const r = conCabeceras(new Response('x', { headers: { 'content-type': 'text/plain' } }), 'preview');
    expect(r.headers.get('x-frame-options')).toBe('DENY');
    expect(r.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(conCabeceras(new Response('x'), 'production').headers.get('x-robots-tag')).toBeNull();
  });

  it('una excepción da un 500 sin detalles y con cabeceras de seguridad', async () => {
    const r = await responder(new Request('https://web.test/'), { vistas: undefined, entorno: 'preview' }, async () => {
      throw new Error('secreto interno');
    });
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain('secreto');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
  });
});
