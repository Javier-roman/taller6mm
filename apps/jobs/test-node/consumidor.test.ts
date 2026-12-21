import { describe, expect, test } from 'vitest';
import { crearConsumidor } from '../src/nucleo/consumidor.ts';
import { colaDePrueba, dormirFalso, esperarHasta, registroMudo } from './ayudas.ts';

const opciones = async (maxIntentos = 3) => {
  const t = await colaDePrueba(maxIntentos);
  return { ...t, registro: registroMudo(), maxIntentos, plazoManejadorMs: 20_000, dormir: dormirFalso(t.reloj) };
};

describe('consumidor de la cola', () => {
  test('procesa y confirma; el orden de llegada se respeta con concurrencia 1', async () => {
    const o = await opciones();
    const vistos: number[] = [];
    const c = crearConsumidor({ ...o, concurrencia: 1, manejar: async (m) => void vistos.push(m.n) });
    await o.cola.enviarLote([{ n: 1 }, { n: 2 }, { n: 3 }]);
    expect(await c.procesarLote()).toBe(3);
    expect(vistos).toEqual([1, 2, 3]);
    expect(await c.procesarLote()).toBe(0);
  });

  test('reintenta con retroceso exponencial y acaba confirmando', async () => {
    const o = await opciones(5);
    const intentos: number[] = [];
    const c = crearConsumidor({
      ...o,
      retrocesoBaseSeg: 10,
      manejar: async (_m, ctx) => {
        intentos.push(ctx.intentos);
        if (ctx.intentos < 3) throw new Error('falla');
      },
    });
    await o.cola.enviar({ n: 1 });
    await c.procesarLote(); // intento 1 falla: reintento en 10 s
    expect(await c.procesarLote()).toBe(0);
    o.reloj.avanzar(9_000);
    expect(await c.procesarLote()).toBe(0);
    o.reloj.avanzar(1_000);
    await c.procesarLote(); // intento 2 falla: reintento en 20 s
    o.reloj.avanzar(19_000);
    expect(await c.procesarLote()).toBe(0);
    o.reloj.avanzar(1_000);
    await c.procesarLote(); // intento 3 acierta
    expect(intentos).toEqual([1, 2, 3]);
    expect(await o.cola.muertos()).toBe(0);
    o.reloj.avanzar(3_600_000);
    expect(await c.procesarLote()).toBe(0); // confirmado: no vuelve
  });

  test('tras N fallos el mensaje pasa a muerto y no se vuelve a entregar', async () => {
    const o = await opciones(3);
    let llamadas = 0;
    const c = crearConsumidor({
      ...o,
      retrocesoBaseSeg: 1,
      manejar: async () => {
        llamadas++;
        throw new Error('siempre');
      },
    });
    await o.cola.enviar({ n: 1 });
    for (let i = 0; i < 10; i++) {
      await c.procesarLote();
      o.reloj.avanzar(10_000);
    }
    expect(llamadas).toBe(3);
    expect(await o.cola.muertos()).toBe(1);
    expect(o.registro.eventos.filter((e) => e.msg === 'mensaje_muerto')).toHaveLength(1);
  });

  test('un manejador que lanza de forma síncrona o devuelve un rechazo no tumba al consumidor', async () => {
    const o = await opciones();
    const c = crearConsumidor({
      ...o,
      manejar: (m) => {
        if (m.n === 1) throw new Error('sync');
        return Promise.resolve();
      },
    });
    await o.cola.enviarLote([{ n: 1 }, { n: 2 }]);
    await expect(c.procesarLote()).resolves.toBe(2);
    expect(o.registro.eventos.filter((e) => e.msg === 'mensaje_fallido')).toHaveLength(1);
  });

  test('la concurrencia nunca supera el límite', async () => {
    const o = await opciones();
    let activos = 0;
    let maximo = 0;
    const c = crearConsumidor({
      ...o,
      concurrencia: 3,
      lote: 10,
      manejar: async () => {
        activos++;
        maximo = Math.max(maximo, activos);
        await new Promise((r) => setTimeout(r, 5));
        activos--;
      },
    });
    await o.cola.enviarLote(Array.from({ length: 10 }, (_, n) => ({ n })));
    expect(await c.procesarLote()).toBe(10);
    expect(maximo).toBe(3);
  });

  test('un manejador colgado se corta por plazo y el mensaje se reintenta', async () => {
    const o = await opciones();
    let abortado = false;
    const c = crearConsumidor({
      ...o,
      retrocesoBaseSeg: 1,
      dormirPlazo: async () => {},
      manejar: async (_m, ctx) => {
        await new Promise((r) => setTimeout(r, 5));
        abortado = ctx.signal.aborted;
        await new Promise(() => {}); // nunca termina
      },
    });
    await o.cola.enviar({ n: 1 });
    await c.procesarLote();
    await esperarHasta(() => abortado && o.registro.eventos.some((e) => e.msg === 'mensaje_fallido'));
    expect(abortado).toBe(true);
    expect(
      o.registro.eventos.some((e) => e.msg === 'mensaje_fallido' && String(e.extra?.['error']).includes('plazo')),
    ).toBe(true);
  });

  test('si la base falla al pedir mensajes, la vuelta lo registra y no rechaza', async () => {
    const o = await opciones();
    const c = crearConsumidor({
      ...o,
      cola: { ...o.cola, recibir: async () => Promise.reject(new Error('base ocupada')) },
      manejar: async () => {},
    });
    await expect(c.procesarLote()).resolves.toBe(-1);
    expect(o.registro.eventos[0]?.msg).toBe('consumidor_vuelta_fallida');
  });

  test('cierre ordenado: detener espera a que acabe el lote en curso y no pide más', async () => {
    const o = await opciones();
    const hechos: number[] = [];
    const noop = () => {};
    let soltar: () => void = noop;
    const c = crearConsumidor({
      ...o,
      concurrencia: 1,
      lote: 2,
      dormir: undefined as never, // el bucle real usa su propio temporizador; el plazo usa uno que no vence
      esperaVaciaMs: 5,
      manejar: async (m) => {
        if (m.n === 1) await new Promise<void>((r) => (soltar = r));
        hechos.push(m.n);
      },
    });
    await o.cola.enviarLote([{ n: 1 }, { n: 2 }, { n: 3 }]);
    c.iniciar();
    await esperarHasta(() => soltar !== noop); // el mensaje 1 está en curso
    const cierre = c.detener();
    await new Promise((r) => setTimeout(r, 20));
    expect(hechos).toEqual([]); // sigue esperando al lote
    soltar();
    await cierre;
    expect(hechos).toEqual([1, 2]); // terminó el lote en curso (1 y 2) y no tocó el 3
    const restantes = await o.cola.recibir(10);
    expect(restantes.map((m) => m.cuerpo.n)).toEqual([3]);
  });
});
