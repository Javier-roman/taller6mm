// La Glock 17 Gen4 de gas montable: semilla real → base → `construirSnapshot` → motor real, como la Hi-Capa
// (`banco-ak-hicapa.test.ts`). Si una fuente, una ranura o una regla cambia, cambia el veredicto y falla aquí.
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { type BuildTree, type CatalogSnapshot, CatalogSnapshotSchema, evaluate } from '@taller6mm/compat';
import { beforeAll, describe, expect, test } from 'vitest';
import { construirSnapshot } from '../src/banco.ts';

const db = env.CORE;
const GLOCK = 'tokyo-marui-g17-gen4';
const MONTURA = 'tokyo-marui-micro-pro-sight-glock-mount';
const VISOR = 'tokyo-marui-micro-pro-sight-black';
const FICHA_MONTURA = 'https://www.tokyo-marui.co.jp/products/option/4/397';
const id = (n: number) => `01JFZ0000000000000000000A${n}`;
type Pieza = [slotKey: string, partSlug: string, padre?: number];

let snap: CatalogSnapshot;
let snapHiCapa: CatalogSnapshot;

function evaluar(piezas: Pieza[], replicaSlug = GLOCK, s = snap) {
  const build: BuildTree = {
    schemaVersion: 1,
    catalogEpoch: s.catalogEpoch,
    root: { platformSlug: s.platform.slug, replicaSlug },
    nodes: piezas.map(([slotKey, partSlug, padre], i) => ({
      id: id(i + 1),
      parentId: padre === undefined ? 'root' : id(padre),
      slotKey,
      partSlug,
    })),
  };
  return evaluate(s, build);
}
function sola(slotKey: string, partSlug: string, replicaSlug?: string, s?: CatalogSnapshot) {
  const nodo = evaluar([[slotKey, partSlug]], replicaSlug, s).nodes[0];
  if (!nodo) throw new Error('sin nodo');
  return nodo;
}

beforeAll(async () => {
  await applyD1Migrations(db, env.CORE_MIGRATIONS);
  await db.batch(env.CORE_SEED.map((s) => db.prepare(s)));
  snap = CatalogSnapshotSchema.parse(await construirSnapshot(db, 'glock-17', 'local'));
  snapHiCapa = CatalogSnapshotSchema.parse(await construirSnapshot(db, 'hi-capa', 'local'));
});

