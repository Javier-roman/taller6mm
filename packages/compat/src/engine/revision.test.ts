// Segunda revisión del motor (docs/informes/revision-adr-0015-0016.md): entradas hostiles y huecos de la política de «no sé».
// Cada caso fallaba con el motor 1.0.0.
import { describe, expect, test } from 'vitest';
import { SlotKeySchema } from '../contract/common.ts';
import { evaluate } from './evaluate.ts';
import { makeBuild, makeSnapshot, type TSpec } from './testkit.ts';
import { slotLabel } from './text.ts';

const base = (over: TSpec = {}): TSpec => ({
  parts: [{ slug: 'pieza' }, { slug: 'otra' }],
  interfaces: [
    { slug: 'a', name: 'Norma A' },
    { slug: 'b', name: 'Norma B' },
  ],
  ...over,
});
const uno = (spec: TSpec, slot = 'muzzle') =>
  evaluate(makeSnapshot(spec), makeBuild([{ n: 1, slot, part: 'pieza' }])).nodes[0];

describe('claves con nombre de miembro de Object.prototype', () => {
  test.each(['constructor', 'valueof', 'tostring'])('la ranura «%s» de un enlace no se cuela en el motivo', (clave) => {
    expect(SlotKeySchema.safeParse(clave).success).toBe(true);
    expect(slotLabel(clave)).toBe('esa posición');
    expect(uno(base(), clave)?.reason).not.toMatch(/function|native code/);
  });

  test('una cota «fits.constructor» no tumba la evaluación', () => {
    const spec = base({ dimensions: [{ type: 'part', slug: 'pieza', key: 'fits.constructor', min: 1, max: 2 }] });
    expect(uno(spec)).toMatchObject({ verdict: 'desconocido' });
    const medida = uno({
      ...spec,
      slots: [{ owner: 'plataforma', key: 'muzzle', accepts: 'a' }],
      mounts: [{ part: 'pieza', cls: 'muzzle', requires: 'a' }],
    });
    expect(medida?.reason).toContain('una medida');
  });
});

describe('réplica o plataforma que el catálogo no conoce', () => {
  test('un build vacío no es «compatible»: no se ha comprobado nada', () => {
    const snap = makeSnapshot(base());
    expect(evaluate(snap, makeBuild([], { replica: 'inventada' })).verdict).toBe('desconocido');
    expect(evaluate(snap, makeBuild([], { platform: 'otra-plataforma' })).verdict).toBe('desconocido');
    // Con la réplica en el catálogo y sin piezas no hay veredicto: es un estado propio, no un acierto.
    expect(evaluate(snap, makeBuild([]))).toMatchObject({ verdict: 'sin_piezas', nodes: [] });
  });
});

describe('hechos que se contradicen', () => {
  const contradictorio = base({
    slots: [{ owner: 'plataforma', key: 'muzzle', accepts: 'a' }],
    mounts: [{ part: 'pieza', cls: 'muzzle', requires: 'b' }],
    equivalences: [{ slotInterface: 'a', partInterface: 'b', url: 'https://uno.example/x' }],
    exclusions: [{ slotInterface: 'a', partInterface: 'b', url: 'https://dos.example/x' }],
  });
  test('equivalencia y exclusión del mismo par → desconocido', () => {
    const r = uno(contradictorio);
    expect(r).toMatchObject({ verdict: 'desconocido', confidence: null, source: null });
    expect(r?.reason).toContain('contradicen');
  });

  test('exclusión y adaptador para el mismo par: el adaptador sigue siendo la salida', () => {
    const { equivalences: _e, ...resto } = contradictorio;
    expect(uno({ ...resto, adapters: [{ part: 'otra', from: 'a', to: 'b' }] })?.verdict).toBe(
      'compatible_con_adaptador',
    );
  });

  test('dos exclusiones del mismo par: el resultado no depende del orden y manda la de menor confianza', () => {
    const { equivalences: _e, ...resto } = contradictorio;
    const alta = { slotInterface: 'a', partInterface: 'b', conf: 'high' as const, url: 'https://uno.example/x' };
    const baja = { slotInterface: 'a', partInterface: 'b', conf: 'low' as const, url: 'https://dos.example/x' };
    const r1 = uno({ ...resto, exclusions: [alta, baja] });
    const r2 = uno({ ...resto, exclusions: [baja, alta] });
    expect(r1).toEqual(r2);
    expect(r1?.confidence).toBe('low');
  });
});

