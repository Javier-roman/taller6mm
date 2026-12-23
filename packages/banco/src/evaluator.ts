// El Banco no depende del motor: recibe un `Evaluator` inyectado `(snapshot, build) => EvaluationReport`. Los tipos de aquí son
// un SUBCONJUNTO ESTRUCTURAL del informe del motor v1 (`packages/compat/src/engine`, rebanada B2): el informe real es asignable
// a `EvaluationReport` sin adaptadores. Cuando B2 esté fusionado, `evaluar` se pasa tal cual.
import type { BuildTree, BuildVerdict, CatalogSnapshot, FactConfidence, Verdict } from '@taller6mm/compat';

export interface EvaluationSource {
  kind: string;
  sources: readonly string[];
  checkedOn: string | null;
  isDemo: boolean;
}

export interface NodeEvaluation {
  nodeId: string;
  partSlug: string;
  verdict: Verdict;
  /** Lenguaje claro, texto plano: quien lo pinta lo escapa. */
  reason: string;
  confidence: FactConfidence | null;
  source: EvaluationSource | null;
  /** Algún hecho de la cadena es de ejemplo, aunque el más débil (`source`) no lo sea. */
  demo?: boolean;
  /** Adaptadores propuestos (piezas en orden). */
  adapters?: readonly { parts: readonly { partSlug: string; name: string }[] }[];
}

export interface EmptyRequiredSlotInfo {
  /** `root` = la réplica; si no, el id del nodo cuya pieza aporta la ranura. */
  ownerNodeId: string;
  slotKey: string;
  label: string;
}

export interface EvaluationReport {
  engineVersion?: string;
  catalogEpoch: string;
  /** `false` = el build se hizo con otro catálogo. */
  epochMatches: boolean;
  /** Peor de los nodos; `sin_piezas` si no hay ninguno (nada que comprobar). */
  verdict: BuildVerdict;
  nodes: readonly NodeEvaluation[];
  emptyRequiredSlots: readonly EmptyRequiredSlotInfo[];
}

export type Evaluator = (snapshot: CatalogSnapshot, build: BuildTree) => EvaluationReport;

/**
 * Evaluador de reserva MIENTRAS el motor no esté conectado: todo es `desconocido`, con ese motivo. Nunca finge compatibilidad
 * (principio 2: lo desconocido es desconocido). No es un doble de pruebas: es el comportamiento honesto sin motor.
 */
export const unknownEvaluator: Evaluator = (snapshot, build) => ({
  catalogEpoch: build.catalogEpoch,
  epochMatches: build.catalogEpoch === snapshot.catalogEpoch,
  // Igual que el motor: vacío es `sin_piezas` solo si la réplica está en el catálogo.
  verdict:
    build.nodes.length === 0 &&
    build.root.platformSlug === snapshot.platform.slug &&
    snapshot.replicas.some((r) => r.slug === build.root.replicaSlug)
      ? 'sin_piezas'
      : 'desconocido',
  nodes: build.nodes.map((n) => ({
    nodeId: n.id,
    partSlug: n.partSlug,
    verdict: 'desconocido' as const,
    reason: 'El motor de compatibilidad todavía no está conectado: no sé si esta pieza encaja.',
    confidence: null,
    source: null,
  })),
  emptyRequiredSlots: [],
});
