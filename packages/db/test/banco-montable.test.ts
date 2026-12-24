// La primera réplica montable: semilla real → base → `construirSnapshot` → motor real. Nada simulado: si una fuente, una
// ranura o una regla cambia, cambia el veredicto y falla aquí.
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { type BuildTree, type CatalogSnapshot, CatalogSnapshotSchema, evaluate } from '@taller6mm/compat';
import { beforeAll, describe, expect, test } from 'vitest';
import { construirSnapshot } from '../src/banco.ts';

const SOPMOD = 'tokyo-marui-sopmod-m4-next-gen';
const ADAPTADOR = 'tokyo-marui-twin-drum-adapter-next-gen-m4';
const db = env.CORE;
let snap: CatalogSnapshot;

beforeAll(async () => {
  await applyD1Migrations(db, env.CORE_MIGRATIONS);
  await db.batch(env.CORE_SEED.map((s) => db.prepare(s)));
  snap = CatalogSnapshotSchema.parse(await construirSnapshot(db, 'm4a1', 'local'));
});

const id = (n: number) => `01JFZ0000000000000000000A${n}`;
type Pieza = [slotKey: string, partSlug: string, padre?: number];
const montaje = (piezas: Pieza[], replicaSlug = SOPMOD): BuildTree => ({
  schemaVersion: 1,
  catalogEpoch: snap.catalogEpoch,
  root: { platformSlug: 'm4a1', replicaSlug },
  nodes: piezas.map(([slotKey, partSlug, padre], i) => ({
    id: id(i + 1),
    parentId: padre === undefined ? 'root' : id(padre),
    slotKey,
    partSlug,
  })),
});
const sola = (slotKey: string, partSlug: string, replica?: string) => {
  const nodo = evaluate(snap, montaje([[slotKey, partSlug]], replica)).nodes[0];
  if (!nodo) throw new Error('sin nodo');
  return nodo;
};

const COMPATIBLES: Pieza[] = [
  ['muzzle', 'tokyo-marui-full-auto-tracer'],
  ['muzzle', 'tokyo-marui-pro-silencer-short'],
  ['muzzle', 'aps-three-prong-flash-hider'],
  ['rail.top', 'tokyo-marui-mtd-dot-sight'],
  ['rail.top', 'tokyo-marui-new-pro-sight'],
  ['rail.bottom', 'tokyo-marui-short-foregrip'],
  ['rail.bottom', 'tokyo-marui-accuracy-bipod'],
  ['rail.side.l', 'tokyo-marui-cq-flash'],
  ['rail.side.r', 'tokyo-marui-cq-flash'],
  ['stock', 'tokyo-marui-vltor-emod-stock'],
  ['magazine', 'tokyo-marui-next-gen-m4-magazine-82'],
  ['magazine', 'tokyo-marui-next-gen-m4-magazine-430'],
];
const NO_SE: Pieza[] = [
  ['rail.top', 'holosun-hs515cm'],
  ['rail.bottom', 'aps-flip-up-tactical-grip'],
  ['stock', 'aps-crs-collapsible-rifle-stock'],
];

