// Batería del almacén de objetos: R2 (workerd) y sistema de ficheros (Node).
import { describe, expect, test } from 'vitest';
import type { AlmacenObjetos } from '../../src/contratos.ts';

const leer = async (b: ReadableStream<Uint8Array> | null): Promise<string> => (b ? new Response(b).text() : '');

export function probarAlmacenObjetos(nombre: string, fabrica: () => Promise<AlmacenObjetos>): void {
  describe(`AlmacenObjetos · ${nombre}`, () => {
    test('put y get devuelven el mismo contenido, tamaño y una ETag entre comillas', async () => {
      const a = await fabrica();
      await a.put('armeria/abc/lateral.webp', 'hola');
      const o = await a.get('armeria/abc/lateral.webp');
      expect(o?.size).toBe(4);
      expect(o?.httpEtag).toMatch(/^"[^"]+"$/);
      expect(await leer(o?.body ?? null)).toBe('hola');
    });

    test('bytes binarios intactos', async () => {
      const a = await fabrica();
      const bytes = Uint8Array.from([0, 255, 1, 128, 10, 13]);
      await a.put('replicas/h/x.glb', bytes);
      const o = await a.get('replicas/h/x.glb');
      expect(new Uint8Array(await new Response(o?.body).arrayBuffer())).toEqual(bytes);
    });

    test('la ETag es estable mientras no cambia el objeto y cambia si cambia el contenido', async () => {
      const a = await fabrica();
      await a.put('e/uno', 'v1');
      const e1 = (await a.get('e/uno'))?.httpEtag;
      expect((await a.head('e/uno'))?.httpEtag).toBe(e1);
      expect((await a.get('e/uno'))?.httpEtag).toBe(e1);
      await new Promise((r) => setTimeout(r, 20));
      await a.put('e/uno', 'version-2');
      expect((await a.get('e/uno'))?.httpEtag).not.toBe(e1);
    });

    test('un objeto ausente da null, y delete es idempotente', async () => {
      const a = await fabrica();
      expect(await a.get('no/existe')).toBeNull();
      expect(await a.head('no/existe')).toBeNull();
      await a.put('d/x', 'x');
      await a.delete('d/x');
      await a.delete('d/x');
      expect(await a.get('d/x')).toBeNull();
    });

    test('una «carpeta» no es un objeto', async () => {
      const a = await fabrica();
      await a.put('carpeta/dentro', 'x');
      expect(await a.get('carpeta')).toBeNull();
    });

    test('list: orden lexicográfico, prefijo y límite con truncada', async () => {
      const a = await fabrica();
      for (const k of ['l/b', 'l/a', 'l/c/d', 'otro/x']) await a.put(k, k);
      const todo = await a.list({ prefix: 'l/' });
      expect(todo).toEqual({ claves: ['l/a', 'l/b', 'l/c/d'], truncada: false });
      const dos = await a.list({ prefix: 'l/', limit: 2 });
      expect(dos).toEqual({ claves: ['l/a', 'l/b'], truncada: true });
      expect((await a.list({ prefix: 'l/c' })).claves).toEqual(['l/c/d']);
    });

    test.each([
      '../fuera',
      'a/../../fuera',
      '/absoluta',
      'a//b',
      'a/./b',
      'a\\b',
      'C:/windows',
      'con\0nul',
      '',
      'termina/',
      'x'.repeat(1025),
    ])('rechaza la clave hostil %.30j en todas las operaciones', async (clave) => {
      const a = await fabrica();
      await expect(a.get(clave)).rejects.toThrow();
      await expect(a.head(clave)).rejects.toThrow();
      await expect(a.put(clave, 'x')).rejects.toThrow();
      await expect(a.delete(clave)).rejects.toThrow();
    });
  });
}
