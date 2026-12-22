import { describe, expect, test } from 'vitest';
import { evaluate } from './evaluate.ts';
import { makeBuild, makeSnapshot, type TSpec } from './testkit.ts';
import { clean, limit } from './text.ts';
import type { NodeReport } from './types.ts';

const SRC = { url: 'https://norma.example/x', conf: 'high' as const };
const base: TSpec = {
  platform: 'm4',
  replicas: [{ slug: 'r1', name: 'Réplica uno' }],
  parts: [
    { slug: 'optica', name: 'Óptica' },
    { slug: 'bocacha', name: 'Bocacha' },
    { slug: 'adaptador', name: 'Adaptador de rosca' },
    { slug: 'adaptador2', name: 'Segundo adaptador' },
  ],
  interfaces: [
    { slug: 'pic', name: 'Picatinny', kind: 'rail', src: SRC },
    { slug: 'weaver', name: 'Weaver', kind: 'rail', src: SRC },
    { slug: 'm14ccw', name: 'Rosca 14 mm CCW', kind: 'thread', src: SRC },
    { slug: 'm24cw', name: 'Rosca 24 mm CW', kind: 'thread', src: SRC },
    { slug: 'm16cw', name: 'Rosca 16 mm CW', kind: 'thread', src: SRC },
    { slug: 'nueva', name: 'Norma sin fuente' },
  ],
  slots: [
    { owner: 'm4', key: 'rail.top', accepts: 'pic' },
    { owner: 'm4', key: 'muzzle', accepts: 'm14ccw' },
  ],
  mounts: [{ part: 'optica', cls: 'rail', requires: 'pic' }],
};
const one = (spec: TSpec, slot: string, part: string) =>
  evaluate(makeSnapshot(spec), makeBuild([{ n: 1, slot, part }], { platform: 'm4', replica: 'r1' }))
    .nodes[0] as NodeReport;

describe('regla 1: interfaz', () => {
  test('misma interfaz con fuente en cada eslabón → compatible, con motivo y fuente', () => {
    const r = one(base, 'rail.top', 'optica');
    expect(r.verdict).toBe('compatible');
    expect(r.confidence).toBe('high');
    expect(r.source?.sources.length).toBeGreaterThan(0);
    expect(r.reason).toContain('Óptica');
    expect(r.reason).not.toMatch(/optica|rail\.top/);
  });

  test('sin montaje de la pieza → desconocido con motivo concreto', () => {
    const r = one({ ...base, mounts: [] }, 'rail.top', 'optica');
    expect(r.verdict).toBe('desconocido');
    expect(r.confidence).toBeNull();
    expect(r.reason).toMatch(/cómo se monta/);
  });

  test('sin ranura descrita → desconocido', () => {
    expect(one({ ...base, slots: [] }, 'rail.top', 'optica').verdict).toBe('desconocido');
  });

  test('pieza ausente del catálogo → desconocido', () => {
    expect(one(base, 'rail.top', 'no-existe').verdict).toBe('desconocido');
  });

  test('equivalencia declarada con fuente: Picatinny acepta Weaver, y no al revés', () => {
    const spec: TSpec = {
      ...base,
      mounts: [
        { part: 'optica', cls: 'rail', requires: 'weaver' },
        { part: 'bocacha', cls: 'rail', requires: 'pic' },
      ],
      equivalences: [{ slotInterface: 'pic', partInterface: 'weaver', ...SRC }],
    };
    expect(one(spec, 'rail.top', 'optica').verdict).toBe('compatible');
    const inverse: TSpec = { ...spec, slots: [{ owner: 'm4', key: 'rail.top', accepts: 'weaver' }] };
    // La dirección contraria no está declarada, y que sean normas distintas no prueba que no encajen.
    expect(one(inverse, 'rail.top', 'bocacha').verdict).toBe('desconocido');
    // Solo una exclusión declarada con fuente da incompatible.
    const excl: TSpec = { ...inverse, exclusions: [{ slotInterface: 'weaver', partInterface: 'pic', ...SRC }] };
    const r = one(excl, 'rail.top', 'bocacha');
    expect(r.verdict).toBe('incompatible');
    expect(r.evidence.some((e) => e.fact === 'exclusion')).toBe(true);
  });

  test('interfaces distintas sin fuente → desconocido, nunca incompatible', () => {
    const spec: TSpec = { ...base, mounts: [{ part: 'optica', cls: 'rail', requires: 'nueva' }] };
    const r = one(spec, 'rail.top', 'optica');
    expect(r.verdict).toBe('desconocido');
  });

  test('interfaces con fuente pero de distinto tipo → desconocido', () => {
    const spec: TSpec = { ...base, mounts: [{ part: 'optica', cls: 'rail', requires: 'm14ccw' }] };
    expect(one(spec, 'rail.top', 'optica').verdict).toBe('desconocido');
  });

  test('una norma sin verificar nunca da confianza alta', () => {
    const spec: TSpec = {
      ...base,
      interfaces: (base.interfaces ?? []).map((i) =>
        i.slug === 'pic' ? { slug: 'pic', name: 'Picatinny', kind: 'rail' } : i,
      ),
    };
    const r = one(spec, 'rail.top', 'optica');
    expect(r.verdict).toBe('compatible');
    expect(r.confidence).toBe('medium');
  });

  test('confianza = mínimo de los hechos usados; la fuente es la del más débil', () => {
    const spec: TSpec = {
      ...base,
      mounts: [{ part: 'optica', cls: 'rail', requires: 'pic', conf: 'medium', url: 'https://debil.example/f' }],
    };
    const r = one(spec, 'rail.top', 'optica');
    expect(r.confidence).toBe('medium');
    expect(r.source?.sources).toEqual(['https://debil.example/f']);
  });
});

