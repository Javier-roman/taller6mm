// El PROCESO real (`node src/servidor/node.ts`) con variables de entorno, como lo lanzaría el contenedor, y reloj acelerado
// (solo local). El fallo se provoca desde fuera, sin ganchos de prueba en el código: renombrando la tabla que usa el manejador.
import { type ChildProcess, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { BaseDeDatosNode } from '@taller6mm/platform/node';
import { afterEach, describe, expect, test } from 'vitest';
import { cabecerasFirmadas } from '../src/nucleo/firma.ts';
import { RUTA_INGESTA } from '../src/nucleo/ingesta.ts';

const secreto = randomBytes(32).toString('hex');
const entrada = path.resolve(import.meta.dirname, '../src/servidor/node.ts');
const hijos: ChildProcess[] = [];
const carpetas: string[] = [];
// Un hijo ya terminado NO vuelve a emitir 'exit'. Muerto por señal tiene `exitCode === null` y `signalCode` con valor:
// mirar solo `exitCode` dejaba al gancho esperando un evento que ya había pasado (y agotaba su plazo de 10 s).
const terminado = (h: ChildProcess) => h.exitCode !== null || h.signalCode !== null;
afterEach(async () => {
  const salidas = hijos.map((h) => new Promise<void>((r) => (terminado(h) ? r() : h.once('exit', () => r()))));
  for (const h of hijos.splice(0)) if (!terminado(h)) h.kill('SIGKILL'); // limpieza: no hace falta cierre ordenado
  await Promise.all(salidas); // en Windows la carpeta no se borra mientras el proceso tenga abierta la base
  for (const c of carpetas.splice(0)) rmSync(c, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

async function lanzar(env: Record<string, string>) {
  const datos = mkdtempSync(path.join(tmpdir(), 'jobs-real-'));
  carpetas.push(datos);
  const hijo = spawn(process.execPath, [entrada], {
    env: {
      ...process.env,
      DATA_DIR: datos,
      PORT: '0',
      HOST: '127.0.0.1',
      ENVIRONMENT: 'local',
      INGEST_SECRET: secreto,
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  hijos.push(hijo);
  let salida = '';
  hijo.stdout.on('data', (d) => {
    salida += d;
  });
  hijo.stderr.on('data', (d) => {
    salida += d;
  });
  const espera = async (cond: () => boolean | Promise<boolean>, ms = 15_000) => {
    const limite = Date.now() + ms;
    while (Date.now() < limite) {
      if (await cond()) return true;
      await new Promise((r) => setTimeout(r, 25));
    }
    return false;
  };
  expect(await espera(() => salida.includes('jobs_arrancado'))).toBe(true);
  const puerto = Number(/"puerto":(\d+)/.exec(salida)?.[1]);
  const abrir = () => new BaseDeDatosNode(path.join(datos, 'jobs.sqlite'));
  const enviar = async (cuerpo: object, clave: string) => {
    const bytes = new Uint8Array(new TextEncoder().encode(JSON.stringify(cuerpo)));
    const h = await cabecerasFirmadas(secreto, {
      metodo: 'POST',
      ruta: RUTA_INGESTA,
      cuerpo: bytes,
      nonce: randomBytes(12).toString('hex'),
      clave,
    });
    return fetch(`http://127.0.0.1:${puerto}${RUTA_INGESTA}`, { method: 'POST', headers: h, body: bytes });
  };
  return { hijo, puerto, abrir, enviar, espera, salida: () => salida };
}
const lote = { fuente: 'tienda-demo', elementos: [{ sku: 'a' }] };

describe('proceso jobs real', () => {
  test('lote firmado procesado; tabla rota → reintentos y mensaje muerto; el proceso sigue vivo', async () => {
    const p = await lanzar({ JOBS_RELOJ_FACTOR: '60', JOBS_RETROCESO_BASE_SEG: '1' });
    expect((await p.enviar(lote, 'lote-real-0001')).status).toBe(202);
    const db = p.abrir();
    const recibido = () =>
      db.consultar<{ n: number }>(`SELECT count(*) AS n FROM ingesta_recibida WHERE clave = 'lote-real-0001'`)[0]?.n ===
      1;
    expect(await p.espera(recibido)).toBe(true);

    db.exec('ALTER TABLE ingesta_recibida RENAME TO ingesta_recibida_x'); // fallo externo
    expect((await p.enviar(lote, 'lote-real-0002')).status).toBe(202);
    const muertos = () =>
      db.consultar<{ n: number }>(`SELECT count(*) AS n FROM cola_mensajes WHERE estado = 'muerto'`)[0]?.n === 1;
    expect(await p.espera(muertos)).toBe(true);
    // El proceso marca «muerto» en la base ANTES de escribir su línea de registro: se espera a la línea, no se lee de golpe
    // (en un runner lento la lectura inmediata llegaba antes que el stdout del hijo).
    expect(await p.espera(() => p.salida().includes('"msg":"mensaje_muerto"'))).toBe(true);
    expect(p.salida().match(/"msg":"mensaje_fallido"/g)?.length).toBe(4); // intentos 1-4 reintentan; el 5.º es «muerto»
    expect((await fetch(`http://127.0.0.1:${p.puerto}/health`)).status).toBe(200);

    db.exec('ALTER TABLE ingesta_recibida_x RENAME TO ingesta_recibida'); // se repara y sigue funcionando
    expect((await p.enviar(lote, 'lote-real-0003')).status).toBe(202);
    expect(
      await p.espera(() => db.consultar<{ n: number }>(`SELECT count(*) AS n FROM ingesta_recibida`)[0]?.n === 2),
    ).toBe(true);
    db.close();
  });

  test('cron con reloj acelerado: un hueco de 15 min cada fracción de segundo', async () => {
    const p = await lanzar({ JOBS_RELOJ_FACTOR: '3600', JOBS_INTERVALO_CRON_MS: '50' });
    const db = p.abrir();
    const ejecuciones = () =>
      db.consultar<{ ejecuciones: number; estado: string }>(
        `SELECT ejecuciones, estado FROM cron_ejecuciones WHERE trabajo = 'jobs'`,
      )[0];
    expect(await p.espera(() => (ejecuciones()?.ejecuciones ?? 0) >= 3)).toBe(true);
    expect(ejecuciones()?.estado).toBe('ok');
    db.close();
  });

  test.skipIf(process.platform === 'win32')('SIGTERM: cierre ordenado con código 0', async () => {
    const p = await lanzar({});
    const fin = new Promise<{ codigo: number | null; senal: NodeJS.Signals | null }>((r) =>
      p.hijo.once('exit', (codigo, senal) => r({ codigo, senal })),
    );
    // Justo al ver `jobs_arrancado`: es la ventana en la que el manejador de SIGTERM aún no existía (causa del flake).
    p.hijo.kill('SIGTERM');
    expect(await fin).toEqual({ codigo: 0, senal: null });
    expect(p.salida()).toContain('jobs_cerrado');
  });

  test('no arranca con un secreto corto ni con el reloj acelerado fuera de local', async () => {
    for (const env of [{ INGEST_SECRET: 'corto' }, { ENVIRONMENT: 'production', JOBS_RELOJ_FACTOR: '60' }]) {
      const hijo = spawn(process.execPath, [entrada], {
        env: { ...process.env, DATA_DIR: tmpdir(), PORT: '0', ...env },
        stdio: 'ignore',
      });
      hijos.push(hijo);
      expect(await new Promise((r) => hijo.once('exit', r))).toBe(1);
    }
  });
});
