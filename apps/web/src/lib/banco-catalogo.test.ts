import { type CatalogSnapshot, catalogEpochOf } from '@taller6mm/compat';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { coincideEtag, responderCatalogo, TTL_MEMORIA_MS, vaciarMemoriaCatalogo } from './banco-catalogo';

const cuerpo = {
  schemaVersion: 1 as const,
  platform: { slug: 'm4a1', name: 'M4A1', mechanisms: ['AEG'], isDemo: true, source: null },
  replicas: [],
  parts: [],
  interfaces: [],
  dimensions: [],
  slots: [],
  mounts: [],
  adapters: [],
  overrides: [],
};
const snap = async (): Promise<CatalogSnapshot> => ({ ...cuerpo, catalogEpoch: await catalogEpochOf(cuerpo) });
const llamar = (
  query: string,
  construir: (p: string) => Promise<CatalogSnapshot | null>,
  cab: Record<string, string> = {},
  t = 0,
) => {
  const url = new URL(`https://x.test/api/v1/banco/catalogo${query}`);
  return responderCatalogo(new Request(url, { headers: cab }), url, construir, 'previa', t);
};

beforeEach(() => vaciarMemoriaCatalogo());

describe('GET /api/v1/banco/catalogo', () => {
  test('200 con JSON, ETag y caché corta', async () => {
    const s = await snap();
    const r = await llamar('?plataforma=m4a1', async () => s);
    expect(r.status).toBe(200);
    expect(r.headers.get('etag')).toBe(`"${s.catalogEpoch}"`);
    expect(r.headers.get('cache-control')).toContain('max-age=60');
    expect(r.headers.get('access-control-allow-origin')).toBeNull();
    expect(await r.json()).toEqual(s);
  });

  test('304 si If-None-Match coincide (también débil o en lista)', async () => {
    const s = await snap();
    for (const cab of [`"${s.catalogEpoch}"`, `W/"${s.catalogEpoch}"`, `"otro", "${s.catalogEpoch}"`, '*']) {
      vaciarMemoriaCatalogo();
      const r = await llamar('?plataforma=m4a1', async () => s, { 'if-none-match': cab });
      expect(r.status, cab).toBe(304);
      expect(await r.text()).toBe('');
    }
    expect((await llamar('?plataforma=m4a1', async () => s, { 'if-none-match': '"zzz"' })).status).toBe(200);
    expect(coincideEtag(null, '"a"')).toBe(false);
  });

  test('parámetros no válidos → 400 sin eco ni detalles', async () => {
    const construir = vi.fn(async () => null);
    for (const q of [
      '',
      '?plataforma=',
      '?plataforma=M4',
      '?plataforma=../x',
      '?plataforma=a&plataforma=b',
      '?plataforma=m4a1&x=1',
      '?x=1',
      `?plataforma=${'a'.repeat(81)}`,
      "?plataforma='; DROP TABLE x;--",
    ]) {
      const r = await llamar(q, construir);
      expect(r.status, q).toBe(400);
      expect(r.headers.get('cache-control')).toBe('no-store');
      expect(JSON.stringify(await r.json())).not.toContain('DROP');
    }
    expect(construir).not.toHaveBeenCalled();
  });

  test('plataforma desconocida → 404 genérico', async () => {
    const r = await llamar('?plataforma=nada', async () => null);
    expect(r.status).toBe(404);
    expect(JSON.stringify(await r.json())).not.toContain('nada');
  });

  test('un fallo de la base → 500 sin detalles internos', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await llamar('?plataforma=m4a1', async () => {
      throw new Error('SQLITE_ERROR: tabla secreta');
    });
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain('SQLITE');
    expect(JSON.stringify(log.mock.calls)).not.toContain('secreta');
    log.mockRestore();
  });

  test('una instantánea que incumple el contrato no se entrega', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const mala = { ...(await snap()), platform: { slug: 'M4 MAL' } } as unknown as CatalogSnapshot;
    expect((await llamar('?plataforma=m4a1', async () => mala)).status).toBe(500);
    log.mockRestore();
  });

  test('un fallo no se reintenta durante 30 s y las peticiones simultáneas comparten la reconstrucción', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const falla = vi.fn(async () => {
      throw new Error('x');
    });
    await llamar('?plataforma=m4a1', falla, {}, 0);
    await llamar('?plataforma=m4a1', falla, {}, 29_000);
    expect(falla).toHaveBeenCalledTimes(1);
    await llamar('?plataforma=m4a1', falla, {}, 31_000);
    expect(falla).toHaveBeenCalledTimes(2);
    log.mockRestore();
    vaciarMemoriaCatalogo();
    const s = await snap();
    const lenta = vi.fn(async () => s);
    await Promise.all([
      llamar('?plataforma=m4a1', lenta),
      llamar('?plataforma=m4a1', lenta),
      llamar('?plataforma=m4a1', lenta),
    ]);
    expect(lenta).toHaveBeenCalledTimes(1);
  });

  test('fuera de producción la caché es privada', async () => {
    const r = await llamar('?plataforma=m4a1', async () => snap());
    expect(r.headers.get('cache-control')).toContain('private');
  });

  test('reutiliza la instantánea 60 s y luego vuelve a construirla', async () => {
    const s = await snap();
    const construir = vi.fn(async () => s);
    await llamar('?plataforma=m4a1', construir, {}, 0);
    await llamar('?plataforma=m4a1', construir, {}, TTL_MEMORIA_MS - 1);
    expect(construir).toHaveBeenCalledTimes(1);
    await llamar('?plataforma=m4a1', construir, {}, TTL_MEMORIA_MS + 1);
    expect(construir).toHaveBeenCalledTimes(2);
  });
});
