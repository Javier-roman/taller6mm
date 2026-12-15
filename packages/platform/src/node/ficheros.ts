// Almacén de objetos sobre el sistema de ficheros (sustituye a R2 en el servidor; Caddy servirá la misma carpeta).
// Las claves pasan por `validarClave` y la ruta resultante debe quedar dentro de la raíz (defensa en profundidad).
import { createReadStream } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { validarClave, validarPrefijo } from '../clave.ts';
import type { AlmacenObjetos, MetaObjeto, ObjetoLeido } from '../contratos.ts';

const esNoExiste = (e: unknown): boolean =>
  typeof e === 'object' && e !== null && 'code' in e && (e.code === 'ENOENT' || e.code === 'ENOTDIR');

/** Flujo web con contrapresión a partir de un flujo de Node (`Readable.toWeb` devuelve un tipo incompatible con el global). */
function aFlujoWeb(abrir: () => AsyncIterable<Buffer>): ReadableStream<Uint8Array> {
  // El archivo se abre en la primera lectura: quien solo mira la ETag (o cancela) no deja un descriptor abierto
  // (en Windows eso bloquearía el renombrado de la siguiente escritura).
  let it: AsyncIterator<Buffer> | undefined;
  return new ReadableStream<Uint8Array>(
    {
      async pull(control) {
        it ??= abrir()[Symbol.asyncIterator]();
        const r = await it.next();
        if (r.done) control.close();
        else control.enqueue(new Uint8Array(r.value));
      },
      async cancel() {
        await it?.return?.();
      },
      // highWaterMark 0: no lee por adelantado, así que no abre el archivo hasta que alguien pide datos.
    },
    { highWaterMark: 0 },
  );
}

export function almacenObjetosEnFicheros(raiz: string): AlmacenObjetos {
  const base = path.resolve(raiz);
  const rutaDe = (clave: string): string => {
    const ruta = path.resolve(base, ...validarClave(clave).split('/'));
    if (!ruta.startsWith(base + path.sep)) throw new Error('La ruta sale de la raíz del almacén');
    return ruta;
  };
  /** ETag débil de verdad barato: tamaño y mtime. Las rutas con hash son inmutables, así que basta para 304. */
  const meta = async (clave: string): Promise<(MetaObjeto & { ruta: string }) | null> => {
    const ruta = rutaDe(clave);
    try {
      const s = await stat(ruta);
      if (!s.isFile()) return null;
      return { ruta, size: s.size, httpEtag: `"${s.size.toString(16)}-${Math.floor(s.mtimeMs).toString(16)}"` };
    } catch (e) {
      if (esNoExiste(e)) return null;
      throw e;
    }
  };
  const caminar = async (dir: string, salida: string[]): Promise<void> => {
    let entradas: import('node:fs').Dirent[];
    try {
      entradas = await readdir(dir, { withFileTypes: true });
    } catch (e) {
      if (esNoExiste(e)) return;
      throw e;
    }
    for (const entrada of entradas) {
      const hija = path.join(dir, entrada.name);
      if (entrada.isDirectory()) await caminar(hija, salida);
      else if (entrada.isFile() && !entrada.name.endsWith('.tmp')) {
        salida.push(path.relative(base, hija).split(path.sep).join('/'));
      }
    }
  };

  return {
    async get(clave): Promise<ObjetoLeido | null> {
      const m = await meta(clave);
      if (!m) return null;
      return { body: aFlujoWeb(() => createReadStream(m.ruta)), httpEtag: m.httpEtag, size: m.size };
    },
    async head(clave) {
      const m = await meta(clave);
      return m && { httpEtag: m.httpEtag, size: m.size };
    },
    async put(clave, valor) {
      const ruta = rutaDe(clave);
      await mkdir(path.dirname(ruta), { recursive: true });
      // Escritura atómica: nadie lee un objeto a medias.
      const temporal = `${ruta}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(temporal, valor);
      // En Windows, renombrar sobre un archivo que alguien está leyendo da EPERM un instante: se reintenta.
      for (let intento = 1; ; intento++) {
        try {
          await rename(temporal, ruta);
          break;
        } catch (e) {
          const code = typeof e === 'object' && e !== null && 'code' in e ? e.code : undefined;
          if (intento >= 5 || (code !== 'EPERM' && code !== 'EBUSY')) {
            await rm(temporal, { force: true });
            throw e;
          }
          await new Promise((r) => setTimeout(r, 20 * intento));
        }
      }
    },
    async delete(clave) {
      await rm(rutaDe(clave), { force: true });
    },
    async list(opciones) {
      const prefijo = validarPrefijo(opciones?.prefix ?? '');
      const limite = opciones?.limit ?? 1000;
      const todas: string[] = [];
      const hasta = prefijo.lastIndexOf('/');
      await caminar(hasta < 0 ? base : path.resolve(base, ...prefijo.slice(0, hasta).split('/')), todas);
      const claves = todas.filter((c) => c.startsWith(prefijo)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      return { claves: claves.slice(0, limite), truncada: claves.length > limite };
    },
  };
}
