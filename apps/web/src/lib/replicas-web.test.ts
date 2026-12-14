import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ReplicasWebSchema, ReplicaWebAssetsManifestSchema } from '@taller6mm/domain';
import { describe, expect, it } from 'vitest';
import datosJson from '../components/replicas/replicas-web.json';
import {
  claveReplica,
  clavesPermitidas,
  datosVisor,
  estadosServibles,
  rutaReplica,
  servirReplica,
} from './replicas-web';
import type { CubetaVistas } from './vistas';

const datos = ReplicasWebSchema.parse(datosJson);
const url = (ruta: string) => `https://web.test${ruta}`;

function cubetaCon(objetos: Record<string, string>): CubetaVistas & { pedidas: string[] } {
  const pedidas: string[] = [];
  return {
    pedidas,
    async get(clave) {
      pedidas.push(clave);
      const contenido = objetos[clave];
      if (contenido === undefined) return null;
      const bytes = new TextEncoder().encode(contenido);
      return { httpEtag: '"e1"', size: bytes.byteLength, body: new Blob([bytes]).stream() };
    },
  };
}

/** Datos de prueba con un estado por réplica. */
const conEstados = (estados: Record<string, 'interno' | 'preview' | 'publico'>) => ({
  ...datos,
  replicas: Object.fromEntries(
    Object.entries(datos.replicas).map(([s, r]) => [s, { ...r, estado: estados[s] ?? r.estado }]),
  ),
});

describe('replicas-web.json frente al manifiesto del catálogo', () => {
  const manifiesto = ReplicaWebAssetsManifestSchema.parse(
    JSON.parse(
      readFileSync(
        path.join(import.meta.dirname, '..', '..', '..', '..', 'catalogo', 'replicas-web-assets.json'),
        'utf8',
      ),
    ),
  );

  it('está al día: mismas réplicas, mismo estado y mismos hashes que el manifiesto', () => {
    expect(Object.keys(datos.replicas).sort()).toEqual(manifiesto.replicas.map((r) => r.slug).sort());
    for (const r of manifiesto.replicas) {
      const d = datos.replicas[r.slug];
      expect(d?.estado, r.slug).toBe(r.estado_publicacion);
      expect(d?.lod0.sha12, r.slug).toBe(r.web.lod0.sha256.slice(0, 12));
      expect(d?.lod1.sha12, r.slug).toBe(r.web.lod1.sha256.slice(0, 12));
      expect(d?.lod0.bytes).toBe(r.web.lod0.bytes);
      for (const v of r.vistas_2d) expect(d?.vistas[v.vista].sha12).toBe(v.sha256.slice(0, 12));
    }
  });

  it('no arrastra procedencia interna (motivos, ramas, URLs de descarga, verificación)', () => {
    const texto = JSON.stringify(datosJson);
    for (const prohibido of ['motivo', 'worktree', 'huggingface', 'verificacion', 'origen', 'atribucion'])
      expect(texto, prohibido).not.toContain(prohibido);
  });
});

describe('claveReplica', () => {
  const ok = `/assets/replicas/0123456789ab/akm-lamoot/akm-lamoot.glb`;
  it('acepta /assets/replicas/<hash12>/<slug>/<archivo>.glb|webp', () => {
    expect(claveReplica(ok)).toBe('replicas/0123456789ab/akm-lamoot/akm-lamoot.glb');
    expect(claveReplica('/assets/replicas/0123456789ab/akm-lamoot/frontal.webp')).toBe(
      'replicas/0123456789ab/akm-lamoot/frontal.webp',
    );
  });

  it.each([
    '/assets/replicas/0123456789ab/akm-lamoot/akm.png',
    '/assets/replicas/0123456789ab/akm-lamoot/../x/a.glb',
    '/assets/replicas/0123456789ab/AKM/akm.glb',
    '/assets/replicas/0123456789ab/akm-lamoot/sub/a.glb',
    '/assets/replicas/0123456789ab/akm-lamoot/%2e%2e.glb',
    '/assets/replicas/0123456789AB/akm-lamoot/a.glb',
    '/assets/replicas/zzzzzzzzzzzz/akm-lamoot/a.glb',
    '/assets/replicas/0123456789ab/akm-lamoot/',
    '/assets/otra/0123456789ab/akm-lamoot/a.glb',
  ])('rechaza %s', (ruta) => {
    expect(claveReplica(ruta)).toBeNull();
  });
});

