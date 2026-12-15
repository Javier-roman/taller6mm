// Composición del entorno en Node (servidor propio, ADR-0013): SQLite en archivos y objetos en una carpeta.
// Solo configuración por variables de entorno (nada de secretos en el código):
//   DATA_DIR       carpeta de datos (por defecto ./datos): core.sqlite, mercado.sqlite, busqueda.sqlite y objetos/
//   ENVIRONMENT    local | preview | production (sin valor se asume production: falla cerrado, como en el Worker)
//   SITE_ORIGIN    origen público (https://…); vacío = origen de la petición
//   RITMO_SECRET   sal del HMAC del límite de ritmo
/// <reference types="node" />
import path from 'node:path';
import { relojSistema } from '@taller6mm/platform';
import { almacenObjetosEnFicheros, BaseDeDatosNode } from '@taller6mm/platform/node';
import type { EntornoWeb } from './tipos';

export const NOMBRES_BASES = { CORE: 'core.sqlite', MERCADO: 'mercado.sqlite', BUSQUEDA: 'busqueda.sqlite' } as const;

let compuesto: EntornoWeb | undefined;

/** Abre las bases una sola vez por proceso. Falla si faltan: se migran antes con `pnpm web:node:preparar`. */
export function entorno(): EntornoWeb {
  if (compuesto) return compuesto;
  const datos = path.resolve(process.env['DATA_DIR'] || 'datos');
  const abrir = (archivo: string) => new BaseDeDatosNode(path.join(datos, archivo));
  compuesto = {
    CORE: abrir(NOMBRES_BASES.CORE),
    MERCADO: abrir(NOMBRES_BASES.MERCADO),
    BUSQUEDA: abrir(NOMBRES_BASES.BUSQUEDA),
    VISTAS: almacenObjetosEnFicheros(path.join(datos, 'objetos')),
    ENVIRONMENT: process.env['ENVIRONMENT'] || 'production',
    SITE_ORIGIN: process.env['SITE_ORIGIN'] || undefined,
    RITMO_SECRET: process.env['RITMO_SECRET'] || undefined,
    reloj: relojSistema,
  };
  return compuesto;
}
