import { relojManual } from '@taller6mm/platform';
import { describe, expect, test } from 'vitest';
import { crearPlanificador } from '../src/nucleo/planificador.ts';
import { CRON_UNICO, despachar, programacionUnica, type TrabajoProgramado, toca } from '../src/nucleo/programado.ts';
import { baseDePrueba, registroMudo } from './ayudas.ts';

const h = (s: string) => new Date(`${s}Z`);

describe('despacho del cron único', () => {
  test('qué toca en cada hueco de 15 min', () => {
    expect(toca('15min', h('2026-03-02T10:15:00'))).toBe(true);
    expect(toca('hora', h('2026-03-02T10:00:00'))).toBe(true);
    expect(toca('hora', h('2026-03-02T10:15:00'))).toBe(false);
    expect(toca('dia', h('2026-03-02T03:00:00'))).toBe(true);
    expect(toca('dia', h('2026-03-02T04:00:00'))).toBe(false);
    expect(toca('semana', h('2026-03-02T03:00:00'))).toBe(true); // lunes
    expect(toca('semana', h('2026-03-03T03:00:00'))).toBe(false);
    expect(toca('mes', h('2026-04-01T03:00:00'))).toBe(true);
    expect(toca('mes', h('2026-04-02T03:00:00'))).toBe(false);
  });

  test('un trabajo que falla no impide a los demás y el error se propaga al final', async () => {
    const hechos: string[] = [];
    const trabajos: TrabajoProgramado[] = [
      { nombre: 'a', frecuencia: '15min', ejecutar: async () => Promise.reject(new Error('x')) },
      { nombre: 'b', frecuencia: '15min', ejecutar: async () => void hechos.push('b') },
      { nombre: 'c', frecuencia: 'mes', ejecutar: async () => void hechos.push('c') },
    ];
    await expect(
      despachar(trabajos, { horaProgramada: Date.UTC(2026, 2, 2, 10, 15), cron: CRON_UNICO }, registroMudo()),
    ).rejects.toThrow(/a/);
    expect(hechos).toEqual(['b']);
  });

  test('con el planificador y el reloj avanzando 1 día: cada trabajo corre con su frecuencia', async () => {
    const cuenta = { cuarto: 0, hora: 0, dia: 0 };
    const trabajos: TrabajoProgramado[] = [
      { nombre: 'cuarto', frecuencia: '15min', ejecutar: async () => void cuenta.cuarto++ },
      { nombre: 'hora', frecuencia: 'hora', ejecutar: async () => void cuenta.hora++ },
      { nombre: 'dia', frecuencia: 'dia', ejecutar: async () => void cuenta.dia++ },
    ];
    const reloj = relojManual(Date.UTC(2026, 2, 1, 0, 0, 0));
    const registro = registroMudo();
    const plan = crearPlanificador({
      db: await baseDePrueba(),
      reloj,
      registro,
      programaciones: [programacionUnica(trabajos, registro)],
    });
    await plan.tick();
    for (let i = 0; i < 96; i++) {
      reloj.avanzar(15 * 60_000); // reloj acelerado: un día en 96 pasos
      await plan.tick();
    }
    expect(cuenta).toEqual({ cuarto: 96, hora: 24, dia: 1 });
  });
});
