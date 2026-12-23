// La AK Storm y la Hi-Capa 4.3 D.O.R montables: semilla real → base → `construirSnapshot` → motor real, como la SOPMOD M4
// (`banco-montable.test.ts`). Si una fuente, una ranura o una regla cambia, cambia el veredicto y falla aquí.
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { type BuildTree, type CatalogSnapshot, CatalogSnapshotSchema, evaluate } from '@taller6mm/compat';
import { beforeAll, describe, expect, test } from 'vitest';
import { construirSnapshot } from '../src/banco.ts';

const db = env.CORE;
const id = (n: number) => `01JFZ0000000000000000000A${n}`;
type Pieza = [slotKey: string, partSlug: string, padre?: number];

/** Banco de pruebas de una réplica: evalúa montajes contra el snapshot real de su plataforma. */
function banco(platformSlug: string, replicaSlug: string) {
  let snap: CatalogSnapshot;
  const evaluar = (piezas: Pieza[], replica = replicaSlug) => {
    const build: BuildTree = {
      schemaVersion: 1,
      catalogEpoch: snap.catalogEpoch,
      root: { platformSlug, replicaSlug: replica },
      nodes: piezas.map(([slotKey, partSlug, padre], i) => ({
        id: id(i + 1),
        parentId: padre === undefined ? 'root' : id(padre),
        slotKey,
        partSlug,
      })),
    };
    return evaluate(snap, build);
  };
  return {
    cargar: async () => {
      snap = CatalogSnapshotSchema.parse(await construirSnapshot(db, platformSlug, 'local'));
    },
    snap: () => snap,
    evaluar,
    sola: (slotKey: string, partSlug: string, replica?: string) => {
      const nodo = evaluar([[slotKey, partSlug]], replica).nodes[0];
      if (!nodo) throw new Error('sin nodo');
      return nodo;
    },
    ranuras: () =>
      snap.slots
        .filter((s) => s.replicaSlug === replicaSlug)
        .map((s) => s.slotKey)
        .sort(),
    /** Ni la plataforma ni las demás réplicas reciben ranuras de esta. */
    ajenas: () => snap.slots.filter((s) => s.owner.type === 'platform' && s.replicaSlug !== replicaSlug),
  };
}

const ak = banco('ak-tacticos', 'tokyo-marui-ak-storm-next-gen');
const hc = banco('hi-capa', 'tokyo-marui-hi-capa-4-3-dor');

beforeAll(async () => {
  await applyD1Migrations(db, env.CORE_MIGRATIONS);
  await db.batch(env.CORE_SEED.map((s) => db.prepare(s)));
  await ak.cargar();
  await hc.cargar();
});

const OFICIAL = /^https:\/\/www\.(tokyo-marui\.co\.jp|aps-concept\.com|streamlight\.com)\//;
/** Encaja con fuente oficial. Ninguna interfaz tiene norma primaria: el motor no deja pasar de confianza media. */
function esperaCompatible(n: ReturnType<typeof ak.sola>) {
  expect(n.verdict, n.reason).toBe('compatible');
  expect(n.confidence).toBe('medium');
  expect(n.source?.sources[0]).toMatch(OFICIAL);
  expect(n.demo).toBe(true);
}
function esperaNoSe(n: ReturnType<typeof ak.sola>) {
  expect(n.verdict, n.reason).toBe('desconocido');
  expect(n.reason).toMatch(/^No consta que/);
  expect(n.confidence).toBeNull();
}