describe('regla 7: adaptadores', () => {
  const spec: TSpec = {
    ...base,
    mounts: [
      { part: 'bocacha', cls: 'muzzle', requires: 'm24cw' },
      { part: 'adaptador', cls: 'muzzle', requires: 'm14ccw' },
    ],
    adapters: [{ part: 'adaptador', from: 'm14ccw', to: 'm24cw' }],
  };
  test('un salto: compatible_con_adaptador con la pieza propuesta y su fuente', () => {
    const r = one(spec, 'muzzle', 'bocacha');
    expect(r.verdict).toBe('compatible_con_adaptador');
    expect(r.adapters).toHaveLength(1);
    expect(r.adapters[0]?.parts[0]?.partSlug).toBe('adaptador');
    expect(r.adapters[0]?.source.sources.length).toBeGreaterThan(0);
    expect(r.reason).toContain('Adaptador de rosca');
  });

  test('dos saltos sí, tres no', () => {
    const two: TSpec = {
      ...spec,
      adapters: [
        { part: 'adaptador', from: 'm14ccw', to: 'm16cw' },
        { part: 'adaptador2', from: 'm16cw', to: 'm24cw' },
      ],
    };
    const r = one(two, 'muzzle', 'bocacha');
    expect(r.verdict).toBe('compatible_con_adaptador');
    expect(r.adapters[0]?.parts.map((p) => p.partSlug)).toEqual(['adaptador', 'adaptador2']);

    const three: TSpec = {
      ...two,
      interfaces: [...(base.interfaces ?? []), { slug: 'x', name: 'X', kind: 'thread', src: SRC }],
      adapters: [
        { part: 'adaptador', from: 'm14ccw', to: 'x' },
        { part: 'adaptador2', from: 'x', to: 'm16cw' },
        { part: 'optica', from: 'm16cw', to: 'm24cw' },
      ],
    };
    expect(one(three, 'muzzle', 'bocacha').verdict).toBe('desconocido');
  });

  test('orden de propuestas determinista: por confianza, saltos y slug (sin precio)', () => {
    const many: TSpec = {
      ...spec,
      adapters: [
        { part: 'adaptador2', from: 'm14ccw', to: 'm24cw' },
        { part: 'adaptador', from: 'm14ccw', to: 'm24cw' },
      ],
    };
    const slugs = one(many, 'muzzle', 'bocacha').adapters.map((a) => a.parts[0]?.partSlug);
    expect(slugs).toEqual(['adaptador', 'adaptador2']);
  });

  test('si el adaptador ya está en el build, la pieza cuelga de su ranura propia', () => {
    const withSlot: TSpec = {
      ...spec,
      slots: [...(spec.slots ?? []), { owner: 'adaptador', key: 'muzzle', accepts: 'm24cw' }],
    };
    const build = makeBuild(
      [
        { n: 1, slot: 'muzzle', part: 'adaptador' },
        { n: 2, parent: 1, slot: 'muzzle', part: 'bocacha' },
      ],
      { platform: 'm4', replica: 'r1' },
    );
    const rep = evaluate(makeSnapshot(withSlot), build);
    expect(rep.nodes.map((n) => n.verdict)).toEqual(['compatible', 'compatible']);
    expect(rep.nodes[0]?.newSlots[0]).toMatchObject({ slotKey: 'muzzle', accepts: 'Rosca 24 mm CW' });
  });
});

