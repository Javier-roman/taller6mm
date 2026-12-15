import { describe, expect, test } from 'vitest';
import type { Reloj } from '../../src/contratos.ts';

/** Contrato mínimo de un reloj de verdad: devuelve un entero de ms de la época y no retrocede entre dos lecturas. */
export function probarReloj(nombre: string, reloj: Reloj): void {
  describe(`Reloj · ${nombre}`, () => {
    test('devuelve milisegundos enteros de la época Unix, plausibles y sin retroceder', () => {
      const a = reloj.ahora();
      const b = reloj.ahora();
      expect(Number.isInteger(a)).toBe(true);
      expect(a).toBeGreaterThan(Date.UTC(2020, 0, 1));
      expect(b).toBeGreaterThanOrEqual(a);
      expect(new Date(a).toISOString()).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });
  });
}
