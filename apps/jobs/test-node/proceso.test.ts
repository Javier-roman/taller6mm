// Proceso completo en el mismo hilo (`arrancar`) con HTTP real, SQLite en una carpeta temporal y reloj falso para la cola.
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { relojManual } from '@taller6mm/platform';
import { afterEach, describe, expect, test } from 'vitest';
import { cabecerasFirmadas } from '../src/nucleo/firma.ts';
import { RUTA_INGESTA } from '../src/nucleo/ingesta.ts';
import { arrancar, configDesdeEntorno, type JobsEnMarcha } from '../src/servidor/arranque.ts';
import { registroMudo } from './ayudas.ts';

const secreto = randomBytes(32).toString('hex');
const abiertos: JobsEnMarcha[] = [];
const carpetas: string[] = [];
afterEach(async () => {
  for (const j of abiertos.splice(0)) await j.cerrar();
  for (const c of carpetas.splice(0)) rmSync(c, { recursive: true, force: true });
});

async function levantar(extra: Partial<Parameters<typeof arrancar>[0]> = {}) {
  const datos = mkdtempSync(path.join(tmpdir(), 'jobs-'));
  carpetas.push(datos);
  const registro = registroMudo();
  const reloj = relojManual(Date.now());
  const jobs = await arrancar({
    datos,
    environment: 'local',
    host: '127.0.0.1',
    puerto: 0,
    secretos: [secreto],
    reloj,
    registro,
    esperaVaciaMs: 10,
    intervaloCronMs: 3_600_000,
    retrocesoBaseSeg: 1,
    ...extra,
  });
  abiertos.push(jobs);
  const enviar = async (cuerpo: object, clave = `lote-${randomBytes(6).toString('hex')}`) => {
    const bytes = new Uint8Array(new TextEncoder().encode(JSON.stringify(cuerpo)));
    const h = await cabecerasFirmadas(secreto, {
      metodo: 'POST',
      ruta: RUTA_INGESTA,
      cuerpo: bytes,
      nonce: randomBytes(12).toString('hex'),
      clave,
    });
    return fetch(`http://127.0.0.1:${jobs.puerto}${RUTA_INGESTA}`, { method: 'POST', headers: h, body: bytes });
  };
  const hasta = async (cond: () => Promise<boolean>, ms = 3000) => {
    const limite = Date.now() + ms;
    while (Date.now() < limite) {
      if (await cond()) return true;
      await new Promise((r) => setTimeout(r, 15));
    }
    return false;
  };
  return { jobs, registro, reloj, enviar, hasta };
}
const lote = { fuente: 'tienda-demo', elementos: [{ sku: 'a' }, { sku: 'b' }] };