describe('regla 2: geometría', () => {
  const geo: TSpec = {
    ...base,
    dimensions: [{ type: 'part', slug: 'optica', key: 'fits.barrel_diameter', min: 13, max: 16.8 }],
  };
  test('falta la cota del anfitrión → desconocido con la cota concreta', () => {
    const r = one(geo, 'rail.top', 'optica');
    expect(r.verdict).toBe('desconocido');
    expect(r.reason).toContain('diámetro del cañón');
    expect(r.confidence).toBeNull();
  });
  test('cota pendiente → desconocido', () => {
    const spec: TSpec = {
      ...geo,
      dimensions: [...(geo.dimensions ?? []), { type: 'replica', slug: 'r1', key: 'barrel_diameter', pending: true }],
    };
    expect(one(spec, 'rail.top', 'optica').verdict).toBe('desconocido');
  });
  test('ambas citadas y dentro → compatible; fuera → incompatible; parcial → desconocido', () => {
    const mk = (v: number) =>
      one(
        {
          ...geo,
          dimensions: [...(geo.dimensions ?? []), { type: 'replica', slug: 'r1', key: 'barrel_diameter', value: v }],
        },
        'rail.top',
        'optica',
      );
    expect(mk(14).verdict).toBe('compatible');
    expect(mk(20).verdict).toBe('incompatible');
    const partial = one(
      {
        ...geo,
        dimensions: [
          ...(geo.dimensions ?? []),
          { type: 'replica', slug: 'r1', key: 'barrel_diameter', min: 15, max: 18 },
        ],
      },
      'rail.top',
      'optica',
    );
    expect(partial.verdict).toBe('desconocido');
  });
});

describe('regla 3: ocupación de raíl y cardinalidad', () => {
  const rail: TSpec = {
    ...base,
    parts: [...(base.parts ?? []), { slug: 'luz', name: 'Linterna' }],
    mounts: [
      { part: 'optica', cls: 'rail', requires: 'pic', footprint: 4 },
      { part: 'luz', cls: 'rail', requires: 'pic', footprint: 3 },
    ],
  };
  const two = (a: number | undefined, b: number | undefined) =>
    evaluate(
      makeSnapshot(rail),
      makeBuild(
        [
          { n: 1, slot: 'rail.top', part: 'optica', ...(a !== undefined ? { idx: a } : {}) },
          { n: 2, slot: 'rail.top', part: 'luz', ...(b !== undefined ? { idx: b } : {}) },
        ],
        { platform: 'm4', replica: 'r1' },
      ),
    ).nodes.map((n) => n.verdict);
  test('solape → incompatible en las dos piezas', () => {
    expect(two(0, 3)).toEqual(['incompatible', 'incompatible']);
  });
  test('sin solape → compatible', () => {
    expect(two(0, 4)).toEqual(['compatible', 'compatible']);
  });
  test('sin posición → desconocido', () => {
    expect(two(0, undefined)).toEqual(['desconocido', 'desconocido']);
  });
  test('huella desconocida → desconocido', () => {
    const spec = { ...rail, mounts: (rail.mounts ?? []).map((m) => ({ ...m, footprint: null })) };
    const rep = evaluate(
      makeSnapshot(spec),
      makeBuild(
        [
          { n: 1, slot: 'rail.top', part: 'optica', idx: 0 },
          { n: 2, slot: 'rail.top', part: 'luz', idx: 9 },
        ],
        { platform: 'm4', replica: 'r1' },
      ),
    );
    expect(rep.nodes.map((n) => n.verdict)).toEqual(['desconocido', 'desconocido']);
  });
  test('ranura de una sola pieza ocupada dos veces → incompatible', () => {
    const spec: TSpec = {
      ...base,
      parts: [...(base.parts ?? []), { slug: 'otra', name: 'Otra' }],
      slots: [{ owner: 'm4', key: 'rail.top', accepts: 'pic', card: 'one' }],
      mounts: [
        { part: 'optica', cls: 'rail', requires: 'pic' },
        { part: 'otra', cls: 'rail', requires: 'pic' },
      ],
    };
    const rep = evaluate(
      makeSnapshot(spec),
      makeBuild(
        [
          { n: 1, slot: 'rail.top', part: 'optica' },
          { n: 2, slot: 'rail.top', part: 'otra' },
        ],
        { platform: 'm4', replica: 'r1' },
      ),
    );
    expect(rep.nodes.map((n) => n.verdict)).toEqual(['incompatible', 'incompatible']);
  });
});

