import { describe, expect, test } from 'vitest';
import { claveDeCliente, LimiteDeRitmo } from './ritmo';

describe('LimiteDeRitmo', () => {
  test('permite hasta el límite y luego bloquea con Retry-After', () => {
    const l = new LimiteDeRitmo({ limite: 3, duracionMs: 10_000 });
    expect([1, 2, 3].map(() => l.comprobar('a', 0).permitido)).toEqual([true, true, true]);
    const v = l.comprobar('a', 4000);
    expect(v).toMatchObject({ permitido: false, restantes: 0, reintentarEn: 6 });
  });

  test('cada clave cuenta aparte y la ventana se reinicia', () => {
    const l = new LimiteDeRitmo({ limite: 1, duracionMs: 1000 });
    expect(l.comprobar('a', 0).permitido).toBe(true);
    expect(l.comprobar('b', 0).permitido).toBe(true);
    expect(l.comprobar('a', 10).permitido).toBe(false);
    expect(l.comprobar('a', 1000).permitido).toBe(true);
  });

  test('la memoria está acotada', () => {
    const l = new LimiteDeRitmo({ limite: 1, duracionMs: 1000 }, 10);
    for (let i = 0; i < 100; i++) l.comprobar(`k${i}`, 0);
    // No revienta y sigue contando.
    expect(l.comprobar('nueva', 0).permitido).toBe(true);
  });
});

describe('claveDeCliente', () => {
  test('hashea la IP y no la conserva', async () => {
    const r = new Request('https://x.test', { headers: { 'cf-connecting-ip': '203.0.113.7' } });
    const k = await claveDeCliente(r);
    expect(k).toMatch(/^[0-9a-f]{16}$/);
    expect(k).not.toContain('203');
    expect(await claveDeCliente(new Request('https://x.test'))).toBe('anon');
  });
});