describe('proceso jobs (Node)', () => {
  test('/health responde y lo desconocido da 404 sin detalles', async () => {
    const { jobs } = await levantar();
    const r = await fetch(`http://127.0.0.1:${jobs.puerto}/health`);
    expect(r.status).toBe(200);
    expect((await r.json()) as { service: string }).toMatchObject({ service: 'taller6mm-jobs' });
    const n = await fetch(`http://127.0.0.1:${jobs.puerto}/internal/no-existe`);
    expect(n.status).toBe(404);
  });

  test('un cuerpo en otra ruta o método se rechaza antes de leerlo', async () => {
    const { jobs } = await levantar();
    const r = await fetch(`http://127.0.0.1:${jobs.puerto}/otra`, { method: 'POST', body: 'x' });
    expect(r.status).toBe(404);
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
  });

  test('un cuerpo enorme se corta con 413 sin pasar por la aplicación', async () => {
    const { jobs } = await levantar();
    // Cortar la subida a medias puede dejar al cliente sin leer el 413 (conexión reseteada): ambas cosas son un rechazo.
    const r = await fetch(`http://127.0.0.1:${jobs.puerto}${RUTA_INGESTA}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: new Uint8Array(2 * 1024 * 1024),
    }).catch(() => undefined);
    if (r) expect(r.status).toBe(413);
    expect(await jobs.cola.recibir(5)).toHaveLength(0);
  });

  test('extremo a extremo: lote firmado → cola → consumidor → recibo', async () => {
    const { jobs, enviar, hasta } = await levantar();
    const r = await enviar(lote, 'lote-e2e-0001');
    expect(r.status).toBe(202);
    const ok = await hasta(async () => {
      const f = await jobs.db
        .prepare('SELECT elementos, fuente FROM ingesta_recibida WHERE clave = ?')
        .bind('lote-e2e-0001')
        .first<{ elementos: number }>();
      return f?.elementos === 2;
    });
    expect(ok).toBe(true);
    expect(await jobs.cola.recibir(5)).toHaveLength(0); // confirmado
  });

  test('un fallo del manejador se reintenta con retroceso, acaba muerto tras N intentos y el proceso sigue vivo', async () => {
    let llamadas = 0;
    const { jobs, enviar, hasta, reloj } = await levantar({
      manejador: async () => {
        llamadas++;
        throw new Error('fallo forzado');
      },
    });
    expect((await enviar(lote)).status).toBe(202);
    // El reloj de la cola es el falso: se avanza para saltarse los retrocesos (1, 2, 4, 8 s).
    const muerto = await hasta(async () => {
      reloj.avanzar(10_000);
      return (await jobs.cola.muertos()) === 1;
    });
    expect(muerto).toBe(true);
    expect(llamadas).toBe(5);
    const r = await fetch(`http://127.0.0.1:${jobs.puerto}/health`);
    expect(r.status).toBe(200);
  });

  test('un lote que falla no impide procesar el siguiente', async () => {
    let n = 0;
    const procesados: string[] = [];
    const { enviar, hasta, reloj } = await levantar({
      manejador: async (m) => {
        if (m.lote.fuente === 'rota') throw new Error('x');
        procesados.push(m.clave);
        n++;
      },
    });
    await enviar({ fuente: 'rota', elementos: [{}] });
    await enviar(lote, 'lote-bueno-001');
    expect(
      await hasta(async () => {
        reloj.avanzar(10_000);
        return n === 1;
      }),
    ).toBe(true);
    expect(procesados).toEqual(['lote-bueno-001']);
  });

  test('cierre ordenado: cerrar() espera al manejador en curso y no pierde el mensaje', async () => {
    let terminado = false;
    let entra: () => void = () => {};
    const dentro = new Promise<void>((r) => (entra = r));
    const { jobs, enviar } = await levantar({
      manejador: async () => {
        entra();
        await new Promise((r) => setTimeout(r, 150));
        terminado = true;
      },
    });
    await enviar(lote);
    await dentro;
    await jobs.cerrar();
    expect(terminado).toBe(true);
    abiertos.length = 0; // ya cerrado
  });
});

describe('configuración desde el entorno', () => {
  const base = { DATA_DIR: 'x' };
  test('por defecto: producción, solo 127.0.0.1 y sin secreto', () => {
    const c = configDesdeEntorno(base);
    expect(c).toMatchObject({ environment: 'production', host: '127.0.0.1', puerto: 8081, secretos: [] });
  });
  test('rechaza secretos cortos y el reloj acelerado fuera de local', () => {
    expect(() => configDesdeEntorno({ ...base, INGEST_SECRET: 'corto' })).toThrow(/32/);
    expect(() => configDesdeEntorno({ ...base, JOBS_RELOJ_FACTOR: '60' })).toThrow(/local/);
    expect(() => configDesdeEntorno({ ...base, ENVIRONMENT: 'local', JOBS_RELOJ_FACTOR: '60' })).not.toThrow();
    expect(() => configDesdeEntorno({ ...base, PORT: '99999' })).toThrow();
  });
  test('el error de un secreto corto no revela su valor', () => {
    const malo = 'secreto-corto-no-imprimir';
    try {
      configDesdeEntorno({ ...base, INGEST_SECRET: malo });
    } catch (e) {
      expect(String(e)).not.toContain(malo);
    }
  });
});