describe('Glock 17 Gen4 (gas)', () => {
  test('ofrece sus tres ranuras, solo a ella', () => {
    const raiz = snap.slots.filter((s) => s.owner.type === 'platform');
    expect(raiz.map((s) => s.slotKey).sort()).toEqual(['light', 'magazine', 'optic']);
    expect(raiz.every((s) => s.replicaSlug === GLOCK)).toBe(true);
  });

  test.each<Pieza>([
    ['optic', MONTURA],
    ['light', 'tokyo-marui-cq-flash-black'],
    ['light', 'tokyo-marui-cq-flash-fde'],
    ['light', 'tokyo-marui-micro-light-cqx-black'],
    ['light', 'tokyo-marui-micro-light-cqx-fde'],
    ['light', 'tokyo-marui-led-pro-light'],
    ['magazine', 'tokyo-marui-g17-spare-magazine'],
    ['magazine', 'tokyo-marui-g17-custom-spare-magazine'],
    ['magazine', 'tokyo-marui-g17-gen5-type-magazine-v2'],
    ['magazine', 'tokyo-marui-glock-50-round-long-magazine'],
    ['magazine', 'tokyo-marui-g22-spare-magazine'],
  ])('%s · %s encaja', (slotKey, slug) => {
    const n = sola(slotKey, slug);
    expect(n.verdict, n.reason).toBe('compatible');
    // Ninguna interfaz tiene norma primaria: el motor no deja pasar de confianza media.
    expect(n.confidence).toBe('medium');
    expect(n.source?.sources[0]).toMatch(/^https:\/\/www\.tokyo-marui\.co\.jp\//);
    expect(n.demo).toBe(true);
  });

  test.each(['black', 'fde', 'white'])('el Micro Pro Sight %s va con la montura para Glock', (color) => {
    const visor = `tokyo-marui-micro-pro-sight-${color}`;
    const n = sola('optic', visor);
    expect(n.verdict, n.reason).toBe('compatible_con_adaptador');
    expect(n.adapters.map((a) => a.parts.map((p) => p.partSlug))).toEqual([[MONTURA]]);
    const r = evaluar([
      ['optic', MONTURA],
      ['optic', visor, 1],
    ]);
    expect(r.nodes.map((x) => x.verdict)).toEqual(['compatible', 'compatible']);
  });

  test.each(['holosun-hs507c-x2', 'holosun-hs507k-x2'])('%s no va en la montura, que es exclusiva', (slug) => {
    const n = evaluar([
      ['optic', MONTURA],
      ['optic', slug, 1],
    ]).nodes[1];
    expect(n?.verdict).toBe('incompatible');
    expect(n?.reason).toContain('Micro Pro Sight');
    expect(n?.evidence.flatMap((e) => e.sources)).toContain(FICHA_MONTURA);
  });

  test.each<Pieza>([
    // Directas en la corredera: ninguna ficha dice nada, ni a favor ni en contra.
    ['optic', 'holosun-hs507c-x2'],
    ['optic', 'holosun-hs507k-x2'],
    // Su ficha habla de raíles tipo Glock y Picatinny; la de la réplica, solo de 20 mm.
    ['light', 'streamlight-tlr-1-hl'],
    // El fabricante solo lista linternas para este raíl.
    ['light', 'tokyo-marui-vertical-foregrip'],
    // No están en el listado de la réplica, pero ninguna ficha leída los excluye.
    ['magazine', 'tokyo-marui-g19-spare-magazine'],
    ['magazine', 'tokyo-marui-g19-magazine-v2'],
    ['magazine', 'tokyo-marui-g26-spare-magazine'],
  ])('%s · %s da «no sé»', (slotKey, slug) => {
    const n = sola(slotKey, slug);
    expect(n.verdict, n.reason).toBe('desconocido');
    expect(n.confidence).toBeNull();
  });

  test('no hay ranura de boca: la ficha no describe ninguna rosca', () => {
    expect(sola('muzzle', 'tokyo-marui-pro-silencer-short').verdict).toBe('desconocido');
  });

  test('un montaje completo sale compatible', () => {
    const r = evaluar([
      ['optic', MONTURA],
      ['optic', VISOR, 1],
      ['light', 'tokyo-marui-led-pro-light'],
      ['switch', 'tokyo-marui-led-pro-light-remote-switch', 3],
      ['magazine', 'tokyo-marui-glock-50-round-long-magazine'],
    ]);
    expect(r.nodes.map((x) => x.verdict)).toEqual(Array(5).fill('compatible'));
    expect(r.verdict).toBe('compatible');
  });

  test('otra Glock de la misma plataforma no hereda ninguna ranura', () => {
    const otras = snap.replicas.filter((r) => r.slug !== GLOCK);
    expect(otras.map((r) => r.slug)).toContain('tokyo-marui-g18c');
    for (const r of otras) expect(sola('optic', MONTURA, r.slug).verdict, r.slug).toBe('desconocido');
  });

  // Las reglas de la Glock comparten tablas con las de la Hi-Capa: sus veredictos no pueden moverse.
  test('la Hi-Capa conserva sus veredictos de óptica', () => {
    const hc = (slug: string) => sola('optic', slug, 'tokyo-marui-hi-capa-4-3-dor', snapHiCapa).verdict;
    expect(hc(VISOR)).toBe('compatible');
    expect(hc(MONTURA)).toBe('incompatible');
    expect(hc('holosun-hs507c-x2')).toBe('desconocido');
  });

  // El Banco no ofrece los adaptadores sueltos: en la Hi-Capa la montura no adapta nada y tiene que verse, con su motivo.
  test('la montura es un adaptador en la Glock y una pieza más en la Hi-Capa', () => {
    const deMontura = (s: CatalogSnapshot) => s.adapters.filter((a) => a.partSlug === MONTURA).length;
    expect(deMontura(snap)).toBe(1);
    expect(deMontura(snapHiCapa)).toBe(0);
    // Los de otras plataformas que nadie excluye siguen siendo adaptadores: no aparecen de pronto como piezas sueltas.
    expect(snapHiCapa.adapters.length).toBe(snap.adapters.length - 1);
  });
});
