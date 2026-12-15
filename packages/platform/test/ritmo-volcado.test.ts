// Límite de ritmo en SQLite y volcado de objetos (Node). Contra archivos reales en un directorio temporal.
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { almacenObjetosEnFicheros, BaseDeDatosNode, LimitadorRitmoSqlite, volcarObjetos } from '../src/node/index.ts';

const directorios: string[] = [];
const temporal = async () => {
  const d = await mkdtemp(path.join(tmpdir(), 'taller6mm-ritmo-'));
  directorios.push(d);
  return d;
};
afterAll(async () => {
  for (const d of directorios) await rm(d, { recursive: true, force: true });
});

describe('LimitadorRitmoSqlite', () => {
  const ventana = { limite: 3, duracionMs: 10_000 };

  test('permite hasta el límite y luego bloquea con Retry-After', async () => {
    const l = new LimitadorRitmoSqlite(new BaseDeDatosNode(), 'busqueda', ventana);
    for (const restantes of [2, 1, 0]) expect(await l.comprobar('a', 0)).toMatchObject({ permitido: true, restantes });
    expect(await l.comprobar('a', 4000)).toEqual({ permitido: false, restantes: 0, reintentarEn: 6 });
  });

  test('cada clave y cada limitador cuentan aparte, y la ventana se reinicia', async () => {
    const bd = new BaseDeDatosNode();
    const a = new LimitadorRitmoSqlite(bd, 'a', { limite: 1, duracionMs: 1000 });
    const b = new LimitadorRitmoSqlite(bd, 'b', { limite: 1, duracionMs: 1000 });
    expect((await a.comprobar('x', 0)).permitido).toBe(true);
    expect((await a.comprobar('y', 0)).permitido).toBe(true);
    expect((await b.comprobar('x', 0)).permitido).toBe(true);
    expect((await a.comprobar('x', 10)).permitido).toBe(false);
    expect((await a.comprobar('x', 1000)).permitido).toBe(true);
    expect((await a.comprobar('x', 1001)).permitido).toBe(false);
  });

  test('el contador sobrevive a un reinicio y lo comparten dos conexiones al mismo archivo', async () => {
    const archivo = path.join(await temporal(), 'ritmo.sqlite');
    const uno = new BaseDeDatosNode(archivo);
    const dos = new BaseDeDatosNode(archivo);
    try {
      const l1 = new LimitadorRitmoSqlite(uno, 'x', { limite: 2, duracionMs: 60_000 });
      const l2 = new LimitadorRitmoSqlite(dos, 'x', { limite: 2, duracionMs: 60_000 });
      expect((await l1.comprobar('k', 0)).permitido).toBe(true);
      expect((await l2.comprobar('k', 1)).permitido).toBe(true);
      expect((await l1.comprobar('k', 2)).permitido).toBe(false);
    } finally {
      uno.close();
      dos.close();
    }
    const tras = new BaseDeDatosNode(archivo);
    try {
      expect(
        (await new LimitadorRitmoSqlite(tras, 'x', { limite: 2, duracionMs: 60_000 }).comprobar('k', 3)).permitido,
      ).toBe(false);
    } finally {
      tras.close();
    }
  });

  test('purga las ventanas caducadas de su limitador y deja las vigentes', async () => {
    const bd = new BaseDeDatosNode();
    const l = new LimitadorRitmoSqlite(bd, 'p', { limite: 1, duracionMs: 1000 });
    for (let i = 0; i < 499; i++) await l.comprobar(`viejo${i}`, 0);
    await l.comprobar('vigente', 5000); // llamada 500: dispara la purga
    const claves = bd.consultar<{ clave: string }>('SELECT clave FROM ritmo').map((f) => f.clave);
    expect(claves).toEqual(['vigente']);
  });
});

describe('volcarObjetos', () => {
  const sha = (s: string) => createHash('sha256').update(s).digest('hex');

  test('copia con su clave, es repetible y solo reescribe lo que cambia', async () => {
    const dir = await temporal();
    const origen = path.join(dir, 'origen');
    await mkdir(origen);
    await writeFile(path.join(origen, 'a.glb'), 'modelo');
    await writeFile(path.join(origen, 'b.webp'), 'vista');
    const almacen = almacenObjetosEnFicheros(path.join(dir, 'objetos'));
    const entradas = [
      { clave: 'replicas/aaaaaaaaaaaa/x/a.glb', origen: path.join(origen, 'a.glb'), sha256: sha('modelo') },
      { clave: 'replicas/aaaaaaaaaaaa/x/b.webp', origen: path.join(origen, 'b.webp') },
    ];
    expect(await volcarObjetos(almacen, entradas)).toEqual({ copiados: 2, sinCambios: 0 });
    const etag = (await almacen.head(entradas[0]?.clave ?? ''))?.httpEtag;
    expect(await volcarObjetos(almacen, entradas)).toEqual({ copiados: 0, sinCambios: 2 });
    expect((await almacen.head(entradas[0]?.clave ?? ''))?.httpEtag).toBe(etag);
    expect(await new Response((await almacen.get(entradas[1]?.clave ?? ''))?.body).text()).toBe('vista');
    // Mismo tamaño, distinto contenido: se reescribe.
    await writeFile(path.join(origen, 'b.webp'), 'vistA');
    expect(await volcarObjetos(almacen, entradas)).toEqual({ copiados: 1, sinCambios: 1 });
  });

  test('rechaza un archivo cuyo SHA-256 no coincide y una clave hostil', async () => {
    const dir = await temporal();
    await writeFile(path.join(dir, 'a.glb'), 'modelo');
    const almacen = almacenObjetosEnFicheros(path.join(dir, 'objetos'));
    await expect(
      volcarObjetos(almacen, [{ clave: 'replicas/h/x/a.glb', origen: path.join(dir, 'a.glb'), sha256: sha('otro') }]),
    ).rejects.toThrow(/SHA-256/);
    expect(await almacen.head('replicas/h/x/a.glb')).toBeNull();
    await expect(volcarObjetos(almacen, [{ clave: '../fuera', origen: path.join(dir, 'a.glb') }])).rejects.toThrow();
  });
});
