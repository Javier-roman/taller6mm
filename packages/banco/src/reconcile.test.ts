import { describe, expect, test } from 'vitest';
import { reconcileWithCatalog } from './reconcile.ts';
import { EPOCH, makeBuild, makeSnapshot, nid, OTHER_EPOCH } from './testing/fixtures.ts';

const build = (epoch = OTHER_EPOCH) => ({
  ...makeBuild([
    { id: nid(1), parentId: 'root', slotKey: 'handguard', partSlug: 'guardamanos-ejemplo' },
    { id: nid(2), parentId: nid(1), slotKey: 'rail.top', partSlug: 'pieza-retirada' },
    { id: nid(3), parentId: nid(2), slotKey: 'optic', partSlug: 'optica-ejemplo' },
    { id: nid(4), parentId: 'root', slotKey: 'muzzle', partSlug: 'linterna-ejemplo' },
  ]),
  catalogEpoch: epoch,
});

describe('reconciliar con el catálogo', () => {
  test('mismo epoch y todas las piezas en el catálogo: no toca nada', () => {
    const b = makeBuild([{ id: nid(1), parentId: 'root', slotKey: 'handguard', partSlug: 'guardamanos-ejemplo' }]);
    const r = reconcileWithCatalog(b, makeSnapshot());
    expect(r).toEqual({ build: b, epochChanged: false, retired: [], rootRetired: false });
    expect(r.build).toBe(b);
  });

  test('otro epoch: conserva lo que existe, avisa de lo retirado y de lo huérfano, y nunca inventa piezas', () => {
    const r = reconcileWithCatalog(build(), makeSnapshot());
    expect(r.epochChanged).toBe(true);
    expect(r.build.catalogEpoch).toBe(EPOCH);
    expect(r.build.nodes.map((n) => n.partSlug)).toEqual(['guardamanos-ejemplo', 'linterna-ejemplo']);
    expect(r.retired).toEqual([
      { nodeId: nid(2), partSlug: 'pieza-retirada', reason: 'retirada' },
      { nodeId: nid(3), partSlug: 'optica-ejemplo', reason: 'huerfana' },
    ]);
    const antes = new Set(build().nodes.map((n) => n.id));
    expect(r.build.nodes.every((n) => antes.has(n.id))).toBe(true);
  });

  test('si la réplica o la plataforma ya no existen no se inventa nada', () => {
    const base = makeBuild();
    const r = reconcileWithCatalog(
      { ...base, catalogEpoch: OTHER_EPOCH, root: { ...base.root, replicaSlug: 'ya-no-existe' } },
      makeSnapshot(),
    );
    expect(r.rootRetired).toBe(true);
    const r2 = reconcileWithCatalog(
      { ...base, root: { platformSlug: 'ak-ejemplo', replicaSlug: 'x' } },
      makeSnapshot(),
    );
    expect(r2.rootRetired).toBe(true);
  });
});
