// Selectores derivados del build, el catálogo y el informe del motor. Puros y sin estado: los usa el almacén y los tests.
import type { BuildTree, CatalogSnapshot } from '@taller6mm/compat';
import type { EmptyRequiredSlotInfo, EvaluationReport, NodeEvaluation } from './evaluator.ts';

// --- ranuras --------------------------------------------------------------------------------------------------------

export interface SlotView {
  /** `root` = la réplica; si no, el id del nodo cuya pieza aporta la ranura. */
  ownerNodeId: string;
  slotKey: string;
  acceptsInterface: string;
  cardinality: 'one' | 'many';
  required: boolean;
  /** Nodos montados ahora mismo en esta ranura. */
  occupants: string[];
  /** ¿Se puede montar otra pieza? `one` ocupada = no; `many` = siempre. */
  free: boolean;
  isDemo: boolean;
}

/** Ranuras de la plataforma y de cada pieza montada (ranuras dinámicas, docs/03 §3.2), con su ocupación. */
export function availableSlots(snapshot: CatalogSnapshot, build: BuildTree): SlotView[] {
  const owners: { id: string; type: 'platform' | 'part'; slug: string }[] = [
    { id: 'root', type: 'platform', slug: build.root.platformSlug },
    ...build.nodes.map((n) => ({ id: n.id, type: 'part' as const, slug: n.partSlug })),
  ];
  const out: SlotView[] = [];
  // Ámbito de réplica: igual que el motor, la ranura de ESTA réplica sustituye a la de plataforma de la misma clave y las de otras
  // réplicas no existen aquí. Si no, la interfaz ofrecería ranuras que el motor no reconoce.
  const { replicaSlug } = build.root;
  const scoped = new Set(snapshot.slots.filter((s) => s.replicaSlug === replicaSlug).map((s) => s.slotKey));
  for (const o of owners) {
    for (const s of snapshot.slots) {
      if (s.owner.type !== o.type || s.owner.slug !== o.slug) continue;
      if (o.type === 'platform' && s.replicaSlug !== (scoped.has(s.slotKey) ? replicaSlug : undefined)) continue;
      const occupants = build.nodes.filter((n) => n.parentId === o.id && n.slotKey === s.slotKey).map((n) => n.id);
      out.push({
        ownerNodeId: o.id,
        slotKey: s.slotKey,
        acceptsInterface: s.acceptsInterface,
        cardinality: s.cardinality,
        required: s.required,
        occupants,
        free: s.cardinality === 'many' || occupants.length === 0,
        isDemo: s.isDemo,
      });
    }
  }
  return out;
}

// --- avisos ----------------------------------------------------------------------------------------------------------

export interface BuildNotices {
  /** El build se hizo con otro catálogo que el actual. */
  epochOutdated: boolean;
  incompatibles: NodeEvaluation[];
  needModification: NodeEvaluation[];
  withAdapter: NodeEvaluation[];
  /** Los «no sé»: cada uno con SU motivo (principio 3). */
  unknown: NodeEvaluation[];
  emptyRequiredSlots: EmptyRequiredSlotInfo[];
}

export function noticesOf(report: EvaluationReport): BuildNotices {
  const by = (v: NodeEvaluation['verdict']) => report.nodes.filter((n) => n.verdict === v);
  return {
    epochOutdated: !report.epochMatches,
    incompatibles: by('incompatible'),
    needModification: by('requiere_modificacion'),
    withAdapter: by('compatible_con_adaptador'),
    unknown: by('desconocido'),
    emptyRequiredSlots: [...report.emptyRequiredSlots],
  };
}

/** Piezas que no encajan (`incompatible`). */
export const incompatibleParts = (report: EvaluationReport): NodeEvaluation[] =>
  report.nodes.filter((n) => n.verdict === 'incompatible');

/** Motivos del aviso «no sé»: uno por pieza desconocida, en el orden del build. */
export const unknownReasons = (report: EvaluationReport): { nodeId: string; partSlug: string; reason: string }[] =>
  report.nodes
    .filter((n) => n.verdict === 'desconocido')
    .map(({ nodeId, partSlug, reason }) => ({ nodeId, partSlug, reason }));

// --- vistas 2D / 3D por disponibilidad (ADR-0016) -----------------------------------------------------------

export type FidelityLevel = 'T0' | 'T1' | 'T2' | 'T3';
export type ViewMode = '2d' | '3d';
const RANK: Record<FidelityLevel, number> = { T0: 0, T1: 1, T2: 2, T3: 3 };

/** Etiqueta visible de un nivel (ADR-0011 §4): la misma regla que el contrato. */
export const fidelityLabelOf = (l: FidelityLevel): 'ilustrativa' | 'aproximada' | 'verificada' =>
  l === 'T0' ? 'ilustrativa' : l === 'T3' ? 'verificada' : 'aproximada';

