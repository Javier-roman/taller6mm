// Composición del proceso `jobs` en Node (ADR-0013 M3c): une las interfaces de plataforma con SQLite, la cola en base de
// datos, el planificador de cron, el consumidor y la API interna. Sin lógica de negocio: eso vive en `../nucleo`.
/// <reference types="node" />
import path from 'node:path';
import { colaEnBaseDeDatos, type Reloj, relojSistema } from '@taller6mm/platform';
import { BaseDeDatosNode, LimitadorRitmoSqlite } from '@taller6mm/platform/node';
import { Hono } from 'hono';
import { type Consumidor, crearConsumidor } from '../nucleo/consumidor.ts';
import { manejarIngesta } from '../nucleo/consumo-ingesta.ts';
import { prepararBaseJobs } from '../nucleo/estado.ts';
import { crearApiIngesta, MAX_CUERPO_BYTES, type MensajeIngesta, MensajeIngestaSchema } from '../nucleo/ingesta.ts';
import { crearPlanificador, type Planificador, type Programacion, type Registro } from '../nucleo/planificador.ts';
import { programacionUnica, type TrabajoProgramado, trabajosPorDefecto } from '../nucleo/programado.ts';
import { crearServidorHttp, puertoDe } from './http.ts';

export const BASE_JOBS = 'jobs.sqlite';
export const COLA_INGESTA = 'ingesta';
export const MAX_INTENTOS = 5;
export const ARRENDAMIENTO_SEG = 60;

export interface ConfigJobs {
  datos: string;
  environment: string;
  host: string;
  puerto: number;
  /** Secretos HMAC válidos (actual y, en rotación, anterior). Nunca se registran. */
  secretos: readonly string[];
  /** Solo `local`: el reloj del planificador y de la cola corre `factor` veces más deprisa (pruebas de cron y reintentos). */
  relojFactor?: number;
  intervaloCronMs?: number;
  concurrencia?: number;
  /** Retroceso base de reintentos (s); por defecto 5. */
  retrocesoBaseSeg?: number;
  esperaVaciaMs?: number;
  /** Pruebas: manejador alternativo y trabajos extra. */
  manejador?: (m: MensajeIngesta) => Promise<void>;
  trabajos?: readonly TrabajoProgramado[];
  programaciones?: readonly Programacion[];
  registro?: Registro;
  reloj?: Reloj;
}

const MIN_SECRETO = 32;

