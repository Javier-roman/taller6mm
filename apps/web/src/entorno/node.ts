// Composición del entorno en Node (servidor propio, ADR-0013): SQLite en archivos y objetos en una carpeta.
// Solo configuración por variables de entorno (nada de secretos en el código):
//   DATA_DIR       carpeta de datos (por defecto ./datos): core.sqlite, mercado.sqlite, busqueda.sqlite, ritmo.sqlite y objetos/
//   ENVIRONMENT    local | preview | production (sin valor se asume production: falla cerrado, como en el Worker)
//   SITE_ORIGIN    origen público (https://…); vacío = origen de la petición
//   RITMO_SECRET   sal del HMAC del límite de ritmo
//   CONTACTO_LEGAL correo de avisos legales y retirada de contenido (opcional; se muestra en /condiciones)
//   TRASTIENDA_SECRET  secreto de la Trastienda (≥ 32 caracteres); sin él, /trastienda responde 404
/// <reference types="node" />
import path from 'node:path';
import { type LimitadorRitmo, relojSistema } from '@taller6mm/platform';
import { almacenObjetosEnFicheros, BaseDeDatosNode, LimitadorRitmoSqlite } from '@taller6mm/platform/node';
import { CABECERA_IP_NODE } from '../lib/ip-cliente';
import { type NombreLimite, VENTANAS } from '../lib/ritmo';
import type { EntornoWeb } from './tipos';

/** Base del límite de ritmo: aparte de `core` para no competir por su bloqueo de escritura; se crea sola al abrirla. */
export const BASE_RITMO = 'ritmo.sqlite';

export const NOMBRES_BASES = { CORE: 'core.sqlite', MERCADO: 'mercado.sqlite', BUSQUEDA: 'busqueda.sqlite' } as const;

let compuesto: EntornoWeb | undefined;

/** Abre las bases una sola vez por proceso. Falla si faltan: se migran antes con `pnpm web:node:preparar`. */
export function entorno(): EntornoWeb {
  if (compuesto) return compuesto;
  const datos = path.resolve(process.env['DATA_DIR'] || 'datos');
  const abrir = (archivo: string) => new BaseDeDatosNode(path.join(datos, archivo));
  // El límite de ritmo escribe en cada petición: WAL y `synchronous=NORMAL` lo dejan barato. Compartido entre procesos y reinicios.
  const ritmo = abrir(BASE_RITMO);
  ritmo.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL');
  const limitadores = new Map<NombreLimite, LimitadorRitmo>();
  compuesto = {
    CORE: abrir(NOMBRES_BASES.CORE),
    MERCADO: abrir(NOMBRES_BASES.MERCADO),
    BUSQUEDA: abrir(NOMBRES_BASES.BUSQUEDA),
    VISTAS: almacenObjetosEnFicheros(path.join(datos, 'objetos')),
    ENVIRONMENT: process.env['ENVIRONMENT'] || 'production',
    SITE_ORIGIN: process.env['SITE_ORIGIN'] || undefined,
    RITMO_SECRET: process.env['RITMO_SECRET'] || undefined,
    CONTACTO_LEGAL: process.env['CONTACTO_LEGAL'] || undefined,
    TRASTIENDA_SECRET: process.env['TRASTIENDA_SECRET'] || undefined,
    reloj: relojSistema,
    cabeceraIpCliente: CABECERA_IP_NODE,
    limitadorRitmo: (nombre) => {
      let l = limitadores.get(nombre);
      if (!l) {
        l = new LimitadorRitmoSqlite(ritmo, nombre, VENTANAS[nombre]);
        limitadores.set(nombre, l);
      }
      return l;
    },
  };
  return compuesto;
}