describe('dos piezas en una ranura de la que no se sabe cuántas admite', () => {
  const excepcion = (part: string) => ({
    part,
    target: 'platform' as const,
    slug: 'plataforma',
    slotKey: 'muzzle',
    verdict: 'compatible' as const,
    reason: 'Lo dice la ficha.',
  });
  const dos = makeBuild([
    { n: 1, slot: 'muzzle', part: 'pieza' },
    { n: 2, slot: 'muzzle', part: 'otra' },
  ]);

  test('ranura sin describir y dos excepciones positivas → desconocido en las dos', () => {
    const spec = base({ overrides: [excepcion('pieza'), excepcion('otra')] });
    expect(uno(spec)?.verdict).toBe('compatible');
    expect(evaluate(makeSnapshot(spec), dos).nodes.map((n) => n.verdict)).toEqual(['desconocido', 'desconocido']);
  });

  test('filas que discrepan en la cardinalidad → desconocido; todas «many» → compatible', () => {
    const con = (segunda: 'one' | 'many') =>
      base({
        slots: [
          { owner: 'plataforma', key: 'muzzle', accepts: 'a', card: 'many' },
          { owner: 'plataforma', key: 'muzzle', accepts: 'b', card: segunda },
        ],
        mounts: [
          { part: 'pieza', cls: 'muzzle', requires: 'a' },
          { part: 'otra', cls: 'muzzle', requires: 'a' },
        ],
      });
    expect(evaluate(makeSnapshot(con('one')), dos).verdict).toBe('desconocido');
    expect(evaluate(makeSnapshot(con('many')), dos).verdict).toBe('compatible');
  });
});

describe('adaptador descartado en esta réplica', () => {
  const spec = (over: TSpec = {}): TSpec =>
    base({
      parts: [{ slug: 'pieza' }, { slug: 'adaptador' }, { slug: 'bueno' }],
      slots: [{ owner: 'plataforma', key: 'muzzle', accepts: 'a' }],
      mounts: [{ part: 'pieza', cls: 'muzzle', requires: 'b' }],
      adapters: [{ part: 'adaptador', from: 'a', to: 'b' }],
      overrides: [
        {
          part: 'adaptador',
          target: 'replica',
          slug: 'replica',
          verdict: 'incompatible',
          reason: 'El fabricante lo descarta.',
        },
      ],
      ...over,
    });

  test('no se propone una pieza que el catálogo descarta aquí', () => {
    const r = uno(spec());
    expect(r?.verdict).toBe('desconocido');
    expect(r?.adapters).toEqual([]);
  });

  test('si hay otro adaptador sin descartar, se propone solo ese', () => {
    const r = uno(
      spec({
        adapters: [
          { part: 'adaptador', from: 'a', to: 'b' },
          { part: 'bueno', from: 'a', to: 'b', conf: 'low' },
        ],
      }),
    );
    expect(r?.verdict).toBe('compatible_con_adaptador');
    expect(r?.adapters.map((a) => a.parts.map((p) => p.partSlug))).toEqual([['bueno']]);
  });
});

describe('cotas y confianza', () => {
  test('una cota rota (mínimo mayor que su propio valor) no da «compatible»', () => {
    const spec = base({
      slots: [{ owner: 'plataforma', key: 'muzzle', accepts: 'a' }],
      mounts: [{ part: 'pieza', cls: 'muzzle', requires: 'a' }],
      dimensions: [
        { type: 'part', slug: 'pieza', key: 'fits.d', min: 1, max: 20 },
        { type: 'replica', slug: 'replica', key: 'd', value: 5, min: 25 },
      ],
    });
    // La cota de la réplica dice «vale 5» y «como mínimo 25»: no se puede usar.
    expect(uno(spec)?.verdict).toBe('desconocido');
  });

  test('dos hechos con la misma fuente y distinta confianza: cuenta el más débil', () => {
    // La pieza tiene dos montajes en la misma ficha: encaja por el de confianza alta, pero su tamaño en el raíl sale del otro.
    const spec = base({
      interfaces: [
        { slug: 'a', src: { url: 'https://norma.example/a' } },
        { slug: 'b', src: { url: 'https://norma.example/b' } },
      ],
      slots: [{ owner: 'plataforma', key: 'rail.top', accepts: 'b' }],
      mounts: [
        { part: 'pieza', cls: 'rail', requires: 'a', footprint: 1, conf: 'low' },
        { part: 'pieza', cls: 'rail', requires: 'b', footprint: 1, conf: 'high' },
        { part: 'otra', cls: 'rail', requires: 'b', footprint: 1, conf: 'high' },
      ],
    });
    const r = evaluate(
      makeSnapshot(spec),
      makeBuild([
        { n: 1, slot: 'rail.top', part: 'pieza', idx: 0 },
        { n: 2, slot: 'rail.top', part: 'otra', idx: 5 },
      ]),
    );
    expect(r.verdict).toBe('compatible');
    expect(r.nodes.map((n) => n.confidence)).toEqual(['low', 'low']);
  });
});
