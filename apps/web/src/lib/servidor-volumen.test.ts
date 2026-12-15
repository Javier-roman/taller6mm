// El servidor Node sirve vistas y modelos desde la carpeta de volumen (almacén de ficheros real) con la misma cadena que el
// Worker con R2: lista blanca por entorno, tipos MIME, ETag/304, caché inmutable y cabeceras de seguridad.
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ReplicasWebSchema } from '@taller6mm/domain';
import { almacenObjetosEnFicheros } from '@taller6mm/platform/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import manifiestoVistas from '../components/armeria/vistas.json';
import datosJson from '../components/replicas/replicas-web.json';
import { clavesPermitidas } from './replicas-web';
import { conCabeceras, servirObjetosPublicos } from './servidor-comun';

const datos = ReplicasWebSchema.parse(datosJson);
const permitidas = (entorno: string) => [...clavesPermitidas(datos, entorno)];
const enPreview = permitidas('preview');
const enProduccion = new Set(permitidas('production'));
const soloPreview = enPreview.find((c) => !enProduccion.has(c));
const vista = Object.keys(manifiestoVistas.archivos)[0];

let raiz = '';
const almacen = () => almacenObjetosEnFicheros(raiz);
const pedir = (clave: string, init?: RequestInit) =>
  servirObjetosPublicos(new Request(`https://web.test/assets/${clave}`, init), almacen(), 'preview');

beforeAll(async () => {
  raiz = await mkdtemp(path.join(tmpdir(), 'taller6mm-volumen-'));
  await mkdir(raiz, { recursive: true });
  const a = almacen();
  for (const c of enPreview) await a.put(c, c.endsWith('.glb') ? 'glTF-falso' : 'RIFF-falso');
  await a.put(`armeria/${manifiestoVistas.hash}/${vista}`, 'RIFF-vista');
  // Un archivo que existe en disco pero NO está en el manifiesto: nunca debe servirse.
  await a.put('replicas/000000000000/intruso/intruso.glb', 'no');
  await a.put('secreto.txt', 'no');
});
afterAll(async () => {
  await rm(raiz, { recursive: true, force: true });
});

describe('objetos desde el volumen', () => {
  it('sirve un modelo y una vista con su tipo MIME y caché inmutable por hash', async () => {
    const glb = enPreview.find((c) => c.endsWith('.glb')) ?? '';
    const webp = enPreview.find((c) => c.endsWith('.webp')) ?? '';
    const g = await pedir(glb);
    expect(g?.status).toBe(200);
    expect(g?.headers.get('content-type')).toBe('model/gltf-binary');
    expect(g?.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(await g?.text()).toBe('glTF-falso');
    const w = await pedir(webp);
    expect(w?.headers.get('content-type')).toBe('image/webp');
    const v = await pedir(`armeria/${manifiestoVistas.hash}/${vista}`);
    expect(v?.status).toBe(200);
    expect(v?.headers.get('content-type')).toBe('image/webp');
  });

  it('ETag, 304 con If-None-Match y HEAD sin cuerpo', async () => {
    const clave = enPreview[0] ?? '';
    const etag = (await pedir(clave))?.headers.get('etag') ?? '';
    expect(etag).toMatch(/^"[^"]+"$/);
    expect((await pedir(clave, { headers: { 'if-none-match': etag } }))?.status).toBe(304);
    const h = await pedir(clave, { method: 'HEAD' });
    expect(h?.status).toBe(200);
    expect(await h?.text()).toBe('');
  });

  it('solo lo de la lista blanca: lo que no está en el manifiesto o no es del entorno cae al 404 de Astro', async () => {
    expect(await pedir('replicas/000000000000/intruso/intruso.glb')).toBeNull();
    expect(await pedir('secreto.txt')).toBeNull();
    expect(await pedir('replicas/../secreto.txt')).toBeNull();
    expect(await pedir(`armeria/${manifiestoVistas.hash}/../../secreto.webp`)).toBeNull();
    expect(await pedir('replicas/aaaaaaaaaaaa/x/y.glb')).toBeNull(); // permitido por forma, ausente del manifiesto
    // En producción (o un entorno desconocido) un modelo `preview` no se sirve aunque el archivo esté en el volumen.
    expect(soloPreview).toBeDefined();
    const en = (c: string, entorno: string) =>
      servirObjetosPublicos(new Request(`https://web.test/assets/${c}`), almacen(), entorno);
    expect(await en(soloPreview ?? '', 'production')).toBeNull();
    expect(await en(soloPreview ?? '', 'raro')).toBeNull();
    expect((await en(soloPreview ?? '', 'preview'))?.status).toBe(200);
    expect(await pedir(enPreview[0] ?? '', { method: 'POST' })).toBeNull();
  });

  it('las respuestas llevan las cabeceras de seguridad del Worker', async () => {
    const r = conCabeceras((await pedir(enPreview[0] ?? '')) as Response, 'preview');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('x-frame-options')).toBe('DENY');
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(r.headers.get('cache-control')).toContain('immutable');
  });
});
