import { describe, expect, test } from 'vitest';
import { parsearCron, proximaEjecucion } from '../src/nucleo/cron.ts';

const utc = (s: string) => Date.parse(`${s}Z`);
const sig = (expr: string, desde: string) => new Date(proximaEjecucion(parsearCron(expr), utc(desde))).toISOString();

describe('cron', () => {
  test('*/15 avanza al siguiente cuarto y es estrictamente posterior', () => {
    expect(sig('*/15 * * * *', '2026-03-01T10:07:30')).toBe('2026-03-01T10:15:00.000Z');
    expect(sig('*/15 * * * *', '2026-03-01T10:15:00')).toBe('2026-03-01T10:30:00.000Z');
    expect(sig('*/15 * * * *', '2026-03-01T23:50:00')).toBe('2026-03-02T00:00:00.000Z');
  });
  test('diario, semanal y mensual', () => {
    expect(sig('0 3 * * *', '2026-03-01T03:00:00')).toBe('2026-03-02T03:00:00.000Z');
    expect(sig('0 3 * * 1', '2026-03-01T00:00:00')).toBe('2026-03-02T03:00:00.000Z'); // 1-mar-2026 es domingo
    expect(sig('0 3 1 * *', '2026-03-05T00:00:00')).toBe('2026-04-01T03:00:00.000Z');
  });
  test('listas, rangos con paso y domingo como 0 o 7', () => {
    expect(sig('5,35 8-10/2 * * *', '2026-03-01T08:36:00')).toBe('2026-03-01T10:05:00.000Z');
    expect(sig('0 0 * * 7', '2026-03-02T00:00:00')).toBe('2026-03-08T00:00:00.000Z');
  });
  test('día del mes y de la semana restringidos a la vez: basta uno (cron clásico)', () => {
    expect(sig('0 0 13 * 5', '2026-03-01T00:00:00')).toBe('2026-03-06T00:00:00.000Z'); // primer viernes antes del 13
  });
  test('29 de febrero espera al próximo bisiesto', () => {
    expect(sig('0 0 29 2 *', '2026-03-01T00:00:00')).toBe('2028-02-29T00:00:00.000Z');
  });
  test.each([
    '',
    '* * * *',
    '60 * * * *',
    '* 24 * * *',
    '*/0 * * * *',
    'a * * * *',
    '5-1 * * * *',
    '1/2/3 * * * *',
    '* * 0 * *',
  ])('rechaza «%s»', (e) => {
    expect(() => parsearCron(e)).toThrow();
  });
  test('una expresión imposible no cuelga el proceso', () => {
    expect(() => proximaEjecucion(parsearCron('0 0 31 4 *'), utc('2026-01-01T00:00:00'))).toThrow(/nunca/);
  });
});
