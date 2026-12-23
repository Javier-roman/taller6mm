// Presupuesto de rendimiento (docs/03 §5.3): < 5 ms por evaluación de un build típico. Se mide la mediana de muchas
// pasadas con `performance.now()` (sin índices recién compilados: el catálogo se compila una vez por snapshot).
import { describe, expect, test } from 'vitest';
import { evaluate } from './evaluate.ts';
import { makeBuild, makeSnapshot, type TNode, type TSpec } from './testkit.ts';

const N_PARTS = 400;
const spec: TSpec = {
  platform: 'plat',
  replicas: [{ slug: 'r1' }],
  parts: Array.from({ length: N_PARTS }, (_, i) => ({ slug: `p${i}`, name: `Pieza ${i}` })),
  interfaces: [
    { slug: 'pic', kind: 'raíl', src: { url: 'https://norma.example/x' } },
    { slug: 'rosca', kind: 'rosca', src: { url: 'https://norma.example/y' } },
  ],
  slots: [
    { owner: 'plat', key: 'rail.top', accepts: 'pic', url: 'https://f.example/s' },
    { owner: 'plat', key: 'muzzle', accepts: 'rosca', url: 'https://f.example/s' },
    ...Array.from({ length: 20 }, (_, i) => ({
      owner: `p${i}`,
      key: 'rail.top',
      accepts: 'pic',
      url: 'https://f.example/s',
    })),
  ],
  mounts: Array.from({ length: N_PARTS }, (_, i) => ({
    part: `p${i}`,
    cls: i % 7 === 0 ? 'muzzle' : 'rail',
    requires: i % 7 === 0 ? 'rosca' : 'pic',
    footprint: 2,
    url: 'https://f.example/m',
  })),
  adapters: Array.from({ length: 40 }, (_, i) => ({
    part: `p${i}`,
    from: i % 2 ? 'pic' : 'rosca',
    to: i % 2 ? 'rosca' : 'pic',
    url: 'https://f.example/a',
  })),
  overrides: Array.from({ length: 60 }, (_, i) => ({
    part: `p${i + 100}`,
    target: 'replica' as const,
    slug: 'r1',
    verdict: 'incompatible' as const,
    reason: 'Dice la ficha.',
    url: 'https://f.example/o',
  })),
};
// Build típico: unas 12 piezas, dos niveles.
const nodes: TNode[] = [
  { n: 1, slot: 'muzzle', part: 'p7' },
  ...Array.from({ length: 6 }, (_, i): TNode => ({ n: 2 + i, slot: 'rail.top', part: `p${1 + i}`, idx: i * 3 })),
  { n: 8, parent: 2, slot: 'rail.top', part: 'p9' },
  { n: 9, parent: 2, slot: 'rail.top', part: 'p10', idx: 5 },
  { n: 10, slot: 'rail.top', part: 'p120', idx: 30 },
  { n: 11, slot: 'rail.top', part: 'p3', idx: 40 },
  { n: 12, parent: 1, slot: 'muzzle', part: 'p14' },
];

describe('rendimiento', () => {
  test('la mediana de evaluar un build típico es < 5 ms', () => {
    const snap = makeSnapshot(spec);
    const build = makeBuild(nodes, { platform: 'plat', replica: 'r1' });
    evaluate(snap, build); // calienta y compila los índices del catálogo
    const times: number[] = [];
    for (let i = 0; i < 300; i++) {
      const t0 = performance.now();
      evaluate(snap, build);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const median = times[times.length >> 1] as number;
    expect(median).toBeLessThan(5);
  });

  test('compilar un catálogo grande por primera vez también cabe en un presupuesto razonable (< 100 ms)', () => {
    const build = makeBuild(nodes, { platform: 'plat', replica: 'r1' });
    // Cada catálogo nuevo se compila desde cero. Vale el mejor intento: la carga de la máquina solo puede sumar tiempo.
    const tiempos = Array.from({ length: 5 }, () => {
      const snap = makeSnapshot(spec);
      const t0 = performance.now();
      evaluate(snap, build);
      return performance.now() - t0;
    });
    expect(Math.min(...tiempos)).toBeLessThan(100);
  });
});