describe('puerta de entorno', () => {
  it('local y preview sirven preview y público; todo lo demás (incluido lo desconocido), solo público', () => {
    expect(estadosServibles('local')).toEqual(['preview', 'publico']);
    expect(estadosServibles('preview')).toEqual(['preview', 'publico']);
    for (const e of ['production', '', undefined, 'staging', 'PREVIEW'])
      expect(estadosServibles(e), String(e)).toEqual(['publico']);
  });

  it('en producción no hay ninguna ruta permitida mientras todo esté en «preview»', () => {
    expect(clavesPermitidas(datos, 'production').size).toBe(0);
    expect(clavesPermitidas(datos, 'preview').size).toBe(15); // AKM, Carabina AR y 1911 (AK-105 y la pistola tipo Glock, internas)
  });

  it('un interno nunca se sirve; un público se sirve en producción con sus 5 archivos', () => {
    const mezcla = conEstados({ 'akm-lamoot': 'publico', 'glock-locarem': 'interno' });
    const prod = clavesPermitidas(mezcla, 'production');
    expect(prod.size).toBe(5);
    expect([...prod].every((k) => k.includes('/akm-lamoot/'))).toBe(true);
    const prev = clavesPermitidas(mezcla, 'preview');
    expect([...prev].some((k) => k.includes('/glock-locarem/'))).toBe(false);
    expect(prev.size).toBe(15);
  });
});

describe('servirReplica', () => {
  const r = datos.replicas['akm-lamoot'];
  if (!r) throw new Error('falta akm-lamoot');
  const ruta = rutaReplica('akm-lamoot', r.lod0);
  const clave = claveReplica(ruta) ?? '';
  const permitidas = clavesPermitidas(datos, 'preview');

  it('sirve el GLB con tipo, caché inmutable y ETag', async () => {
    const cubeta = cubetaCon({ [clave]: 'glb' });
    const res = await servirReplica(new Request(url(ruta)), cubeta, permitidas);
    expect(res?.status).toBe(200);
    expect(res?.headers.get('content-type')).toBe('model/gltf-binary');
    expect(res?.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(res?.headers.get('etag')).toBe('"e1"');
    expect(await res?.text()).toBe('glb');
  });

  it('las vistas salen como image/webp', async () => {
    const v = rutaReplica('akm-lamoot', r.vistas.lateral);
    const cubeta = cubetaCon({ [claveReplica(v) ?? '']: 'webp' });
    const res = await servirReplica(new Request(url(v)), cubeta, permitidas);
    expect(res?.headers.get('content-type')).toBe('image/webp');
  });

  it('304 con If-None-Match, y HEAD sin cuerpo', async () => {
    const cubeta = cubetaCon({ [clave]: 'glb' });
    const r304 = await servirReplica(
      new Request(url(ruta), { headers: { 'if-none-match': '"e1"' } }),
      cubeta,
      permitidas,
    );
    expect(r304?.status).toBe(304);
    const head = await servirReplica(new Request(url(ruta), { method: 'HEAD' }), cubeta, permitidas);
    expect(head?.status).toBe(200);
    expect(await head?.text()).toBe('');
  });

  it('en producción un archivo «preview» no se sirve ni se pregunta a R2 por él', async () => {
    const cubeta = cubetaCon({ [clave]: 'glb' });
    const res = await servirReplica(new Request(url(ruta)), cubeta, clavesPermitidas(datos, 'production'));
    expect(res).toBeNull();
    expect(cubeta.pedidas).toEqual([]);
  });

  it('un archivo con forma válida pero fuera del manifiesto no consulta R2', async () => {
    const cubeta = cubetaCon({});
    expect(
      await servirReplica(new Request(url('/assets/replicas/0123456789ab/akm-lamoot/otro.glb')), cubeta, permitidas),
    ).toBeNull();
    expect(cubeta.pedidas).toEqual([]);
  });

  it('solo GET y HEAD; sin cubeta, pasa de largo; objeto ausente, null', async () => {
    const cubeta = cubetaCon({ [clave]: 'glb' });
    expect(await servirReplica(new Request(url(ruta), { method: 'POST' }), cubeta, permitidas)).toBeNull();
    expect(await servirReplica(new Request(url(ruta)), undefined, permitidas)).toBeNull();
    expect(await servirReplica(new Request(url(ruta)), cubetaCon({}), permitidas)).toBeNull();
  });
});

describe('datosVisor', () => {
  it('da las rutas del modelo y las tres vistas en preview, y nada en producción', () => {
    const v = datosVisor(datos, 'akm-lamoot', 'preview');
    expect(v?.vistas.map((x) => x.id)).toEqual(['tres-cuartos', 'lateral', 'frontal']);
    expect(v?.modelo.lod0).toMatch(/^\/assets\/replicas\/[0-9a-f]{12}\/akm-lamoot\/akm-lamoot\.glb$/);
    expect(v?.modelo.lod1).toMatch(/akm-lamoot-lod1\.glb$/);
    expect(datosVisor(datos, 'akm-lamoot', 'production')).toBeNull();
    expect(datosVisor(datos, 'akm-lamoot', undefined)).toBeNull();
    expect(datosVisor(datos, 'no-existe', 'preview')).toBeNull();
  });

  it('cada ruta generada es una que el Worker acepta', () => {
    const permitidas = clavesPermitidas(datos, 'preview');
    const v = datosVisor(datos, 'pistola-1911-solid3ddd', 'preview');
    for (const ruta of [...Object.values(v?.modelo ?? {}), ...(v?.vistas.map((x) => x.url) ?? [])])
      expect(permitidas.has(claveReplica(ruta) ?? ''), ruta).toBe(true);
  });
});