describe('regla 5: excepciones', () => {
  const ov = (
    verdict: 'compatible' | 'incompatible' | 'requiere_modificacion' | 'desconocido' | 'compatible_con_adaptador',
    extra = {},
  ) => ({
    part: 'optica',
    target: 'replica' as const,
    slug: 'r1',
    verdict,
    reason: 'La ficha lo dice.',
    // Una excepción positiva debe decir en qué ranura vale.
    slotKey: verdict === 'compatible' || verdict === 'requiere_modificacion' ? 'rail.top' : null,
    ...extra,
  });
  test('una excepción que aplica gana a la regla de interfaz, en los dos sentidos', () => {
    expect(one({ ...base, overrides: [ov('incompatible')] }, 'rail.top', 'optica').verdict).toBe('incompatible');
    const sinMontaje = { ...base, mounts: [], overrides: [ov('compatible')] };
    const r = one(sinMontaje, 'rail.top', 'optica');
    expect(r.verdict).toBe('compatible');
    expect(r.rules).toContain('excepcion');
  });
  test('requiere_modificacion con fuente', () => {
    const r = one({ ...base, overrides: [ov('requiere_modificacion')] }, 'rail.top', 'optica');
    expect(r.verdict).toBe('requiere_modificacion');
    expect(r.source?.sources.length).toBeGreaterThan(0);
  });
  test('la ranura concreta manda sobre la genérica; si se contradicen a igual prioridad → desconocido', () => {
    const spec: TSpec = {
      ...base,
      overrides: [ov('incompatible'), ov('compatible', { slotKey: 'rail.top' })],
    };
    expect(one(spec, 'rail.top', 'optica').verdict).toBe('compatible');
    const clash: TSpec = {
      ...base,
      overrides: [ov('incompatible'), ov('compatible', { target: 'platform', slug: 'm4' })],
    };
    // El destino manda sobre la ranura: una excepción de plataforma nunca pisa a una de réplica.
    expect(one(clash, 'rail.top', 'optica').verdict).toBe('incompatible');
    const same: TSpec = {
      ...base,
      overrides: [ov('incompatible', { slotKey: 'rail.top' }), ov('requiere_modificacion', { reason: 'Otra ficha.' })],
    };
    expect(one(same, 'rail.top', 'optica').verdict).toBe('desconocido');
  });
  test('no aplica a otra réplica ni a otra ranura', () => {
    expect(one({ ...base, overrides: [ov('incompatible', { slotKey: 'muzzle' })] }, 'rail.top', 'optica').verdict).toBe(
      'compatible',
    );
    expect(one({ ...base, overrides: [ov('incompatible', { slug: 'otra' })] }, 'rail.top', 'optica').verdict).toBe(
      'compatible',
    );
  });
  test('una excepción positiva sin ranura no dice dónde vale: desconocido', () => {
    expect(one({ ...base, overrides: [ov('compatible', { slotKey: null })] }, 'rail.top', 'optica').verdict).toBe(
      'desconocido',
    );
  });
  test('una excepción positiva no tapa un descarte declarado con fuente', () => {
    const spec: TSpec = {
      ...base,
      interfaces: [...(base.interfaces ?? [])],
      mounts: [{ part: 'optica', cls: 'rail', requires: 'weaver' }],
      exclusions: [{ slotInterface: 'pic', partInterface: 'weaver', ...SRC }],
      overrides: [ov('compatible')],
    };
    expect(one(spec, 'rail.top', 'optica').verdict).toBe('desconocido');
  });
  test('las exclusiones de la réplica también valen para piezas anidadas', () => {
    const spec: TSpec = {
      ...base,
      slots: [...(base.slots ?? []), { owner: 'bocacha', key: 'rail.top', accepts: 'pic' }],
      overrides: [ov('incompatible')],
    };
    const rep = evaluate(
      makeSnapshot(spec),
      makeBuild(
        [
          { n: 1, slot: 'muzzle', part: 'bocacha' },
          { n: 2, parent: 1, slot: 'rail.top', part: 'optica' },
        ],
        { platform: 'm4', replica: 'r1' },
      ),
    );
    expect(rep.nodes[1]?.verdict).toBe('incompatible');
  });
  test('una excepción «con adaptador sin pieza no da veredicto de adaptador', () => {
    expect(one({ ...base, overrides: [ov('compatible_con_adaptador')] }, 'rail.top', 'optica').verdict).toBe(
      'desconocido',
    );
  });
  test('la excepción de pieza anfitriona aplica a sus hijos', () => {
    const spec: TSpec = {
      ...base,
      slots: [...(base.slots ?? []), { owner: 'bocacha', key: 'rail.top', accepts: 'pic' }],
      overrides: [
        {
          part: 'optica',
          target: 'part',
          slug: 'bocacha',
          verdict: 'requiere_modificacion',
          reason: 'Hay que limar.',
          slotKey: 'rail.top',
        },
      ],
    };
    const rep = evaluate(
      makeSnapshot(spec),
      makeBuild(
        [
          { n: 1, slot: 'muzzle', part: 'bocacha' },
          { n: 2, parent: 1, slot: 'rail.top', part: 'optica' },
        ],
        { platform: 'm4', replica: 'r1' },
      ),
    );
    expect(rep.nodes[1]?.verdict).toBe('requiere_modificacion');
  });
});

