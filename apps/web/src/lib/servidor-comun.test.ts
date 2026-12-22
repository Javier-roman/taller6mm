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

describe('protección contra extracción en la cadena común', () => {
  const peticionDe = (ruta: string) => new Request(`https://web.test${ruta}`);

  it('frena los assets antes de tocar el almacén (429) y no frena lo que no es un asset', async () => {
    let lecturas = 0;
    const contador: CubetaVistas = {
      async get() {
        lecturas += 1;
        return null;
      },
    };
    const frenar = async () => new Response('x', { status: 429 });
    expect((await servirObjetosPublicos(peticionDe(`/assets/${una}`), contador, 'preview', frenar))?.status).toBe(429);
    expect(lecturas).toBe(0);
    expect(await servirObjetosPublicos(peticionDe('/plataformas/m4'), contador, 'preview', frenar)).toBeNull();
  });

  it('nunca sirve índices de directorio ni rutas fuera de la lista blanca', async () => {
    const todo: CubetaVistas = { get: async () => ({ body: new Blob(['x']).stream(), httpEtag: '"e"', size: 1 }) };
    for (const ruta of [
      '/assets/',
      '/assets/armeria/',
      '/assets/replicas/',
      '/assets/replicas/../x',
      '/assets/replicas/%2e%2e/x',
    ])
      expect(await servirObjetosPublicos(peticionDe(ruta), todo, 'preview'), ruta).toBeNull();
  });

  it('los assets llevan caché inmutable, noai y la reserva TDM (con política si hay origen)', async () => {
    const r = await responder(
      peticionDe(`/assets/${una}`),
      { vistas: almacen([una]), entorno: 'preview', origen: 'https://web.test' },
      async () => new Response('no', { status: 404 }),
    );
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toContain('immutable');
    expect(r.headers.get('x-robots-tag')).toBe('noindex, nofollow, noai, noimageai');
    expect(r.headers.get('tdm-reservation')).toBe('1');
    expect(r.headers.get('tdm-policy')).toBe('https://web.test/.well-known/tdm-policy.json');
  });

  it('la respuesta 429 del freno también lleva cabeceras y no se cachea', async () => {
    const frenar = async () => new Response('x', { status: 429, headers: { 'cache-control': 'no-store' } });
    const r = await responder(
      peticionDe(`/assets/${una}`),
      { vistas: almacen([una]), entorno: 'production', frenar },
      async () => new Response('no'),
    );
    expect(r.status).toBe(429);
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('tdm-reservation')).toBe('1');
  });
});