describe('SOPMOD M4 Next Generation: veredictos del motor real', () => {
  test('ofrece sus siete ranuras, solo a ella', () => {
    const suyas = snap.slots.filter((s) => s.replicaSlug === SOPMOD);
    expect(suyas.map((s) => s.slotKey).sort()).toEqual([
      'magazine',
      'muzzle',
      'rail.bottom',
      'rail.side.l',
      'rail.side.r',
      'rail.top',
      'stock',
    ]);
    expect(snap.slots.filter((s) => s.owner.type === 'platform' && s.replicaSlug !== SOPMOD)).toEqual([]);
  });

  test.each(COMPATIBLES)('%s · %s encaja, con fuente oficial y confianza media', (slotKey, slug) => {
    const n = sola(slotKey, slug);
    expect(n.verdict, n.reason).toBe('compatible');
    // Ninguna interfaz de Tokyo Marui tiene norma primaria: el motor no deja pasar de confianza media.
    expect(n.confidence).toBe('medium');
    expect(n.source?.sources[0]).toMatch(/^https:\/\/www\.(tokyo-marui\.co\.jp|aps-concept\.com)\//);
    expect(n.demo).toBe(true);
  });

  test('el silenciador de 16 mm no encaja y explica por qué', () => {
    const n = sola('muzzle', 'tokyo-marui-tactical-silencer-black');
    expect(n.verdict).toBe('incompatible');
    expect(n.reason).toContain('16 mm');
    expect(n.reason).toContain('14 mm');
    expect(n.evidence.flatMap((e) => e.sources)).toContain('https://www.tokyo-marui.co.jp/products/option/2/422');
  });

  test('el cargador de la serie Standard no encaja y cita la ficha de la réplica', () => {
    const n = sola('magazine', 'tokyo-marui-standard-m16-magazine-68');
    expect(n.verdict).toBe('incompatible');
    expect(n.evidence.flatMap((e) => e.sources)).toContain(
      'https://www.tokyo-marui.co.jp/products/electric/nextgeneration/201',
    );
  });

  test('el tambor doble encaja con su adaptador, que se puede aceptar y montar', () => {
    const n = sola('magazine', 'tokyo-marui-twin-drum-magazine');
    expect(n.verdict).toBe('compatible_con_adaptador');
    expect(n.adapters.map((a) => a.parts.map((p) => p.partSlug))).toEqual([[ADAPTADOR]]);
    const r = evaluate(
      snap,
      montaje([
        ['magazine', ADAPTADOR],
        ['magazine', 'tokyo-marui-twin-drum-magazine', 1],
      ]),
    );
    expect(r.nodes.map((x) => x.verdict)).toEqual(['compatible', 'compatible']);
  });

  test('el adaptador del tambor no abre la puerta a otros cargadores Standard', () => {
    const r = evaluate(
      snap,
      montaje([
        ['magazine', ADAPTADOR],
        ['magazine', 'tokyo-marui-standard-m16-magazine-68', 1],
      ]),
    );
    expect(r.nodes[1]?.verdict).toBe('desconocido');
  });

  test.each(NO_SE)('%s · %s da «no sé»: nadie dice que su interfaz sea la de la réplica', (slotKey, slug) => {
    const n = sola(slotKey, slug);
    expect(n.verdict).toBe('desconocido');
    expect(n.reason.length).toBeGreaterThan(0);
    expect(n.confidence).toBeNull();
  });

  test('un montaje completo, una pieza por ranura, sale compatible', () => {
    const r = evaluate(
      snap,
      montaje([
        ['muzzle', 'tokyo-marui-pro-silencer-short'],
        ['rail.top', 'tokyo-marui-mtd-dot-sight'],
        ['rail.bottom', 'tokyo-marui-short-foregrip'],
        ['rail.side.r', 'tokyo-marui-cq-flash'],
        ['stock', 'tokyo-marui-vltor-emod-stock'],
        ['magazine', 'tokyo-marui-next-gen-m4-magazine-430'],
      ]),
    );
    expect(r.verdict).toBe('compatible');
  });

  test('dos piezas en el raíl inferior dan «no sé»: ninguna ficha dice cuánto ocupan', () => {
    const r = evaluate(
      snap,
      montaje([
        ['rail.bottom', 'tokyo-marui-short-foregrip'],
        ['rail.bottom', 'tokyo-marui-accuracy-bipod'],
      ]),
    );
    expect(r.nodes.map((x) => x.verdict)).toEqual(['desconocido', 'desconocido']);
  });

  test('otra réplica de la misma plataforma no hereda ninguna ranura', () => {
    const otras = snap.replicas.filter((r) => r.slug !== SOPMOD);
    expect(otras.length).toBeGreaterThan(0);
    for (const r of otras)
      for (const [slotKey, slug] of COMPATIBLES)
        expect(sola(slotKey, slug, r.slug).verdict, r.slug).toBe('desconocido');
  });

  test('sembrar dos veces no duplica reglas ni cambia el catálogo', async () => {
    await db.batch(env.CORE_SEED.map((s) => db.prepare(s)));
    const otra = await construirSnapshot(db, 'm4a1', 'local');
    expect(otra?.catalogEpoch).toBe(snap.catalogEpoch);
  });
});
