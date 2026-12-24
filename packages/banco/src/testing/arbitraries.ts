// Generadores fast-check de builds válidos: se construyen APLICANDO acciones con el reductor, así solo salen árboles
// que el reductor admite (los mismos que existen en producción).
import type { BuildTree } from '@taller6mm/compat';
import fc from 'fast-check';
import { applyAction, type BuildAction } from '../actions.ts';
import { makeBuild, nid } from './fixtures.ts';

const slots = ['rail.top', 'rail.side.l', 'handguard', 'muzzle', 'optic', 'adapted'];
const parts = ['guardamanos-ejemplo', 'optica-ejemplo', 'linterna-ejemplo', 'adaptador-ejemplo', 'x', 'pieza-9'];

export type Op =
  | { k: 'add'; parent: number; slot: number; part: number; rail: number | null }
  | { k: 'remove'; at: number }
  | { k: 'move'; at: number; parent: number; slot: number; rail: number | null }
  | { k: 'owned'; at: number; owned: boolean };

export const opArb: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 5,
    arbitrary: fc.record({
      k: fc.constant('add' as const),
      parent: fc.nat(40),
      slot: fc.nat(5),
      part: fc.nat(5),
      rail: fc.option(fc.nat(999), { nil: null }),
    }),
  },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('remove' as const), at: fc.nat(40) }) },
  {
    weight: 1,
    arbitrary: fc.record({
      k: fc.constant('move' as const),
      at: fc.nat(40),
      parent: fc.nat(40),
      slot: fc.nat(5),
      rail: fc.option(fc.nat(999), { nil: null }),
    }),
  },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('owned' as const), at: fc.nat(40), owned: fc.boolean() }) },
);

/** Convierte una operación en acción concreta sobre el árbol actual (índices módulo el nº de nodos). */
export function toAction(op: Op, build: BuildTree, counter: number): BuildAction | null {
  const n = build.nodes.length;
  const pick = (i: number) => build.nodes[i % Math.max(n, 1)];
  switch (op.k) {
    case 'add': {
      const parent = n === 0 || op.parent % (n + 1) === 0 ? 'root' : (pick(op.parent)?.id ?? 'root');
      return {
        type: 'add-part',
        nodeId: nid(counter),
        parentId: parent,
        slotKey: slots[op.slot % slots.length] ?? 'handguard',
        partSlug: parts[op.part % parts.length] ?? 'x',
        ...(op.rail !== null ? { railSlotIndex: op.rail } : {}),
      };
    }
    case 'remove':
      return n === 0 ? null : { type: 'remove-part', nodeId: pick(op.at)?.id ?? '' };
    case 'move':
      return n === 0
        ? null
        : {
            type: 'move-part',
            nodeId: pick(op.at)?.id ?? '',
            parentId: op.parent % (n + 1) === 0 ? 'root' : (pick(op.parent)?.id ?? 'root'),
            slotKey: slots[op.slot % slots.length] ?? 'handguard',
            railSlotIndex: op.rail,
          };
    case 'owned':
      return n === 0 ? null : { type: 'set-owned', nodeId: pick(op.at)?.id ?? '', owned: op.owned };
  }
}

/** Aplica las operaciones y devuelve cada estado intermedio aceptado (el primero, el build vacío). */
export function runOps(ops: readonly Op[]): BuildTree[] {
  const states: BuildTree[] = [makeBuild()];
  let counter = 1;
  for (const op of ops) {
    const cur = states[states.length - 1] as BuildTree;
    const a = toAction(op, cur, counter++);
    if (!a) continue;
    const r = applyAction(cur, a);
    if (r.ok && r.state !== cur) states.push(r.state);
  }
  return states;
}

export const buildArb: fc.Arbitrary<BuildTree> = fc
  .array(opArb, { maxLength: 60 })
  .map((ops) => runOps(ops).at(-1) as BuildTree);
