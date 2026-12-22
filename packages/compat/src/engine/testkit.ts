// Constructores de snapshots y builds para los tests del motor y los builds de oro: rellenan lo que al motor no le importa
// (vistas, niveles) para que cada caso solo declare los hechos que cita. NO es código de producción.
import type { BuildTree } from '../contract/build-tree.ts';
import type { CatalogSnapshot } from '../contract/catalog-snapshot.ts';
import { CatalogSnapshotSchema } from '../contract/catalog-snapshot.ts';

export type Conf = 'high' | 'medium' | 'low';
export interface TFact {
  url?: string;
  conf?: Conf;
  kind?: 'estandar' | 'fabricante' | 'manual';
  on?: string;
  demo?: boolean;
}
export interface TIface {
  slug: string;
  name?: string;
  kind?: string | null;
  /** Con fuente → `verified`. Sin ella → `pending`. */
  src?: { url: string; conf?: Conf; on?: string } | null;
  status?: 'verified' | 'pending' | 'proposed';
}
export interface TSpec {
  platform?: string;
  replicas?: { slug: string; name?: string }[];
  parts?: { slug: string; name?: string }[];
  interfaces?: TIface[];
  slots?: ({
    owner: string;
    key: string;
    accepts: string;
    replica?: string;
    card?: 'one' | 'many';
    required?: boolean;
  } & TFact)[];
  mounts?: ({ part: string; cls: string; requires: string; footprint?: number | null } & TFact)[];
  adapters?: ({ part: string; from: string; to: string } & TFact)[];
  overrides?: ({
    part: string;
    target: 'platform' | 'replica' | 'part';
    slug: string;
    slotKey?: string | null;
    verdict: CatalogSnapshot['overrides'][number]['verdict'];
    reason: string;
  } & TFact)[];
  equivalences?: ({ slotInterface: string; partInterface: string } & TFact)[];
  exclusions?: ({ slotInterface: string; partInterface: string } & TFact)[];
  dimensions?: {
    type: 'part' | 'replica' | 'platform' | 'interface';
    slug: string;
    key: string;
    value?: number | null;
    min?: number | null;
    max?: number | null;
    pending?: boolean;
    conf?: Conf;
    url?: string;
  }[];
}

const fact = (f: TFact) => ({
  isDemo: f.demo ?? false,
  sourceKind: f.kind ?? 'fabricante',
  sources: [f.url ?? 'https://fabricante.example/ficha'],
  checkedOn: f.on ?? '2026-12-21',
  confidence: f.conf ?? 'high',
});
const view = {
  level: 'T0' as const,
  fidelity: 'ilustrativa' as const,
  view2d: { kind: 'esquematica' as const, level: 'T0' as const },
  view3d: { kind: 'ninguna' as const },
};

export function makeSnapshot(spec: TSpec): CatalogSnapshot {
  const platform = spec.platform ?? 'plataforma';
  const snap: CatalogSnapshot = {
    schemaVersion: 1,
    catalogEpoch: '0123456789abcdef',
    platform: { slug: platform, name: platform, mechanisms: ['AEG'], isDemo: false, source: null },
    replicas: (spec.replicas ?? [{ slug: 'replica' }]).map((r) => ({
      slug: r.slug,
      name: r.name ?? r.slug,
      brand: null,
      mechanism: null,
      ...view,
      isDemo: false,
      source: null,
    })),
    parts: (spec.parts ?? []).map((p) => ({
      slug: p.slug,
      name: p.name ?? p.slug,
      kind: 'accessory' as const,
      familySlug: null,
      ...view,
      isDemo: false,
      interfaces: [],
    })),
    interfaces: (spec.interfaces ?? []).map((i) => ({
      slug: i.slug,
      name: i.name ?? i.slug,
      kind: i.kind ?? null,
      status: i.status ?? (i.src ? ('verified' as const) : ('pending' as const)),
      source: i.src ? { url: i.src.url, checkedOn: i.src.on ?? '2026-12-21', confidence: i.src.conf ?? 'high' } : null,
    })),
    dimensions: (spec.dimensions ?? []).map((d) => ({
      subjectType: d.type,
      subjectSlug: d.slug,
      key: d.key,
      value: d.pending ? null : (d.value ?? null),
      min: d.pending ? null : (d.min ?? null),
      max: d.pending ? null : (d.max ?? null),
      unit: 'mm' as const,
      status: d.pending ? ('pending' as const) : ('cited' as const),
      sources: d.pending ? [] : [d.url ?? 'https://fabricante.example/ficha'],
      confidence: d.pending ? null : (d.conf ?? 'high'),
      checkedOn: d.pending ? null : '2026-12-21',
    })),
    slots: (spec.slots ?? []).map((s) => ({
      owner:
        s.owner === platform ? { type: 'platform' as const, slug: s.owner } : { type: 'part' as const, slug: s.owner },
      ...(s.replica ? { replicaSlug: s.replica } : {}),
      slotKey: s.key,
      acceptsInterface: s.accepts,
      cardinality: s.card ?? ('many' as const),
      required: s.required ?? false,
      position: null,
      positionStatus: 'ilustrativa' as const,
      ...fact(s),
    })),
    mounts: (spec.mounts ?? []).map((m) => ({
      partSlug: m.part,
      slotClass: m.cls,
      requiresInterface: m.requires,
      railFootprintSlots: m.footprint ?? null,
      ...fact(m),
    })),
    adapters: (spec.adapters ?? []).map((a) => ({
      fromInterface: a.from,
      toInterface: a.to,
      partSlug: a.part,
      ...fact(a),
    })),
    overrides: (spec.overrides ?? []).map((o) => ({
      partSlug: o.part,
      target: { type: o.target, slug: o.slug },
      slotKey: o.slotKey ?? null,
      verdict: o.verdict,
      reason: o.reason,
      ...fact(o),
    })),
    ...(spec.exclusions
      ? {
          interfaceExclusions: spec.exclusions.map((e) => ({
            slotInterface: e.slotInterface,
            partInterface: e.partInterface,
            ...fact(e),
          })),
        }
      : {}),
    ...(spec.equivalences
      ? {
          interfaceEquivalences: spec.equivalences.map((e) => ({
            slotInterface: e.slotInterface,
            partInterface: e.partInterface,
            ...fact(e),
          })),
        }
      : {}),
  };
  return snap;
}

/** Como `makeSnapshot` pero comprueba que cumple el contrato (los casos de oro lo exigen). */
export function makeValidSnapshot(spec: TSpec): CatalogSnapshot {
  return CatalogSnapshotSchema.parse(makeSnapshot(spec));
}

const ID = (n: number): string => `01JFZ${String(n).padStart(21, '0')}`;
export interface TNode {
  n: number;
  parent?: number | 'root';
  slot: string;
  part: string;
  idx?: number;
}
export function makeBuild(nodes: TNode[], root: { platform?: string; replica?: string } = {}): BuildTree {
  return {
    schemaVersion: 1,
    catalogEpoch: '0123456789abcdef',
    root: { platformSlug: root.platform ?? 'plataforma', replicaSlug: root.replica ?? 'replica' },
    nodes: nodes.map((x) => ({
      id: ID(x.n),
      parentId: x.parent === undefined || x.parent === 'root' ? 'root' : ID(x.parent),
      slotKey: x.slot,
      partSlug: x.part,
      ...(x.idx !== undefined ? { placement: { railSlotIndex: x.idx } } : {}),
    })),
  };
}
export const nodeId = ID;
