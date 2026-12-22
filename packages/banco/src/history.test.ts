import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { applyAction } from './actions.ts';
import { canRedo, canUndo, commit, createHistory, redo, replacePresent, undo } from './history.ts';
import { opArb, runOps, toAction } from './testing/arbitraries.ts';
import { makeBuild } from './testing/fixtures.ts';

describe('historial', () => {
  test('un paso vacío no se apunta y un paso nuevo descarta el futuro', () => {
    const a = createHistory(1);
    expect(commit(a, 1)).toBe(a);
    const b = commit(commit(a, 2), 3);
    const c = undo(b);
    expect(c.present).toBe(2);
    expect(canRedo(c)).toBe(true);
    expect(commit(c, 9).future).toEqual([]);
    expect(canUndo(createHistory(0))).toBe(false);
    expect(undo(createHistory(0)).present).toBe(0);
    expect(redo(createHistory(0)).present).toBe(0);
  });

  test('sustituir el estado actual no apunta paso', () => {
    const h = replacePresent(commit(createHistory('a'), 'b'), 'c');
    expect(h.past).toEqual(['a']);
    expect(h.present).toBe('c');
  });

  test('propiedad: deshacer × n devuelve el estado inicial y rehacer × n el final', () => {
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 80 }), (ops) => {
        let h = createHistory(makeBuild());
        const inicial = h.present;
        let steps = 0;
        let counter = 1;
        for (const op of ops) {
          const a = toAction(op, h.present, counter++);
          if (!a) continue;
          const r = applyAction(h.present, a);
          if (!r.ok) continue;
          const next = commit(h, r.state);
          if (next !== h) steps++;
          h = next;
        }
        const final = h.present;
        for (let i = 0; i < steps; i++) h = undo(h);
        expect(h.present).toBe(inicial);
        expect(canUndo(h)).toBe(false);
        for (let i = 0; i < steps; i++) h = redo(h);
        expect(h.present).toBe(final);
        expect(canRedo(h)).toBe(false);
      }),
      { numRuns: 200 },
    );
  });

  test('propiedad: undo y redo conmutan (redo∘undo = id si hay pasado; undo∘redo = id si hay futuro)', () => {
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 40 }), fc.nat(10), (ops, k) => {
        const states = runOps(ops);
        let h = createHistory(states[0] ?? makeBuild());
        for (const s of states.slice(1)) h = commit(h, s);
        for (let i = 0; i < k; i++) h = undo(h);
        if (canUndo(h)) expect(redo(undo(h)).present).toBe(h.present);
        if (canRedo(h)) expect(undo(redo(h)).present).toBe(h.present);
      }),
      { numRuns: 200 },
    );
  });
});