function entero(valor: string, nombre: string, min: number, max: number): number {
  const n = Number(valor);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${nombre} debe ser un entero entre ${min} y ${max}`);
  return n;
}

/** Lee la configuración de las variables de entorno. Falla (lanza) con valores peligrosos; nunca imprime secretos. */
export function configDesdeEntorno(env: NodeJS.ProcessEnv): ConfigJobs {
  const environment = env['ENVIRONMENT'] || 'production';
  const secretos = [env['INGEST_SECRET'], env['INGEST_SECRET_PREVIOUS']].filter((s): s is string => Boolean(s));
  if (env['INGEST_SECRET_PREVIOUS'] && !env['INGEST_SECRET'])
    throw new Error('INGEST_SECRET_PREVIOUS exige INGEST_SECRET');
  for (const s of secretos) {
    if (s.length < MIN_SECRETO) throw new Error(`INGEST_SECRET debe tener al menos ${MIN_SECRETO} caracteres`);
  }
  const factor = Number(env['JOBS_RELOJ_FACTOR'] ?? '1');
  if (!Number.isFinite(factor) || factor < 1 || factor > 100_000) throw new Error('JOBS_RELOJ_FACTOR no es válido');
  // El reloj acelerado solo existe en local: en preview o producción alteraría plazos reales de la cola y del cron.
  if (factor !== 1 && environment !== 'local')
    throw new Error('JOBS_RELOJ_FACTOR solo se admite con ENVIRONMENT=local');
  const puerto = Number(env['PORT'] ?? '8081');
  if (!Number.isInteger(puerto) || puerto < 0 || puerto > 65535) throw new Error('PORT no es válido');
  return {
    datos: path.resolve(env['DATA_DIR'] || 'datos'),
    environment,
    host: env['HOST'] || '127.0.0.1',
    puerto,
    secretos,
    relojFactor: factor,
    ...(env['JOBS_INTERVALO_CRON_MS']
      ? { intervaloCronMs: entero(env['JOBS_INTERVALO_CRON_MS'], 'JOBS_INTERVALO_CRON_MS', 10, 3_600_000) }
      : {}),
    ...(env['JOBS_RETROCESO_BASE_SEG']
      ? { retrocesoBaseSeg: entero(env['JOBS_RETROCESO_BASE_SEG'], 'JOBS_RETROCESO_BASE_SEG', 1, 3600) }
      : {}),
  };
}

export const registroJson: Registro = {
  info: (msg, extra) => console.log(JSON.stringify({ level: 'info', msg, ...extra })),
  error: (msg, extra) => console.error(JSON.stringify({ level: 'error', msg, ...extra })),
};

function relojAcelerado(factor: number): Reloj {
  const t0 = Date.now();
  return { ahora: () => Math.floor(t0 + (Date.now() - t0) * factor) };
}

export interface JobsEnMarcha {
  readonly puerto: number;
  readonly db: BaseDeDatosNode;
  readonly cola: ReturnType<typeof colaEnBaseDeDatos<MensajeIngesta>>;
  readonly planificador: Planificador;
  readonly consumidor: Consumidor;
  /** Cierre ordenado: deja de aceptar peticiones, termina el lote y los trabajos en curso y cierra la base. */
  cerrar(): Promise<void>;
}

export async function arrancar(config: ConfigJobs): Promise<JobsEnMarcha> {
  const registro = config.registro ?? registroJson;
  const reloj =
    config.reloj ?? (config.relojFactor && config.relojFactor > 1 ? relojAcelerado(config.relojFactor) : relojSistema);
  if (reloj !== relojSistema && !config.reloj) registro.info('reloj_acelerado', { factor: config.relojFactor });

  const db = new BaseDeDatosNode(path.join(config.datos, BASE_JOBS));
  // WAL: la web y las copias leen mientras jobs escribe; `synchronous=NORMAL` basta (lo no confirmado se reintenta).
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL');
  await prepararBaseJobs(db);

  const cola = colaEnBaseDeDatos(
    db,
    MensajeIngestaSchema,
    { nombre: COLA_INGESTA, maxIntentos: MAX_INTENTOS, arrendamientoSeg: ARRENDAMIENTO_SEG },
    reloj,
  );
  const manejador = config.manejador ?? manejarIngesta(db, reloj);

  const consumidor = crearConsumidor({
    cola,
    manejar: (m) => manejador(m),
    reloj,
    registro,
    maxIntentos: MAX_INTENTOS,
    concurrencia: config.concurrencia ?? 4,
    plazoManejadorMs: (ARRENDAMIENTO_SEG - 10) * 1000,
    ...(config.retrocesoBaseSeg === undefined ? {} : { retrocesoBaseSeg: config.retrocesoBaseSeg }),
    ...(config.esperaVaciaMs === undefined ? {} : { esperaVaciaMs: config.esperaVaciaMs }),
  });

  const trabajos = config.trabajos ?? trabajosPorDefecto(db, () => relojSistema.ahora(), registro);
  const planificador = crearPlanificador({
    db,
    reloj,
    registro,
    programaciones: config.programaciones ?? [programacionUnica(trabajos, registro)],
  });

  // La API usa SIEMPRE el reloj del sistema (marca de tiempo, nonces): el reloj acelerado es solo para cola y cron.
  const api = new Hono();
  api.get('/health', (c) =>
    c.json({ status: 'ok', service: 'taller6mm-jobs', checkedAt: new Date().toISOString() }, 200, {
      'cache-control': 'no-store',
    }),
  );
  api.route(
    '/',
    crearApiIngesta({
      secretos: config.secretos,
      cola,
      db,
      reloj: relojSistema,
      // 120 lotes/min por IP: el crawler envía pocos lotes grandes; esto solo frena abusos y bucles.
      limitador: new LimitadorRitmoSqlite(db, 'ingesta', { limite: 120, duracionMs: 60_000 }),
    }),
  );
  api.notFound((c) => c.json({ error: 'not_found' }, 404));
  api.onError((error, c) => {
    registro.error('unhandled_error', { name: error.name, path: c.req.path });
    return c.json({ error: 'internal_error' }, 500);
  });

  if (config.secretos.length === 0) registro.error('ingest_deshabilitada', { motivo: 'falta INGEST_SECRET' });
  const servidor = crearServidorHttp(api, {
    maxCuerpo: MAX_CUERPO_BYTES + 1024,
    host: config.host,
    puerto: config.puerto,
  });
  await new Promise<void>((resolve, reject) => {
    servidor.once('listening', resolve);
    servidor.once('error', reject);
  });
  consumidor.iniciar();
  planificador.iniciar(config.intervaloCronMs ?? 15_000);
  registro.info('jobs_arrancado', { puerto: puertoDe(servidor), environment: config.environment });

  let cerrando: Promise<void> | undefined;
  return {
    puerto: puertoDe(servidor),
    db,
    cola,
    planificador,
    consumidor,
    cerrar: () =>
      (cerrando ??= (async () => {
        await new Promise<void>((resolve) => {
          servidor.close(() => resolve());
          servidor.closeIdleConnections();
        });
        await planificador.detener();
        await consumidor.detener();
        db.close();
        registro.info('jobs_cerrado');
      })()),
  };
}
