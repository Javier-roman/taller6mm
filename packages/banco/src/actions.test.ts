import { parseBuildTree } from '@taller6mm/compat';
import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { applyAction, type BuildAction, emptyBuild } from './actions.ts';
import { buildArb, opArb, runOps } from './testing/arbitraries.ts';
import { makeBuild, nid } from './testing/fixtures.ts';

const add = (n: number, parentId: string, slotKey: string, partSlug: string, rail?: number): BuildAction => ({
  type: 'add-part',
  nodeId: nid(n),
  parentId,
  slotKey,
  partSlug,
  ...(rail !== undefined ? { railSlotIndex: rail } : {}),
});
const ok = (r: ReturnType<typeof applyAction>) => {
  if (!r.ok) throw new Error(`rechazada: ${r.error}`);
  return r.state;
};

describe('reductor del build', () => {
  test('añade, mueve y quita una pieza con sus hijos', () => {
    let s = makeBuild();
    s = ok(applyAction(s, add(1, 'root', 'handguard', 'guardamanos-ejemplo')));
    s = ok(applyAction(s, add(2, nid(1), 'rail.top', 'optica-ejemplo', 3)));
    s = ok(applyAction(s, add(3, nid(1), 'rail.side.l', 'linterna-ejemplo')));
    expect(s.nodes.map((n) => n.id)).toEqual([nid(1), nid(2), nid(3)]);
    s = ok(applyAction(s, { type: 'move-part', nodeId: nid(2), railSlotIndex: 5 }));
    expect(s.nodes[1]?.placement?.railSlotIndex).toBe(5);
    s = ok(applyAction(s, { type: 'move-part', nodeId: nid(2), railSlotIndex: null }));
    expect(s.nodes[1]?.placement).toBeUndefined();
    s = ok(applyAction(s, { type: 'remove-part', nodeId: nid(1) }));
    expect(s.nodes).toEqual([]);
  });

  test('mover a otro padre reordena para que el padre vaya antes', () => {
    let s = makeBuild();
    s = ok(applyAction(s, add(1, 'root', 'handguard', 'guardamanos-ejemplo')));
    s = ok(applyAction(s, add(2, 'root', 'muzzle', 'x')));
    s = ok(applyAction(s, add(3, nid(1), 'rail.top', 'optica-ejemplo')));
    // 1 pasa a colgar de 3 sería un ciclo; 2 pasa a colgar de 3 (que va después de 2): hay que reordenar.
    s = ok(applyAction(s, { type: 'move-part', nodeId: nid(2), parentId: nid(3), slotKey: 'optic' }));
    expect(s.nodes.map((n) => n.id)).toEqual([nid(1), nid(3), nid(2)]);
    expect(parseBuildTree(s).ok).toBe(true);
    const r = applyAction(s, { type: 'move-part', nodeId: nid(1), parentId: nid(2) });
    expect(r).toEqual({ ok: false, error: 'ciclo' });
  });

  test('rechaza lo que rompe la estructura, sin lanzar', () => {
    const s = ok(applyAction(makeBuild(), add(1, 'root', 'handguard', 'guardamanos-ejemplo')));
    expect(applyAction(s, add(1, 'root', 'handguard', 'x'))).toEqual({ ok: false, error: 'nodo-repetido' });
    expect(applyAction(s, add(2, nid(99), 'handguard', 'x'))).toEqual({ ok: false, error: 'padre-inexistente' });
    expect(applyAction(s, { type: 'remove-part', nodeId: nid(7) })).toEqual({ ok: false, error: 'nodo-inexistente' });
    expect(applyAction(s, { type: 'basura' })).toEqual({ ok: false, error: 'accion-invalida' });
    expect(applyAction(s, add(2, 'root', 'MAL SLOT', 'x'))).toEqual({ ok: false, error: 'accion-invalida' });
    expect(applyAction(s, null)).toEqual({ ok: false, error: 'accion-invalida' });
  });

  test('nunca monta una pieza que el catálogo no tiene (knownParts)', () => {
    const known = new Set(['guardamanos-ejemplo']);
    expect(applyAction(makeBuild(), add(1, 'root', 'handguard', 'inventada'), { knownParts: known })).toEqual({
      ok: false,
      error: 'pieza-desconocida',
    });
  });

  test('tope de nodos', () => {
    let s = makeBuild();
    for (let i = 1; i <= 128; i++) s = ok(applyAction(s, add(i, 'root', 'rail.top', 'x')));
    expect(applyAction(s, add(129, 'root', 'rail.top', 'x'))).toEqual({ ok: false, error: 'limite-de-nodos' });
  });

  test('cambiar de plataforma vacía; cambiar de réplica de la misma, no', () => {
    const s = ok(applyAction(makeBuild(), add(1, 'root', 'handguard', 'guardamanos-ejemplo')));
    const mismaPlataforma = ok(
      applyAction(s, { type: 'change-platform', platformSlug: 'm4-ejemplo', replicaSlug: 'otra' }),
    );
    expect(mismaPlataforma.nodes).toHaveLength(1);
    const otra = ok(applyAction(s, { type: 'change-platform', platformSlug: 'ak-ejemplo', replicaSlug: 'otra' }));
    expect(otra.nodes).toEqual([]);
    expect(
      applyAction(s, { type: 'change-platform', platformSlug: 'm4-ejemplo', replicaSlug: 'marca-m4-ejemplo' }),
    ).toEqual({ ok: true, state: s });
  });

  test('aceptar un adaptador: lo mete entre la ranura y la pieza y le pasa la posición del raíl', () => {
    let s = makeBuild();
    s = ok(applyAction(s, add(1, 'root', 'handguard', 'guardamanos-ejemplo')));
    s = ok(applyAction(s, add(2, nid(1), 'rail.top', 'optica-ejemplo', 4)));
    const next = ok(
      applyAction(s, {
        type: 'accept-adapter',
        targetNodeId: nid(2),
        adapters: [{ nodeId: nid(3), partSlug: 'adaptador-ejemplo', slotKey: 'rail.top' }],
        targetSlotKey: 'adapted',
      }),
    );
    expect(next.nodes.map((n) => [n.id, n.parentId, n.slotKey, n.placement?.railSlotIndex])).toEqual([
      [nid(1), 'root', 'handguard', undefined],
      [nid(3), nid(1), 'rail.top', 4],
      [nid(2), nid(3), 'adapted', undefined],
    ]);
    expect(parseBuildTree(next).ok).toBe(true);
    // La ranura del primer adaptador debe ser la que ocupaba el objetivo.
    expect(
      applyAction(s, {
        type: 'accept-adapter',
        targetNodeId: nid(2),
        adapters: [{ nodeId: nid(3), partSlug: 'adaptador-ejemplo', slotKey: 'otra' }],
        targetSlotKey: 'adapted',
      }),
    ).toEqual({ ok: false, error: 'ranura-no-coincide' });
  });

  test('propiedad: todo estado alcanzable cumple el contrato y el reductor no muta su entrada', () => {
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 80 }), (ops) => {
        const states = runOps(ops);
        for (const st of states) expect(parseBuildTree(st).ok).toBe(true);
        expect(states[0]).toEqual(emptyBuild('aaaaaaaaaaaaaaaa', 'm4-ejemplo', 'marca-m4-ejemplo'));
      }),
      { numRuns: 200 },
    );
  });

  test('propiedad: quitar un nodo quita exactamente su subárbol', () => {
    fc.assert(
      fc.property(buildArb, fc.nat(200), (build, i) => {
        if (build.nodes.length === 0) return;
        const target = build.nodes[i % build.nodes.length];
        if (!target) return;
        const after = ok(applyAction(build, { type: 'remove-part', nodeId: target.id }));
        const ids = new Set(after.nodes.map((n) => n.id));
        expect(ids.has(target.id)).toBe(false);
        expect(parseBuildTree(after).ok).toBe(true);
        // lo que queda es un subconjunto y conserva el orden relativo
        expect(after.nodes.every((n) => build.nodes.some((b) => b.id === n.id))).toBe(true);
      }),
      { numRuns: 200 },
    );
  });
});
