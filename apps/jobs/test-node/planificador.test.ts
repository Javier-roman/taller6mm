import { relojManual } from '@taller6mm/platform';
import { describe, expect, test } from 'vitest';
import { crearPlanificador, type Programacion } from '../src/nucleo/planificador.ts';
import { baseDePrueba, esperarHasta, registroMudo } from './ayudas.ts';

const MIN = 60_000;
const inicio = Date.UTC(2026, 2, 1, 10, 0, 0);

async function montar(programaciones: Programacion[]) {
  const db = await baseDePrueba();
  const reloj = relojManual(inicio);
  const registro = registroMudo();
  const plan = crearPlanificador({ db, reloj, registro, programaciones });
  const fila = (t: string) =>
    db.prepare('SELECT * FROM cron_ejecuciones WHERE trabajo = ?').bind(t).first<Record<string, unknown>>();
  return { db, reloj, registro, plan, fila };
}

describe('planificador de cron', () => {
  test('la primera vez solo toma el punto de partida; después ejecuta en cada hueco y lo registra', async () => {
    const huecos: number[] = [];
    const { reloj, plan, fila } = await montar([
      { nombre: 'a', cron: '*/15 * * * *', ejecutar: async (e) => void huecos.push(e.horaProgramada) },
    ]);
    await plan.tick();
    expect(huecos).toEqual([]);
    expect((await fila('a'))?.['estado']).toBe('pendiente');
    reloj.avanzar(14 * MIN);
    await plan.tick();
    expect(huecos).toEqual([]);
    reloj.avanzar(2 * MIN); // 10:16
    await plan.tick();
    expect(huecos).toEqual([Date.UTC(2026, 2, 1, 10, 15)]);
    const f = await fila('a');
    expect(f?.['estado']).toBe('ok');
    expect(f?.['ejecuciones']).toBe(1);
    expect(f?.['fin']).toBe(reloj.ahora());
    await plan.tick(); // mismo hueco: no se repite
    expect(huecos.length).toBe(1);
  });

  test('exclusión mutua: un trabajo lento no se solapa consigo mismo', async () => {
    let activos = 0;
    let maximo = 0;
    let lanzadas = 0;
    let liberar: () => void = () => {};
    const { reloj, plan, registro } = await montar([
      {
        nombre: 'lento',
        cron: '* * * * *',
        ejecutar: async () => {
          lanzadas++;
          activos++;
          maximo = Math.max(maximo, activos);
          await new Promise<void>((r) => (liberar = r));
          activos--;
        },
      },
    ]);
    await plan.tick(); // punto de partida
    reloj.avanzar(MIN);
    const primera = plan.tick(); // lanza y queda esperando
    await esperarHasta(() => plan.enCurso().length === 1);
    expect(plan.enCurso()).toEqual(['lento']);
    reloj.avanzar(MIN);
    await plan.tick(); // toca otra vez, pero sigue en curso
    expect(lanzadas).toBe(1);
    expect(registro.eventos.some((e) => e.msg === 'cron_solapado')).toBe(true);
    liberar();
    await primera;
    expect(maximo).toBe(1);
    expect(plan.enCurso()).toEqual([]);
  });

  test('un trabajo que falla se registra, no tumba al planificador y no impide a los demás', async () => {
    let buenas = 0;
    const { reloj, plan, fila } = await montar([
      { nombre: 'malo', cron: '* * * * *', ejecutar: async () => Promise.reject(new Error('boom')) },
      { nombre: 'bueno', cron: '* * * * *', ejecutar: async () => void buenas++ },
      {
        nombre: 'sincrono',
        cron: '* * * * *',
        ejecutar: () => {
          throw new TypeError('sync');
        },
      },
    ]);
    await plan.tick();
    reloj.avanzar(MIN);
    await expect(plan.tick()).resolves.toBeUndefined();
    expect(buenas).toBe(1);
    expect((await fila('malo'))?.['estado']).toBe('error');
    expect(String((await fila('malo'))?.['error'])).toContain('boom');
    expect((await fila('sincrono'))?.['error']).toContain('TypeError');
    reloj.avanzar(MIN);
    await plan.tick(); // sigue vivo y vuelve a intentarlo
    expect(buenas).toBe(2);
  });

  test('tras una parada larga ejecuta UNA vez, con el último hueco perdido', async () => {
    const huecos: number[] = [];
    const { reloj, plan } = await montar([
      { nombre: 'a', cron: '*/15 * * * *', ejecutar: async (e) => void huecos.push(e.horaProgramada) },
    ]);
    await plan.tick();
    reloj.avanzar(5 * 60 * MIN + 2 * MIN); // 5 h y 2 min sin proceso
    await plan.tick();
    expect(huecos).toEqual([Date.UTC(2026, 2, 1, 15, 0)]);
  });

  test('un proceso que murió a mitad deja el trabajo como interrumpido al arrancar el siguiente', async () => {
    const { db } = await montar([]);
    await db
      .prepare(
        `INSERT INTO cron_ejecuciones (trabajo, expresion, programada, estado) VALUES ('x', '* * * * *', 0, 'en_curso')`,
      )
      .run();
    const plan = crearPlanificador({ db, reloj: relojManual(inicio), registro: registroMudo(), programaciones: [] });
    await plan.tick();
    const f = await db.prepare(`SELECT estado FROM cron_ejecuciones WHERE trabajo = 'x'`).first<{ estado: string }>();
    expect(f?.estado).toBe('interrumpido');
  });

  test('detener espera a lo que está en curso y después no lanza nada más', async () => {
    let terminado = false;
    const { reloj, plan } = await montar([
      {
        nombre: 'a',
        cron: '* * * * *',
        ejecutar: async () => {
          await new Promise((r) => setTimeout(r, 30));
          terminado = true;
        },
      },
    ]);
    await plan.tick();
    reloj.avanzar(MIN);
    void plan.tick();
    await new Promise((r) => setTimeout(r, 10));
    await plan.detener();
    expect(terminado).toBe(true);
    reloj.avanzar(MIN);
    await plan.tick();
    expect(plan.enCurso()).toEqual([]);
  });

  test('rechaza expresiones y nombres duplicados al crearlo', async () => {
    const db = await baseDePrueba();
    const base = { db, reloj: relojManual(), registro: registroMudo() };
    expect(() =>
      crearPlanificador({ ...base, programaciones: [{ nombre: 'a', cron: 'mal', ejecutar: async () => {} }] }),
    ).toThrow();
    const p = { nombre: 'a', cron: '* * * * *', ejecutar: async () => {} };
    expect(() => crearPlanificador({ ...base, programaciones: [p, p] })).toThrow(/duplicada/);
  });
});