export interface MissingPiece {
  /** `null` si la pieza ya no está en el catálogo. */
  partSlug: string | null;
  name: string;
  /** `null` = la propia réplica. */
  nodeId: string | null;
  reason: 'sin-3d' | 'retirada';
}

export interface ViewAvailability {
  view: ViewMode;
  available: boolean;
  /** Peor nivel entre lo que se vería (las piezas que no se pueden mostrar no cuentan, pero constan en `missing`). */
  level: FidelityLevel | null;
  label: 'ilustrativa' | 'aproximada' | 'verificada' | null;
  missing: MissingPiece[];
  /** Algún activo es de `preview`: solo enseñanza privada, nunca producción (ADR-0016 §3). */
  onlyPreview: boolean;
  /** Atribuciones exactas que exigen las licencias de los activos de ESTA vista (se muestran siempre). */
  credits: string[];
}

export interface ViewsAvailable {
  '2d': ViewAvailability;
  '3d': ViewAvailability;
  /** Siempre 2D: «2D con profundidad por defecto» (docs/03 §8.1); el 3D lo elige el usuario cuando está disponible. */
  default: ViewMode;
}

interface Asset {
  level: FidelityLevel;
  attribution: string | null;
  preview: boolean;
}

/**
 * Qué vistas puede ofrecer este build (ADR-0016 §1-2). Nunca se mezclan 2D y 3D: cada vista se juzga ENTERA.
 *   - 2D: siempre que existan la réplica y las piezas en el catálogo (la esquemática propia es T0).
 *   - 3D: solo si la réplica Y TODAS las piezas tienen modelo (`preview` o `publica`); si falta alguna, no está disponible y
 *     `missing` dice cuáles. Una pieza sin 3D nunca se «aproxima» con otro modelo.
 */
export function vistasDisponibles(snapshot: CatalogSnapshot, build: BuildTree): ViewsAvailable {
  const replica = snapshot.replicas.find((r) => r.slug === build.root.replicaSlug);
  const partBySlug = new Map(snapshot.parts.map((p) => [p.slug, p]));

  type Item = {
    nodeId: string | null;
    partSlug: string | null;
    name: string;
    found: boolean;
    v2: Asset | null;
    v3: Asset | null;
  };
  const asset2d = (v: { kind: string; level: FidelityLevel; attribution?: string | null }): Asset => ({
    level: v.level,
    attribution: 'attribution' in v ? (v.attribution ?? null) : null,
    preview: false,
  });
  const items: Item[] = [];
  if (replica) {
    items.push({
      nodeId: null,
      partSlug: null,
      name: replica.name,
      found: true,
      v2: asset2d(replica.view2d),
      v3:
        replica.view3d.kind === 'ninguna'
          ? null
          : {
              level: replica.view3d.level,
              attribution: replica.view3d.attribution,
              preview: replica.view3d.kind === 'preview',
            },
    });
  } else {
    items.push({ nodeId: null, partSlug: null, name: build.root.replicaSlug, found: false, v2: null, v3: null });
  }
  for (const n of build.nodes) {
    const p = partBySlug.get(n.partSlug);
    if (!p) {
      items.push({ nodeId: n.id, partSlug: n.partSlug, name: n.partSlug, found: false, v2: null, v3: null });
      continue;
    }
    items.push({
      nodeId: n.id,
      partSlug: p.slug,
      name: p.name,
      found: true,
      v2: asset2d(p.view2d),
      v3:
        p.view3d.kind === 'ninguna'
          ? null
          : { level: p.view3d.level, attribution: p.view3d.attribution, preview: p.view3d.kind === 'preview' },
    });
  }

  const summarize = (view: ViewMode): ViewAvailability => {
    const pick = (i: Item) => (view === '2d' ? i.v2 : i.v3);
    const missing: MissingPiece[] = items
      .filter((i) => pick(i) === null)
      .map((i) => ({
        partSlug: i.partSlug,
        name: i.name,
        nodeId: i.nodeId,
        reason: i.found ? ('sin-3d' as const) : ('retirada' as const),
      }));
    const shown = items.map(pick).filter((a): a is Asset => a !== null);
    const worst = shown.reduce<FidelityLevel | null>(
      (w, a) => (w === null || RANK[a.level] < RANK[w] ? a.level : w),
      null,
    );
    const available = missing.length === 0 && shown.length > 0;
    const credits = [...new Set(shown.map((a) => a.attribution).filter((x): x is string => x !== null))].sort();
    return {
      view,
      available,
      level: available ? worst : null,
      label: available && worst ? fidelityLabelOf(worst) : null,
      missing,
      onlyPreview: shown.some((a) => a.preview),
      credits,
    };
  };

  return { '2d': summarize('2d'), '3d': summarize('3d'), default: '2d' };
}
