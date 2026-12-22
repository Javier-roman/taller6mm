// Índices del catálogo para evaluar sin recorrer listas. Se compila una vez por snapshot (`WeakMap`): el snapshot se trata
// como INMUTABLE (el contrato lo valida al recibirlo y nadie lo toca después). Todo orden es determinista, nunca el de
// inserción de un `Map`: el veredicto no puede depender de en qué orden llegaron los datos.
import type { CatalogSnapshot } from '../contract/catalog-snapshot.ts';
import { rankOf } from './evidence.ts';

export type Slot = CatalogSnapshot['slots'][number];
export type Mount = CatalogSnapshot['mounts'][number];
export type Adapter = CatalogSnapshot['adapters'][number];
export type Override = CatalogSnapshot['overrides'][number];
export type Dimension = CatalogSnapshot['dimensions'][number];
export type Part = CatalogSnapshot['parts'][number];
export type Iface = CatalogSnapshot['interfaces'][number];
export type Equivalence = NonNullable<CatalogSnapshot['interfaceEquivalences']>[number];

export interface Compiled {
  snapshot: CatalogSnapshot;
  parts: Map<string, Part>;
  interfaces: Map<string, Iface>;
  replicas: Map<string, CatalogSnapshot['replicas'][number]>;
  /** `platform|<slug>` o `part|<slug>` → clave de ranura → filas (varias = interfaces alternativas). */
  slots: Map<string, Map<string, Slot[]>>;
  mounts: Map<string, Mount[]>;
  /** Interfaz de origen → adaptadores, ordenados por (destino, pieza). */
  adaptersFrom: Map<string, Adapter[]>;
  equivalences: Map<string, Equivalence>;
  exclusions: Map<string, Equivalence>;
  overrides: Map<string, Override[]>;
  /** `<tipo>|<slug>` → cotas del sujeto. */
  dimensions: Map<string, Dimension[]>;
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

const cache = new WeakMap<CatalogSnapshot, Compiled>();

export function compile(snapshot: CatalogSnapshot): Compiled {
  const hit = cache.get(snapshot);
  if (hit) return hit;

  const slots = new Map<string, Map<string, Slot[]>>();
  for (const s of snapshot.slots) {
    const owner = `${s.owner.type}|${s.owner.slug}`;
    const byKey = slots.get(owner) ?? new Map<string, Slot[]>();
    slots.set(owner, byKey);
    push(byKey, s.slotKey, s);
  }
  for (const byKey of slots.values())
    for (const rows of byKey.values())
      rows.sort((a, b) => cmp(a.acceptsInterface, b.acceptsInterface) || cmp(a.replicaSlug ?? '', b.replicaSlug ?? ''));

  const mounts = new Map<string, Mount[]>();
  for (const m of snapshot.mounts) push(mounts, m.partSlug, m);
  for (const rows of mounts.values())
    rows.sort((a, b) => cmp(a.slotClass, b.slotClass) || cmp(a.requiresInterface, b.requiresInterface));

  const adaptersFrom = new Map<string, Adapter[]>();
  for (const a of snapshot.adapters) push(adaptersFrom, a.fromInterface, a);
  for (const rows of adaptersFrom.values())
    rows.sort((a, b) => cmp(a.toInterface, b.toInterface) || cmp(a.partSlug, b.partSlug));

  const equivalences = new Map<string, Equivalence>();
  for (const e of snapshot.interfaceEquivalences ?? []) {
    const key = `${e.slotInterface}|${e.partInterface}`;
    const prev = equivalences.get(key);
    // Dos hechos para el mismo par: se conserva el de menor confianza (el más prudente).
    if (!prev || rankOf(e.confidence) < rankOf(prev.confidence)) equivalences.set(key, e);
  }

  const exclusions = new Map<string, Equivalence>();
  for (const e of snapshot.interfaceExclusions ?? []) {
    const key = `${e.slotInterface}|${e.partInterface}`;
    const prev = exclusions.get(key);
    if (!prev || rankOf(e.confidence) < rankOf(prev.confidence)) exclusions.set(key, e);
  }

  const overrides = new Map<string, Override[]>();
  for (const o of snapshot.overrides) push(overrides, o.partSlug, o);
  for (const rows of overrides.values())
    rows.sort(
      (a, b) => cmp(a.target.type, b.target.type) || cmp(a.target.slug, b.target.slug) || cmp(a.reason, b.reason),
    );

  const dimensions = new Map<string, Dimension[]>();
  for (const d of snapshot.dimensions) push(dimensions, `${d.subjectType}|${d.subjectSlug}`, d);

  const compiled: Compiled = {
    snapshot,
    parts: new Map(snapshot.parts.map((p) => [p.slug, p])),
    interfaces: new Map(snapshot.interfaces.map((i) => [i.slug, i])),
    replicas: new Map(snapshot.replicas.map((r) => [r.slug, r])),
    slots,
    mounts,
    adaptersFrom,
    equivalences,
    exclusions,
    overrides,
    dimensions,
  };
  cache.set(snapshot, compiled);
  return compiled;
}
