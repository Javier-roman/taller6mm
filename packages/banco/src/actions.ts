// Acciones del build y su reductor PURO (docs/03 §4). El reductor solo garantiza la ESTRUCTURA del árbol (ids únicos,
// padre antes que hijo, sin ciclos, tope de nodos); si una pieza encaja o no lo decide el motor de compatibilidad,
// nunca el reductor: así el usuario puede montar «mal» y ver el motivo, en vez de que la interfaz se lo impida a ciegas.
import {
  type BuildNode,
  type BuildTree,
  MAX_BUILD_NODES,
  SlotKeySchema,
  SlugSchema,
  UlidSchema,
} from '@taller6mm/compat';
import * as z from 'zod/mini';

/** El estado del Banco ES el árbol del contrato (`schemaVersion`, `catalogEpoch`, `root`, `nodes`). */
export type BuildState = BuildTree;

const Parent = z.union([z.literal('root'), UlidSchema]);
const Rail = z.int().check(z.minimum(0), z.maximum(999));

export const BuildActionSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('add-part'),
    nodeId: UlidSchema,
    parentId: Parent,
    slotKey: SlotKeySchema,
    partSlug: SlugSchema,
    railSlotIndex: z.optional(Rail),
  }),
  /** Quita la pieza y todo lo que cuelga de ella. */
  z.strictObject({ type: z.literal('remove-part'), nodeId: UlidSchema }),
  /** Cambia de ranura, de padre o de posición en el raíl (`null` = sin posición). */
  z.strictObject({
    type: z.literal('move-part'),
    nodeId: UlidSchema,
    parentId: z.optional(Parent),
    slotKey: z.optional(SlotKeySchema),
    railSlotIndex: z.optional(z.nullable(Rail)),
  }),
  /** Otra plataforma vacía el árbol (sus piezas no tienen por qué encajar); otra réplica de la misma lo conserva. */
  z.strictObject({
    type: z.literal('change-platform'),
    platformSlug: SlugSchema,
    replicaSlug: SlugSchema,
  }),
  z.strictObject({ type: z.literal('set-owned'), nodeId: UlidSchema, owned: z.boolean() }),
  /**
   * Acepta un adaptador propuesto: mete 1 o 2 piezas entre la ranura y la pieza objetivo. `adapters[i].slotKey` es la ranura
   * que ocupa en su padre (el primero, la que ocupaba el objetivo; el resto, una ranura del adaptador anterior) y
   * `targetSlotKey`, la del último adaptador donde pasa a montarse el objetivo. La posición en el raíl pasa al primero.
   */
  z.strictObject({
    type: z.literal('accept-adapter'),
    targetNodeId: UlidSchema,
    adapters: z
      .array(z.strictObject({ nodeId: UlidSchema, partSlug: SlugSchema, slotKey: SlotKeySchema }))
      .check(z.minLength(1), z.maxLength(2)),
    targetSlotKey: SlotKeySchema,
  }),
]);
export type BuildAction = z.infer<typeof BuildActionSchema>;

export type ReduceError =
  | 'accion-invalida'
  | 'nodo-repetido'
  | 'padre-inexistente'
  | 'nodo-inexistente'
  | 'limite-de-nodos'
  | 'ciclo'
  | 'ranura-no-coincide'
  | 'pieza-desconocida';

export type ReduceResult = { ok: true; state: BuildState } | { ok: false; error: ReduceError };

export interface ReduceOptions {
  /** Si se da, solo se montan piezas de este conjunto: el Banco nunca inventa piezas que el catálogo no tiene. */
  knownParts?: ReadonlySet<string>;
}

const fail = (error: ReduceError): ReduceResult => ({ ok: false, error });
const done = (state: BuildState): ReduceResult => ({ ok: true, state });

/** Reordena (estable) para que cada padre vaya antes que sus hijos; `null` si hay un ciclo o un padre ausente. */
function orderParentsFirst(nodes: readonly BuildNode[]): BuildNode[] | null {
  const placed = new Set<string>();
  const out: BuildNode[] = [];
  let pending = [...nodes];
  while (pending.length > 0) {
    const next: BuildNode[] = [];
    for (const n of pending) {
      if (n.parentId === 'root' || placed.has(n.parentId)) {
        out.push(n);
        placed.add(n.id);
      } else next.push(n);
    }
    if (next.length === pending.length) return null;
    pending = next;
  }
  return out;
}

function descendantsOf(nodes: readonly BuildNode[], id: string): Set<string> {
  const out = new Set<string>([id]);
  // Los hijos van siempre detrás del padre: una pasada basta.
  for (const n of nodes) if (n.parentId !== 'root' && out.has(n.parentId)) out.add(n.id);
  return out;
}

function withPlacement(node: BuildNode, railSlotIndex: number | null): BuildNode {
  const { placement, ...rest } = node;
  const flipped = placement?.flipped;
  const next: NonNullable<BuildNode['placement']> = {};
  if (railSlotIndex !== null) next.railSlotIndex = railSlotIndex;
  if (flipped !== undefined) next.flipped = flipped;
  return Object.keys(next).length > 0 ? { ...rest, placement: next } : rest;
}

/**
 * Aplica una acción. No lanza y no muta: devuelve el estado nuevo, o el MISMO objeto si no cambia nada (así el historial no
 * apunta pasos vacíos), o el motivo del rechazo. La acción se valida aquí aunque venga de nuestra propia interfaz.
 */
