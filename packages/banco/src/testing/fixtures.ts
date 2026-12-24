// Datos FICTICIOS para los tests del Banco (slugs y fuentes de ejemplo). No se exporta desde `index.ts`.
import { type BuildTree, type CatalogSnapshot, CatalogSnapshotSchema } from '@taller6mm/compat';
import type { EvaluationReport, Evaluator, NodeEvaluation } from '../evaluator.ts';

export const EPOCH = 'aaaaaaaaaaaaaaaa';
export const OTHER_EPOCH = 'bbbbbbbbbbbbbbbb';

const hecho = {
  isDemo: true,
  sourceKind: 'fabricante' as const,
  sources: ['https://fabricante.example/ficha/ejemplo'],
  checkedOn: '2026-12-20',
  confidence: 'medium' as const,
};
const preview3d = (level: 'T1' | 'T2') => ({
  kind: 'preview' as const,
  level,
  license: 'cc-by' as const,
  attribution: 'Autor Ficticio, CC BY 4.0',
  derivation: 'Escalado y ejes',
});
const part = (slug: string, view3d: unknown, role: 'offers' | 'requires') => ({
  slug,
  name: `Pieza ${slug}`,
  kind: 'part' as const,
  familySlug: null,
  level: 'T0' as const,
  fidelity: 'ilustrativa' as const,
  view2d: { kind: 'esquematica' as const, level: 'T0' as const },
  view3d,
  isDemo: true,
  interfaces: [{ interfaceSlug: 'picatinny-ejemplo', role }],
});

export function makeSnapshot(
  mutate?: (s: Record<string, unknown> & { parts: unknown[]; replicas: unknown[] }) => void,
): CatalogSnapshot {
  const body: Record<string, unknown> & { parts: unknown[]; replicas: unknown[] } = {
    schemaVersion: 1,
    catalogEpoch: EPOCH,
    platform: {
      slug: 'm4-ejemplo',
      name: 'M4 de ejemplo',
      mechanisms: ['AEG'],
      isDemo: true,
      source: null,
    },
    replicas: [
      {
        slug: 'marca-m4-ejemplo',
        name: 'Marca M4 ejemplo',
        brand: 'Marca',
        mechanism: 'AEG',
        level: 'T0',
        fidelity: 'ilustrativa',
        view2d: { kind: 'esquematica', level: 'T0' },
        view3d: preview3d('T2'),
        isDemo: true,
        source: null,
      },
    ],
    parts: [
      part('guardamanos-ejemplo', preview3d('T2'), 'offers'),
      part('optica-ejemplo', { kind: 'ninguna' }, 'requires'),
      part('linterna-ejemplo', preview3d('T1'), 'requires'),
      part('adaptador-ejemplo', preview3d('T2'), 'offers'),
    ],
    interfaces: [
      { slug: 'picatinny-ejemplo', name: 'Picatinny (ejemplo)', kind: 'rail', status: 'pending', source: null },
    ],
    dimensions: [],
    slots: [
      {
        owner: { type: 'platform', slug: 'm4-ejemplo' },
        slotKey: 'handguard',
        acceptsInterface: 'picatinny-ejemplo',
        cardinality: 'one',
        required: true,
        position: null,
        positionStatus: 'ilustrativa',
        ...hecho,
      },
      {
        owner: { type: 'part', slug: 'guardamanos-ejemplo' },
        slotKey: 'rail.top',
        acceptsInterface: 'picatinny-ejemplo',
        cardinality: 'many',
        required: false,
        position: null,
        positionStatus: 'ilustrativa',
        ...hecho,
      },
      {
        owner: { type: 'part', slug: 'adaptador-ejemplo' },
        slotKey: 'adapted',
        acceptsInterface: 'picatinny-ejemplo',
        cardinality: 'one',
        required: false,
        position: null,
        positionStatus: 'ilustrativa',
        ...hecho,
      },
    ],
    mounts: [],
    adapters: [],
    overrides: [],
  };
  mutate?.(body);
  return CatalogSnapshotSchema.parse(body);
}

/** Id de 26 caracteres válido para tests (`n` entre 0 y 9999). */
export const nid = (n: number) => `01TEST${String(n).padStart(20, '0')}`.replace(/[^0-9A-Z]/g, '0');

export function makeBuild(nodes: BuildTree['nodes'] = []): BuildTree {
  return {
    schemaVersion: 1,
    catalogEpoch: EPOCH,
    root: { platformSlug: 'm4-ejemplo', replicaSlug: 'marca-m4-ejemplo' },
    nodes,
  };
}

/** Doble de pruebas del motor: veredicto fijo por pieza (por defecto `compatible`). Cuenta las llamadas. */
export function fakeEvaluator(verdicts: Record<string, NodeEvaluation['verdict']> = {}): Evaluator & { calls: number } {
  const fn = ((snapshot, build): EvaluationReport => {
    fn.calls += 1;
    const nodes: NodeEvaluation[] = build.nodes.map((n) => ({
      nodeId: n.id,
      partSlug: n.partSlug,
      verdict: verdicts[n.partSlug] ?? 'compatible',
      reason: `Motivo de ${n.partSlug}`,
      confidence: 'medium',
      source: {
        kind: 'fabricante',
        sources: ['https://fabricante.example/ficha/ejemplo'],
        checkedOn: '2026-12-20',
        isDemo: true,
      },
    }));
    const order = [
      'compatible',
      'compatible_con_adaptador',
      'requiere_modificacion',
      'desconocido',
      'incompatible',
    ] as const;
    const worst = nodes.reduce<(typeof order)[number]>(
      (w, n) => (order.indexOf(n.verdict) > order.indexOf(w) ? n.verdict : w),
      'compatible',
    );
    return {
      catalogEpoch: build.catalogEpoch,
      epochMatches: build.catalogEpoch === snapshot.catalogEpoch,
      verdict: nodes.length === 0 ? 'sin_piezas' : worst,
      nodes,
      emptyRequiredSlots: [],
    };
  }) as Evaluator & { calls: number };
  fn.calls = 0;
  return fn;
}
