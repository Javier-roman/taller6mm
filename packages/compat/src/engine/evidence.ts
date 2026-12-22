// Hechos → evidencias, y la regla de la confianza: es el MÍNIMO de las confianzas de los hechos usados, y la fuente del
// informe es la del hecho más débil (ADR-0016 §6). Nunca se promedia ni se sube: la etiqueta de la base no se convierte en número.
import type { FactConfidence } from '../contract/common.ts';
import type { Dimension, Iface } from './compile.ts';
import type { Evidence, FactKind } from './types.ts';

const RANK: Readonly<Record<FactConfidence, number>> = { low: 0, medium: 1, high: 2 };
export const rankOf = (c: FactConfidence): number => RANK[c];
export const minConfidence = (a: FactConfidence, b: FactConfidence): FactConfidence => (RANK[b] < RANK[a] ? b : a);

interface RuleFact {
  sourceKind: 'estandar' | 'fabricante' | 'manual';
  sources: readonly string[];
  checkedOn: string;
  confidence: FactConfidence;
  isDemo: boolean;
}

export function ruleEvidence(fact: FactKind, subject: string, f: RuleFact): Evidence {
  return {
    fact,
    kind: f.sourceKind,
    subject,
    sources: [...f.sources],
    checkedOn: f.checkedOn,
    confidence: f.confidence,
    isDemo: f.isDemo,
  };
}

/**
 * Una interfaz sin verificar (pendiente o propuesta) nunca da confianza alta; sin fuente se queda en `medium` y su evidencia no
 * lleva URL (solo rebaja: lo que sostiene el veredicto son las reglas con fuente).
 */
export function interfaceEvidence(iface: Iface): Evidence {
  const src = iface.source;
  // Solo una norma verificada y con fuente aporta su propia confianza. Cualquier otra se queda en `medium`, la tenga o no:
  // así añadir una fuente nunca baja la confianza (monotonía) y una norma pendiente nunca da confianza alta.
  const confidence: FactConfidence = iface.status === 'verified' && src ? src.confidence : 'medium';
  return {
    fact: 'interface',
    kind: 'interfaz',
    subject: iface.slug,
    sources: src ? [src.url] : [],
    checkedOn: src?.checkedOn ?? null,
    confidence,
    isDemo: false,
  };
}

/** Una cota solo es evidencia si es conocida y está citada (las pendientes no llegan aquí). */
export function dimensionEvidence(d: Dimension): Evidence {
  return {
    fact: 'dimension',
    kind: 'cota',
    subject: `${d.subjectType}:${d.subjectSlug}:${d.key}`,
    sources: [...d.sources],
    checkedOn: d.checkedOn,
    confidence: d.confidence ?? 'low',
    isDemo: false,
  };
}

/** El más débil; ante un empate, el primero (el orden de la cadena es fijo). */
export function weakest(evidence: readonly Evidence[]): Evidence | null {
  let w: Evidence | null = null;
  for (const e of evidence) if (w === null || RANK[e.confidence] < RANK[w.confidence]) w = e;
  return w;
}

export function dedupe(evidence: readonly Evidence[]): Evidence[] {
  const seen = new Map<string, number>();
  const out: Evidence[] = [];
  for (const e of evidence) {
    const key = `${e.fact}|${e.subject}|${e.sources.join(',')}`;
    const at = seen.get(key);
    if (at === undefined) {
      seen.set(key, out.length);
      out.push(e);
      continue;
    }
    // Dos hechos de la misma fuente (una pieza con dos montajes en su ficha): se queda el MÁS DÉBIL y la marca de ejemplo de
    // cualquiera; quedarse con el primero subía la confianza según el orden.
    const prev = out[at] as Evidence;
    const weak = RANK[e.confidence] < RANK[prev.confidence] ? e : prev;
    out[at] = { ...weak, isDemo: prev.isDemo || e.isDemo };
  }
  return out;
}

/**
 * La fuente que se enseña: el hecho más débil de entre los que tienen URL. Una norma sin fuente primaria no se puede
 * enlazar: baja la confianza (`minOf`) pero no es «la fuente» del informe; sigue visible en `evidence`.
 */
export const weakestSourced = (evidence: readonly Evidence[]): Evidence | null =>
  weakest(evidence.filter((e) => e.sources.length > 0));

export const minOf = (evidence: readonly Evidence[]): FactConfidence | null => weakest(evidence)?.confidence ?? null;