export function applyAction(state: BuildState, input: unknown, options: ReduceOptions = {}): ReduceResult {
  const parsed = BuildActionSchema.safeParse(input);
  if (!parsed.success) return fail('accion-invalida');
  const a = parsed.data;
  const nodes = state.nodes;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const known = options.knownParts;

  switch (a.type) {
    case 'add-part': {
      if (known && !known.has(a.partSlug)) return fail('pieza-desconocida');
      if (byId.has(a.nodeId)) return fail('nodo-repetido');
      if (a.parentId !== 'root' && !byId.has(a.parentId)) return fail('padre-inexistente');
      if (nodes.length >= MAX_BUILD_NODES) return fail('limite-de-nodos');
      const node: BuildNode = {
        id: a.nodeId,
        parentId: a.parentId,
        slotKey: a.slotKey,
        partSlug: a.partSlug,
        ...(a.railSlotIndex !== undefined ? { placement: { railSlotIndex: a.railSlotIndex } } : {}),
      };
      return done({ ...state, nodes: [...nodes, node] });
    }
    case 'remove-part': {
      if (!byId.has(a.nodeId)) return fail('nodo-inexistente');
      const gone = descendantsOf(nodes, a.nodeId);
      return done({ ...state, nodes: nodes.filter((n) => !gone.has(n.id)) });
    }
    case 'move-part': {
      const node = byId.get(a.nodeId);
      if (!node) return fail('nodo-inexistente');
      const parentId = a.parentId ?? node.parentId;
      if (parentId !== 'root' && !byId.has(parentId)) return fail('padre-inexistente');
      if (parentId !== 'root' && descendantsOf(nodes, a.nodeId).has(parentId)) return fail('ciclo');
      let moved: BuildNode = { ...node, parentId, slotKey: a.slotKey ?? node.slotKey };
      if (a.railSlotIndex !== undefined) moved = withPlacement(moved, a.railSlotIndex);
      if (JSON.stringify(moved) === JSON.stringify(node)) return done(state);
      const ordered = orderParentsFirst(nodes.map((n) => (n.id === a.nodeId ? moved : n)));
      return ordered ? done({ ...state, nodes: ordered }) : fail('ciclo');
    }
    case 'change-platform': {
      const samePlatform = state.root.platformSlug === a.platformSlug;
      if (samePlatform && state.root.replicaSlug === a.replicaSlug) return done(state);
      return done({
        ...state,
        root: { platformSlug: a.platformSlug, replicaSlug: a.replicaSlug },
        nodes: samePlatform ? nodes : [],
      });
    }
    case 'set-owned': {
      const node = byId.get(a.nodeId);
      if (!node) return fail('nodo-inexistente');
      if ((node.owned ?? false) === a.owned) return done(state);
      const { owned: _antes, ...rest } = node;
      const updated: BuildNode = a.owned ? { ...rest, owned: true } : rest;
      return done({ ...state, nodes: nodes.map((n) => (n.id === a.nodeId ? updated : n)) });
    }
    case 'accept-adapter': {
      const target = byId.get(a.targetNodeId);
      if (!target) return fail('nodo-inexistente');
      const first = a.adapters[0];
      if (!first || first.slotKey !== target.slotKey) return fail('ranura-no-coincide');
      if (known && a.adapters.some((x) => !known.has(x.partSlug))) return fail('pieza-desconocida');
      const ids = new Set<string>();
      for (const x of a.adapters) {
        if (byId.has(x.nodeId) || ids.has(x.nodeId)) return fail('nodo-repetido');
        ids.add(x.nodeId);
      }
      if (nodes.length + a.adapters.length > MAX_BUILD_NODES) return fail('limite-de-nodos');
      const chain: BuildNode[] = a.adapters.map((x, i) => {
        const base: BuildNode = {
          id: x.nodeId,
          parentId: i === 0 ? target.parentId : (a.adapters[i - 1]?.nodeId ?? target.parentId),
          slotKey: x.slotKey,
          partSlug: x.partSlug,
        };
        return i === 0 && target.placement?.railSlotIndex !== undefined
          ? { ...base, placement: { railSlotIndex: target.placement.railSlotIndex } }
          : base;
      });
      const last = chain[chain.length - 1];
      if (!last) return fail('accion-invalida');
      const retargeted = withPlacement({ ...target, parentId: last.id, slotKey: a.targetSlotKey }, null);
      const at = nodes.findIndex((n) => n.id === target.id);
      const next = [...nodes.slice(0, at), ...chain, retargeted, ...nodes.slice(at + 1)];
      const ordered = orderParentsFirst(next);
      return ordered ? done({ ...state, nodes: ordered }) : fail('ciclo');
    }
  }
}

/** Aplica una lista de acciones en orden, todo o nada: si una falla, devuelve su error y el estado de partida no cambia. */
export function applyActions(state: BuildState, inputs: readonly unknown[], options: ReduceOptions = {}): ReduceResult {
  let actual = state;
  for (const input of inputs) {
    const r = applyAction(actual, input, options);
    if (!r.ok) return r;
    actual = r.state;
  }
  return done(actual);
}

/** Build vacío de una réplica (primer estado de una sesión). */
export function emptyBuild(catalogEpoch: string, platformSlug: string, replicaSlug: string): BuildState {
  return { schemaVersion: 1, catalogEpoch, root: { platformSlug, replicaSlug }, nodes: [] };
}
