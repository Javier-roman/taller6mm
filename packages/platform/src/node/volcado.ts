// Volcado de objetos al almacén del servidor (la carpeta de volumen): copia archivos locales bajo sus claves, comprobando
// el SHA-256 cuando se conoce y sin reescribir lo que ya es idéntico (repetible). No toca ningún servicio remoto.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { AlmacenObjetos } from '../contratos.ts';

export interface EntradaVolcado {
  /** Clave destino (`replicas/<sha12>/<slug>/<archivo>`); el almacén la valida. */
  readonly clave: string;
  /** Archivo local de origen. */
  readonly origen: string;
  /** Si se da, el contenido del origen debe tener este SHA-256 (hex); si no, se vuelca sin comprobar. */
  readonly sha256?: string;
}
export interface ResultadoVolcado {
  readonly copiados: number;
  readonly sinCambios: number;
}

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

export async function volcarObjetos(
  almacen: AlmacenObjetos,
  entradas: readonly EntradaVolcado[],
): Promise<ResultadoVolcado> {
  let copiados = 0;
  let sinCambios = 0;
  for (const e of entradas) {
    const bytes = await readFile(e.origen);
    const hash = sha256(bytes);
    if (e.sha256 !== undefined && hash !== e.sha256.toLowerCase())
      throw new Error(`${e.origen} no coincide con su SHA-256 esperado; no se vuelca.`);
    const actual = await almacen.get(e.clave);
    if (actual?.body && actual.size === bytes.byteLength) {
      const existente = new Uint8Array(await new Response(actual.body).arrayBuffer());
      if (sha256(existente) === hash) {
        sinCambios++;
        continue;
      }
    } else await actual?.body?.cancel();
    await almacen.put(e.clave, bytes);
    copiados++;
  }
  return { copiados, sinCambios };
}