describe('ranuras de réplica y estructura del informe', () => {
  test('una ranura con ámbito de réplica sustituye a la de plataforma de esa réplica', () => {
    const spec: TSpec = {
      ...base,
      replicas: [{ slug: 'r1' }, { slug: 'r2' }],
      mounts: [{ part: 'bocacha', cls: 'muzzle', requires: 'm24cw' }],
      slots: [
        { owner: 'm4', key: 'muzzle', accepts: 'm14ccw' },
        { owner: 'm4', key: 'muzzle', accepts: 'm24cw', replica: 'r2' },
      ],
      exclusions: [{ slotInterface: 'm14ccw', partInterface: 'm24cw', ...SRC }],
    };
    const snap = makeSnapshot(spec);
    const v = (replica: string) =>
      evaluate(snap, makeBuild([{ n: 1, slot: 'muzzle', part: 'bocacha' }], { platform: 'm4', replica })).nodes[0]
        ?.verdict;
    expect(v('r2')).toBe('compatible');
    expect(v('r1')).toBe('incompatible');
  });

  test('plataforma o réplica distintas → todo desconocido', () => {
    const snap = makeSnapshot(base);
    const a = evaluate(
      snap,
      makeBuild([{ n: 1, slot: 'rail.top', part: 'optica' }], { platform: 'otra', replica: 'r1' }),
    );
    expect(a.nodes[0]?.verdict).toBe('desconocido');
    const b = evaluate(
      snap,
      makeBuild([{ n: 1, slot: 'rail.top', part: 'optica' }], { platform: 'm4', replica: 'zz' }),
    );
    expect(b.nodes[0]?.verdict).toBe('desconocido');
  });

  test('hijo de un padre ausente → desconocido', () => {
    const rep = evaluate(
      makeSnapshot(base),
      makeBuild([{ n: 2, parent: 1, slot: 'rail.top', part: 'optica' }], { platform: 'm4', replica: 'r1' }),
    );
    expect(rep.nodes[0]?.verdict).toBe('desconocido');
  });

  test('ranuras obligatorias vacías y epoch distinto', () => {
    const spec: TSpec = {
      ...base,
      slots: [...(base.slots ?? []), { owner: 'm4', key: 'magazine', accepts: 'pic', required: true }],
    };
    const snap = { ...makeSnapshot(spec), catalogEpoch: 'ffffffffffffffff' };
    const rep = evaluate(snap, makeBuild([], { platform: 'm4', replica: 'r1' }));
    expect(rep.emptyRequiredSlots).toEqual([{ ownerNodeId: 'root', slotKey: 'magazine', label: 'el cargador' }]);
    expect(rep.epochMatches).toBe(false);
    expect(rep.engineVersion).toBe('1.1.0');
    expect(rep.verdict).toBe('compatible');
  });

  test('los motivos son texto plano aunque el nombre del catálogo lleve marcas', () => {
    const spec: TSpec = { ...base, parts: [{ slug: 'optica', name: 'Óptica <b>x</b>' }] };
    expect(one(spec, 'rail.top', 'optica').reason).not.toMatch(/[<>]/);
  });

  test('hechos de ejemplo marcan el informe como demo', () => {
    const spec: TSpec = { ...base, mounts: [{ part: 'optica', cls: 'rail', requires: 'pic', demo: true }] };
    expect(one(spec, 'rail.top', 'optica').demo).toBe(true);
  });
});

describe('texto de los motivos', () => {
  test('limpia marcas, controles de dirección y deja un texto genérico si no queda nada', () => {
    expect(clean('a\u202Eb\nc<d>')).toBe('ab cd');
    expect(limit('<<>>   ')).toBe('Sin explicación disponible.');
    expect(limit('x'.repeat(400))).toHaveLength(300);
  });
});
