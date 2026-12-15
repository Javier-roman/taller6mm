// Validación de claves de objeto, común a todas las implementaciones: la misma política en R2 y en disco evita que
// una clave hostil (`../`, rutas absolutas, `C:`, barras invertidas) llegue a leer fuera de la raíz en el servidor.
import { z } from 'zod';

const MAX_BYTES = 1024;
// biome-ignore lint/suspicious/noControlCharactersInRegex: se rechazan a propósito los caracteres de control.
const CONTROL = /[\u0000-\u001f\u007f]/;

export const ClaveObjetoSchema = z
  .string()
  .min(1)
  .refine((c) => new TextEncoder().encode(c).length <= MAX_BYTES, 'clave demasiado larga')
  .refine((c) => !CONTROL.test(c), 'caracteres de control')
  .refine((c) => !/[\\:]/.test(c), 'barra invertida o dos puntos')
  .refine((c) => c.split('/').every((s) => s !== '' && s !== '.' && s !== '..'), 'segmento vacío, «.» o «..»');

export class ClaveObjetoInvalida extends Error {
  constructor() {
    super('Clave de objeto no válida');
    this.name = 'ClaveObjetoInvalida';
  }
}

/** Devuelve la clave si es válida o lanza `ClaveObjetoInvalida`. */
export function validarClave(clave: string): string {
  if (!ClaveObjetoSchema.safeParse(clave).success) throw new ClaveObjetoInvalida();
  return clave;
}

/** Prefijo de listado: como una clave, pero puede ser vacío o terminar en «/» o en medio de un nombre. */
export function validarPrefijo(prefijo: string): string {
  if (prefijo === '') return prefijo;
  validarClave(prefijo.endsWith('/') ? prefijo.slice(0, -1) || 'x' : prefijo);
  return prefijo;
}