describe('AK Storm (Next Generation)', () => {
  const RAIL = 'tokyo-marui-ak-storm-mlok-rail-set';
  const ADAPTADOR = 'tokyo-marui-ak-storm-magazine-adapter';
  const FICHA = 'https://www.tokyo-marui.co.jp/products/electric/nextgeneration/476';

  test('ofrece sus seis ranuras, solo a ella', () => {
    expect(ak.ranuras()).toEqual(['magazine', 'muzzle', 'rail.bottom', 'rail.side.l', 'rail.side.r', 'rail.top']);
    expect(ak.ajenas()).toEqual([]);
  });

  test.each<Pieza>([
    ['muzzle', 'tokyo-marui-full-auto-tracer'],
    ['muzzle', 'tokyo-marui-pro-silencer-short'],
    ['muzzle', 'tokyo-marui-pro-silencer-knights'],
    ['rail.top', 'tokyo-marui-mtd-dot-sight'],
    ['rail.top', 'tokyo-marui-micro-pro-sight-black'],
    ['rail.top', 'tokyo-marui-micro-pro-sight-fde'],
    ['rail.top', 'tokyo-marui-micro-pro-sight-white'],
    ['rail.bottom', 'tokyo-marui-vertical-foregrip'],
    ['rail.bottom', 'tokyo-marui-tactical-bipod'],
    ['rail.side.l', RAIL],
    ['rail.side.r', RAIL],
    ['rail.side.l', 'aps-dynamic-hand-stop-type-b-mlok'],
    ['rail.side.r', 'aps-mlok-plate-with-qd-sling-swivel'],
    ['rail.side.r', 'streamlight-protac-rail-mount-hl-x'],
    ['magazine', 'tokyo-marui-next-gen-ak47-magazine-90'],
  ])('%s · %s encaja', (slotKey, slug) => {
    esperaCompatible(ak.sola(slotKey, slug));
  });

  test('los cargadores del AK74 no encajan y lo dice la ficha de la réplica', () => {
    const n = ak.sola('magazine', 'tokyo-marui-ak74-480rds-magazine');
    expect(n.verdict).toBe('incompatible');
    expect(n.reason).toContain('AK74');
    expect(n.evidence.flatMap((e) => e.sources)).toContain(FICHA);
  });

  test('el silenciador de 16 mm a derechas no encaja', () => {
    expect(ak.sola('muzzle', 'tokyo-marui-tactical-silencer-black').verdict).toBe('incompatible');
  });

  test.each([70, 250, 600])('el cargador Standard de %i encaja con el adaptador incluido', (n) => {
    const pieza = `tokyo-marui-standard-ak-magazine-${n}`;
    const nodo = ak.sola('magazine', pieza);
    expect(nodo.verdict).toBe('compatible_con_adaptador');
    expect(nodo.adapters.map((a) => a.parts.map((p) => p.partSlug))).toEqual([[ADAPTADOR]]);
    const r = ak.evaluar([
      ['magazine', ADAPTADOR],
      ['magazine', pieza, 1],
    ]);
    expect(r.nodes.map((x) => x.verdict)).toEqual(['compatible', 'compatible']);
  });

  test('con el adaptador puesto, el cargador propio y el del AK74 dejan de valer', () => {
    for (const slug of ['tokyo-marui-next-gen-ak47-magazine-90', 'tokyo-marui-ak74-480rds-magazine']) {
      const r = ak.evaluar([
        ['magazine', ADAPTADOR],
        ['magazine', slug, 1],
      ]);
      expect(r.nodes[1]?.verdict, slug).not.toBe('compatible');
    }
  });

  test('el estuche PEQ-16 va en un lado M-LOK con el raíl incluido', () => {
    const n = ak.sola('rail.side.l', 'tokyo-marui-an-peq16-battery-case');
    expect(n.verdict).toBe('compatible_con_adaptador');
    expect(n.adapters.map((a) => a.parts.map((p) => p.partSlug))).toEqual([[RAIL]]);
    const r = ak.evaluar([
      ['rail.side.l', RAIL],
      ['rail.side', 'tokyo-marui-an-peq16-battery-case', 1],
    ]);
    expect(r.nodes.map((x) => x.verdict)).toEqual(['compatible', 'compatible']);
  });

  test.each<Pieza>([
    ['rail.top', 'holosun-hs515cm'],
    ['rail.bottom', 'aps-flip-up-tactical-grip'],
    ['magazine', 'lct-pk121-lck47-70rds-metal-magazine'],
  ])('%s · %s da «no sé»', (slotKey, slug) => {
    esperaNoSe(ak.sola(slotKey, slug));
  });

  test('un montaje completo sale compatible', () => {
    const r = ak.evaluar([
      ['muzzle', 'tokyo-marui-pro-silencer-knights'],
      ['rail.top', 'tokyo-marui-mtd-dot-sight'],
      ['rail.bottom', 'tokyo-marui-vertical-foregrip'],
      ['rail.side.r', 'streamlight-protac-rail-mount-hl-x'],
      ['magazine', 'tokyo-marui-next-gen-ak47-magazine-90'],
    ]);
    expect(r.verdict).toBe('compatible');
  });
});

