// Batería de la cola: cola en base de datos (D1 y SQLite) y adaptador de Cloudflare Queues (con doble).
import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import type { Cola, MensajeCola } from '../../src/cola.ts';

export const MensajeTareaSchema = z.object({ tarea: z.string().min(1), n: z.number().int() });
export type MensajeTarea = z.infer<typeof MensajeTareaSchema>;

export interface BancoCola {
  cola: Cola<MensajeTarea>;
  /** Entrega hasta `max` mensajes visibles (lo que haría el consumidor). */
  entregar(max: number): Promise<MensajeCola<MensajeTarea>[]>;
  avanzar(segundos: number): void;
  muertos(): Promise<number>;
  /** Entregas máximas configuradas. */
  maxIntentos: number;
  /** Segundos de arrendamiento, si la implementación lo tiene (la cola en base de datos). */
  arrendamientoSeg?: number;
}

export function probarCola(nombre: string, fabrica: () => Promise<BancoCola>): void {
  describe(`Cola · ${nombre}`, () => {
    test('entrega en orden de llegada, con intentos = 1, y ack la retira para siempre', async () => {
      const b = await fabrica();
      await b.cola.enviar({ tarea: 'a', n: 1 });
      await b.cola.enviarLote([
        { tarea: 'b', n: 2 },
        { tarea: 'c', n: 3 },
      ]);
      const lote = await b.entregar(10);
      expect(lote.map((m) => m.cuerpo.tarea)).toEqual(['a', 'b', 'c']);
      expect(lote.every((m) => m.intentos === 1)).toBe(true);
      for (const m of lote) await m.ack();
      b.avanzar(3600);
      expect(await b.entregar(10)).toEqual([]);
    });

    test('respeta el máximo por entrega y no repite lo que está en proceso', async () => {
      const b = await fabrica();
      await b.cola.enviarLote([1, 2, 3].map((n) => ({ tarea: 't', n })));
      const primero = await b.entregar(2);
      expect(primero.map((m) => m.cuerpo.n)).toEqual([1, 2]);
      expect((await b.entregar(2)).map((m) => m.cuerpo.n)).toEqual([3]);
    });

    test('un mensaje con retraso no es visible hasta que pasa el plazo', async () => {
      const b = await fabrica();
      await b.cola.enviar({ tarea: 'tarde', n: 1 }, { retrasoSeg: 60 });
      expect(await b.entregar(5)).toEqual([]);
      b.avanzar(59);
      expect(await b.entregar(5)).toEqual([]);
      b.avanzar(1);
      expect((await b.entregar(5)).map((m) => m.cuerpo.tarea)).toEqual(['tarde']);
    });

    test('reintentar vuelve a entregar tras el retraso y cuenta el intento', async () => {
      const b = await fabrica();
      await b.cola.enviar({ tarea: 'r', n: 1 });
      const [m] = await b.entregar(1);
      await m?.reintentar({ retrasoSeg: 30 });
      expect(await b.entregar(1)).toEqual([]);
      b.avanzar(30);
      const [otra] = await b.entregar(1);
      expect(otra?.intentos).toBe(2);
      expect(otra?.cuerpo).toEqual({ tarea: 'r', n: 1 });
    });

    test('tras agotar los intentos el mensaje pasa a «muerto» y no se entrega más', async () => {
      const b = await fabrica();
      await b.cola.enviar({ tarea: 'veneno', n: 0 });
      for (let i = 1; i <= b.maxIntentos; i++) {
        const [m] = await b.entregar(1);
        expect(m?.intentos).toBe(i);
        await m?.reintentar();
      }
      expect(await b.entregar(1)).toEqual([]);
      expect(await b.muertos()).toBe(1);
    });

    test('valida el cuerpo con Zod al enviar: lo inválido no entra', async () => {
      const b = await fabrica();
      await expect(b.cola.enviar({ tarea: '', n: 1.5 })).rejects.toThrow();
      // @ts-expect-error cuerpo hostil a propósito
      await expect(b.cola.enviarLote([{ tarea: 'ok', n: 1 }, { tarea: 7 }])).rejects.toThrow();
      b.avanzar(1);
      expect(await b.entregar(10)).toEqual([]);
    });

    test('un cuerpo con texto hostil viaja intacto (sin interpretarse)', async () => {
      const b = await fabrica();
      const tarea = `'); DROP TABLE cola_mensajes; --`;
      await b.cola.enviar({ tarea, n: 1 });
      expect((await b.entregar(1))[0]?.cuerpo.tarea).toBe(tarea);
    });

    test('arrendamiento: un mensaje sin ack vuelve a entregarse al caducar', async () => {
      const b = await fabrica();
      if (b.arrendamientoSeg === undefined) return; // Cloudflare lo gestiona el servicio, no nuestro código
      await b.cola.enviar({ tarea: 'lento', n: 1 });
      expect(await b.entregar(1)).toHaveLength(1);
      b.avanzar(b.arrendamientoSeg - 1);
      expect(await b.entregar(1)).toEqual([]);
      b.avanzar(1);
      expect((await b.entregar(1))[0]?.intentos).toBe(2);
    });
  });
}
