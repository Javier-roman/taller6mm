import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { unknownEvaluator } from './evaluator.ts';
import { type BancoStore, createBancoStore } from './store.ts';
import { fakeEvaluator, makeBuild, makeSnapshot, nid, OTHER_EPOCH } from './testing/fixtures.ts';

function setup(verdicts = {}) {
  let n = 0;
  const evaluator = fakeEvaluator(verdicts);
  const store = createBancoStore({ evaluator, newId: () => nid(++n) });
  store.setSnapshot(makeSnapshot());
  store.start('m4-ejemplo', 'marca-m4-ejemplo');
  return { store, evaluator };
}

const addTo = (store: BancoStore, parentId: string, slotKey: string, partSlug: string) =>
  store.dispatch({ type: 'add-part', nodeId: store.newId(), parentId, slotKey, partSlug });

describe('almacén reactivo', () => {
  test('montar, deshacer y rehacer; el informe y las ranuras se recalculan', () => {
    const { store } = setup({ 'optica-ejemplo': 'desconocido' });
    expect(addTo(store, 'root', 'handguard', 'guardamanos-ejemplo').ok).toBe(true);
    const id = store.$build.get()?.nodes[0]?.id ?? '';
    addTo(store, id, 'rail.top', 'optica-ejemplo');
    expect(store.$report.get()?.verdict).toBe('desconocido');
    expect(store.$notices.get()?.unknown).toHaveLength(1);
    expect(store.$slots.get().find((s) => s.slotKey === 'rail.top')?.occupants).toHaveLength(1);
    store.undo();
    expect(store.$report.get()?.verdict).toBe('compatible');
    expect(store.$canRedo.get()).toBe(true);
    store.redo();
    expect(store.$build.get()?.nodes).toHaveLength(2);
  });

  test('rechaza piezas que no están en el catálogo y no apunta paso', () => {
    const { store } = setup();
    expect(addTo(store, 'root', 'handguard', 'inventada')).toEqual({ ok: false, error: 'pieza-desconocida' });
    expect(store.$canUndo.get()).toBe(false);
  });

  test('cambiar de vista no toca el build ni el historial; la 3D no disponible cae a 2D sin perder nada', () => {
    const { store } = setup();
    addTo(store, 'root', 'handguard', 'guardamanos-ejemplo');
    const antes = store.$build.get();
    store.setView('3d');
    expect(store.$activeView.get()).toBe('3d'); // réplica y guardamanos tienen 3D
    addTo(store, store.$build.get()?.nodes[0]?.id ?? '', 'rail.top', 'optica-ejemplo');
    expect(store.$viewRequested.get()).toBe('3d'); // se recuerda lo pedido…
    expect(store.$activeView.get()).toBe('2d'); // …pero se enseña lo posible
    expect(store.$views.get()?.['3d'].missing).toHaveLength(1);
    store.undo();
    expect(store.$activeView.get()).toBe('3d');
    expect(store.$build.get()).toEqual(antes);
    store.setView('2d');
    expect(store.$build.get()).toEqual(antes);
    expect(store.$canUndo.get()).toBe(true);
  });

  test('si el evaluador lanza, no hay informe inventado y se avisa', () => {
    const store = createBancoStore({
      evaluator: () => {
        throw new Error('boom');
      },
    });
    store.setSnapshot(makeSnapshot());
    store.start('m4-ejemplo', 'marca-m4-ejemplo');
    expect(store.$report.get()).toBeNull();
    expect(store.$evaluatorFailed.get()).toBe(true);
  });

  test('sin motor conectado todo es «desconocido» con su motivo, nunca compatible', () => {
    const store = createBancoStore({ evaluator: unknownEvaluator });
    store.setSnapshot(makeSnapshot());
    store.start('m4-ejemplo', 'marca-m4-ejemplo');
    addTo(store, 'root', 'handguard', 'guardamanos-ejemplo');
    expect(store.$report.get()?.verdict).toBe('desconocido');
    expect(store.$report.get()?.nodes[0]?.reason).toMatch(/no está conectado/);
  });

  test('cargar un build con otro epoch y reconciliar: conserva, avisa y no apunta paso inicial', () => {
    const { store } = setup();
    store.load({
      ...makeBuild([
        { id: nid(1), parentId: 'root', slotKey: 'handguard', partSlug: 'guardamanos-ejemplo' },
        { id: nid(2), parentId: nid(1), slotKey: 'rail.top', partSlug: 'ya-no-existe' },
      ]),
      catalogEpoch: OTHER_EPOCH,
    });
    const r = store.reconcile({ undoable: false });
    expect(r?.retired.map((x) => x.reason)).toEqual(['retirada']);
    expect(store.$build.get()?.nodes).toHaveLength(1);
    expect(store.$build.get()?.catalogEpoch).toBe(store.$snapshot.get()?.catalogEpoch);
    expect(store.$canUndo.get()).toBe(false);
    expect(store.$reconciliation.get()?.epochChanged).toBe(true);
  });

  test('propiedad: tras cualquier secuencia de acciones y deshacer, el informe corresponde al build actual', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('add', 'undo', 'redo', 'view'), { maxLength: 40 }), (cmds) => {
        const { store } = setup();
        for (const c of cmds) {
          if (c === 'add') addTo(store, 'root', 'rail.top', 'optica-ejemplo');
          else if (c === 'undo') store.undo();
          else if (c === 'redo') store.redo();
          else store.setView(store.$viewRequested.get() === '2d' ? '3d' : '2d');
          expect(store.$report.get()?.nodes.length).toBe(store.$build.get()?.nodes.length);
        }
      }),
      { numRuns: 100 },
    );
  });
});

describe('transact', () => {
  test('cambiar una pieza por otra es UN paso de deshacer', () => {
    const { store } = setup();
    addTo(store, 'root', 'handguard', 'guardamanos-ejemplo');
    const antes = store.$build.get();
    const id = antes?.nodes[0]?.id ?? '';
    const r = store.transact([
      { type: 'remove-part', nodeId: id },
      { type: 'add-part', nodeId: store.newId(), parentId: 'root', slotKey: 'handguard', partSlug: 'optica-ejemplo' },
    ]);
    expect(r.ok).toBe(true);
    expect(store.$build.get()?.nodes.map((n) => n.partSlug)).toEqual(['optica-ejemplo']);
    store.undo();
    expect(store.$build.get()).toEqual(antes);
  });

  test('todo o nada: si una acción falla, ni cambia el build ni se apunta paso', () => {
    const { store } = setup();
    addTo(store, 'root', 'handguard', 'guardamanos-ejemplo');
    const antes = store.$build.get();
    const r = store.transact([
      { type: 'remove-part', nodeId: antes?.nodes[0]?.id ?? '' },
      { type: 'add-part', nodeId: store.newId(), parentId: 'root', slotKey: 'optic', partSlug: 'inventada' },
    ]);
    expect(r).toEqual({ ok: false, error: 'pieza-desconocida' });
    expect(store.$build.get()).toBe(antes);
  });
});
