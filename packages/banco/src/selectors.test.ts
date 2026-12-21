import { describe, expect, test } from 'vitest';
import { availableSlots, incompatibleParts, noticesOf, unknownReasons, vistasDisponibles } from './selectors.ts';
import { fakeEvaluator, makeBuild, makeSnapshot, nid } from './testing/fixtures.ts';

const montado = makeBuild([
  { id: nid(1), parentId: 'root', slotKey: 'handguard', partSlug: 'guardamanos-ejemplo' },
  { id: nid(2), parentId: nid(1), slotKey: 'rail.top', partSlug: 'optica-ejemplo' },
  { id: nid(3), parentId: nid(1), slotKey: 'rail.top', partSlug: 'linterna-ejemplo' },
]);

describe('ranuras disponibles', () => {
  test('las de la plataforma y las que aportan las piezas montadas, con su ocupación', () => {
    const slots = availableSlots(makeSnapshot(), montado);
    expect(slots.map((s) => [s.ownerNodeId, s.slotKey, s.free, s.occupants.length])).toEqual([
      ['root', 'handguard', false, 1], // `one` ocupada
      [nid(1), 'rail.top', true, 2], // `many`: siempre libre
    ]);
    expect(availableSlots(makeSnapshot(), makeBuild()).map((s) => [s.slotKey, s.free])).toEqual([['handguard', true]]);
  });
});

describe('avisos del motor', () => {
  const report = fakeEvaluator({ 'optica-ejemplo': 'desconocido', 'linterna-ejemplo': 'incompatible' })(
    makeSnapshot(),
    montado,
  );
  test('agrupa por veredicto y conserva el motivo de cada «no sé»', () => {
    const n = noticesOf(report);
    expect(n.incompatibles.map((x) => x.partSlug)).toEqual(['linterna-ejemplo']);
    expect(n.unknown.map((x) => x.partSlug)).toEqual(['optica-ejemplo']);
    expect(unknownReasons(report)).toEqual([
      { nodeId: nid(2), partSlug: 'optica-ejemplo', reason: 'Motivo de optica-ejemplo' },
    ]);
    expect(incompatibleParts(report)).toHaveLength(1);
    expect(n.epochOutdated).toBe(false);
  });
  test('un build con otro epoch se marca desfasado', () => {
    const r = fakeEvaluator()(makeSnapshot(), { ...montado, catalogEpoch: 'bbbbbbbbbbbbbbbb' });
    expect(noticesOf(r).epochOutdated).toBe(true);
  });
});

describe('vistas disponibles (ADR-0016)', () => {
  test('2D siempre; 3D solo si TODAS las piezas lo tienen, y dice cuáles faltan', () => {
    const v = vistasDisponibles(makeSnapshot(), montado);
    expect(v['2d']).toMatchObject({ available: true, level: 'T0', label: 'ilustrativa', missing: [] });
    expect(v['3d'].available).toBe(false);
    expect(v['3d'].missing).toEqual([
      { partSlug: 'optica-ejemplo', name: 'Pieza optica-ejemplo', nodeId: nid(2), reason: 'sin-3d' },
    ]);
    expect(v.default).toBe('2d');
  });

  test('con todo en 3D: disponible, nivel = el peor, preview marcada y créditos exactos', () => {
    const v = vistasDisponibles(
      makeSnapshot(),
      makeBuild([
        { id: nid(1), parentId: 'root', slotKey: 'handguard', partSlug: 'guardamanos-ejemplo' },
        { id: nid(2), parentId: nid(1), slotKey: 'rail.top', partSlug: 'linterna-ejemplo' },
      ]),
    );
    expect(v['3d']).toMatchObject({
      available: true,
      level: 'T1',
      label: 'aproximada',
      onlyPreview: true,
      missing: [],
    });
    expect(v['3d'].credits).toEqual(['Autor Ficticio, CC BY 4.0']);
    expect(v['2d'].credits).toEqual([]);
  });

  test('una pieza retirada no se aproxima con otra: ninguna vista disponible', () => {
    const v = vistasDisponibles(
      makeSnapshot(),
      makeBuild([{ id: nid(1), parentId: 'root', slotKey: 'x', partSlug: 'retirada' }]),
    );
    expect(v['2d'].available).toBe(false);
    expect(v['3d'].available).toBe(false);
    expect(v['2d'].missing[0]).toMatchObject({ reason: 'retirada', nodeId: nid(1) });
  });

  test('sin modelo 3D de la réplica, el build vacío tampoco tiene 3D', () => {
    const s = makeSnapshot((b) => {
      (b.replicas[0] as Record<string, unknown>)['view3d'] = { kind: 'ninguna' };
    });
    const v = vistasDisponibles(s, makeBuild());
    expect(v['3d']).toMatchObject({ available: false });
    expect(v['3d'].missing[0]).toMatchObject({ nodeId: null, reason: 'sin-3d' });
    expect(v['2d'].available).toBe(true);
  });
});
