// Tipos del informe del motor v1 (docs/banco/motor.md). El informe es TS puro y serializable: sin funciones ni Map, para que
// viaje por postMessage/JSON y para que «la ida y vuelta conserve el veredicto» sea una propiedad comprobable.
import type { FactConfidence } from '../contract/common.ts';
import type { BuildVerdict, Verdict } from '../verdict.ts';

/** Versión del motor. Sube con cualquier cambio de reglas: invalida builds de oro y veredictos guardados (plan, riesgo 3). */
export const ENGINE_VERSION = '1.1.0' as const;

/** Qué tipo de hecho respalda un eslabón de la cadena. */
export type FactKind =
  | 'slot'
  | 'mount'
  | 'adapter'
  | 'override'
  | 'equivalence'
  | 'exclusion'
  | 'interface'
  | 'dimension';

/**
 * Un hecho usado por un veredicto. `sources` está vacío solo en una interfaz sin fuente primaria (la norma «pendiente»):
 * ese hecho no sostiene el veredicto, solo le baja la confianza.
 */
export interface Evidence {
  fact: FactKind;
  /** Tipo de fuente: `estandar`/`fabricante`/`manual` de las reglas curadas; `interfaz` y `cota` para esos hechos. */
  kind: 'estandar' | 'fabricante' | 'manual' | 'interfaz' | 'cota';
  /** Qué describe (slug de pieza, clave de ranura…): para depurar y para las pruebas, no para mostrar. */
  subject: string;
  sources: string[];
  checkedOn: string | null;
  confidence: FactConfidence;
  /** Regla de ejemplo: nunca se presenta como dato real. */
  isDemo: boolean;
}

/** Regla del motor que intervino (docs/03 §5.2). La 6 (comunidad) no existe en el v1. */
export type RuleId = 'interfaz' | 'geometria' | 'raíl' | 'ranura' | 'excepcion' | 'adaptador';

export interface AdapterProposal {
  /** Piezas a añadir, en orden (1 o 2 saltos). */
  parts: { partSlug: string; name: string }[];
  confidence: FactConfidence;
  /** El hecho más débil de la cadena. */
  source: Evidence;
  evidence: Evidence[];
}

export interface NewSlot {
  slotKey: string;
  /** Nombre de la interfaz que acepta (texto para mostrar, no el slug). */
  accepts: string;
  cardinality: 'one' | 'many';
  required: boolean;
}

export interface NodeReport {
  nodeId: string;
  partSlug: string;
  verdict: Verdict;
  /** Lenguaje claro, sin ids ni jerga (docs/02 §7.5). Texto plano: quien lo pinta lo escapa. */
  reason: string;
  /** `null` solo en `desconocido` sin ningún hecho usado. Nunca se fabrica. */
  confidence: FactConfidence | null;
  /** El hecho más débil de la cadena (`null` en las mismas condiciones que `confidence`). */
  source: Evidence | null;
  evidence: Evidence[];
  /** Adaptadores que resolverían la interfaz (también cuando otro eslabón empeora el veredicto). */
  adapters: AdapterProposal[];
  /** Ranuras nuevas que aporta esta pieza (ranuras dinámicas, docs/03 §3.2). */
  newSlots: NewSlot[];
  rules: RuleId[];
  /** Alguna regla usada es de ejemplo (`is_demo`). */
  demo: boolean;
}

export interface EmptyRequiredSlot {
  /** `root` = la réplica; si no, el id del nodo cuya pieza aporta la ranura. */
  ownerNodeId: string;
  slotKey: string;
  /** Texto para mostrar («el guardamanos»). */
  label: string;
}

export interface EvaluationReport {
  engineVersion: typeof ENGINE_VERSION;
  catalogEpoch: string;
  /** El build se hizo con otro catálogo: el motor evalúa contra el actual y lo avisa. */
  epochMatches: boolean;
  /**
   * Peor veredicto de los nodos. Un build vacío es `compatible` (no hay nada que objetar) SALVO que la réplica o la plataforma no
   * estén en el catálogo: entonces es `desconocido`.
   */
  verdict: BuildVerdict;
  nodes: NodeReport[];
  emptyRequiredSlots: EmptyRequiredSlot[];
}