describe('Hi-Capa 4.3 D.O.R (gas)', () => {
  const ALTA = 'tokyo-marui-hi-capa-4-3-dor-high-mount';
  const VISOR = 'tokyo-marui-micro-pro-sight-black';

  test('ofrece sus tres ranuras, solo a ella', () => {
    expect(hc.ranuras()).toEqual(['light', 'magazine', 'optic']);
    expect(hc.ajenas()).toEqual([]);
  });

  test.each<Pieza>([
    ['optic', VISOR],
    ['optic', 'tokyo-marui-micro-pro-sight-fde'],
    ['optic', 'tokyo-marui-micro-pro-sight-white'],
    ['optic', ALTA],
    ['light', 'tokyo-marui-cq-flash-black'],
    ['light', 'tokyo-marui-cq-flash-fde'],
    ['light', 'tokyo-marui-micro-light-cqx-black'],
    ['light', 'tokyo-marui-micro-light-cqx-fde'],
    ['light', 'tokyo-marui-led-pro-light'],
    ['magazine', 'tokyo-marui-hi-capa-5-1-spare-magazine'],
    ['magazine', 'tokyo-marui-hi-capa-4-3-spare-magazine'],
    ['magazine', 'tokyo-marui-hi-capa-dual-stainless-magazine'],
    ['magazine', 'tokyo-marui-hi-capa-50-round-long-magazine'],
    ['magazine', 'tokyo-marui-hi-capa-5-1-stainless-magazine'],
  ])('%s · %s encaja', (slotKey, slug) => {
    esperaCompatible(hc.sola(slotKey, slug));
  });

  test('el visor va también sobre la montura alta incluida', () => {
    const r = hc.evaluar([
      ['optic', ALTA],
      ['optic', VISOR, 1],
    ]);
    expect(r.nodes.map((x) => x.verdict)).toEqual(['compatible', 'compatible']);
  });

  test('la montura del visor para Glock no encaja y cita su ficha', () => {
    const n = hc.sola('optic', 'tokyo-marui-micro-pro-sight-glock-mount');
    expect(n.verdict).toBe('incompatible');
    expect(n.reason).toContain('Glock');
    expect(n.evidence.flatMap((e) => e.sources)).toContain('https://www.tokyo-marui.co.jp/products/option/4/397');
  });

  test('el interruptor con cable solo va en la LED Pro Light', () => {
    const r = hc.evaluar([
      ['light', 'tokyo-marui-led-pro-light'],
      ['switch', 'tokyo-marui-led-pro-light-remote-switch', 1],
    ]);
    expect(r.nodes.map((x) => x.verdict)).toEqual(['compatible', 'compatible']);
    const otra = hc.evaluar([
      ['light', 'tokyo-marui-cq-flash-black'],
      ['switch', 'tokyo-marui-led-pro-light-remote-switch', 1],
    ]);
    expect(otra.nodes[1]?.verdict).toBe('desconocido');
  });

  test.each(['holosun-hs507c-x2', 'holosun-hs507k-x2'])('%s da «no sé»: nadie equipara su huella', (slug) => {
    esperaNoSe(hc.sola('optic', slug));
  });

  // El raíl mide lo mismo que el de un fusil, pero el fabricante solo lista linternas para esta pistola.
  test.each(['tokyo-marui-vertical-foregrip', 'tokyo-marui-accuracy-bipod'])('%s no se da por bueno', (slug) => {
    expect(hc.sola('light', slug).verdict).toBe('desconocido');
  });

  test('un montaje completo sale compatible', () => {
    const r = hc.evaluar([
      ['optic', VISOR],
      ['light', 'tokyo-marui-micro-light-cqx-black'],
      ['magazine', 'tokyo-marui-hi-capa-50-round-long-magazine'],
    ]);
    expect(r.verdict).toBe('compatible');
  });

  test('otra Hi-Capa de la misma plataforma no hereda ninguna ranura', () => {
    const otras = hc.snap().replicas.filter((r) => r.slug !== 'tokyo-marui-hi-capa-4-3-dor');
    expect(otras.length).toBeGreaterThan(0);
    for (const r of otras) expect(hc.sola('optic', VISOR, r.slug).verdict, r.slug).toBe('desconocido');
  });
});
