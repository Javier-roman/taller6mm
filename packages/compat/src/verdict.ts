// Tipos del motor de compatibilidad (docs/03 §5.1). TS puro, determinista y sin E/S.
// Cada veredicto lleva motivo, fuente y confianza (principio 3: compatibilidad explicable).
import * as z from 'zod/mini';

export const VERDICTS = [
  'compatible',
  'compatible_con_adaptador',
  'requiere_modificacion',
  'incompatible',
  'desconocido',
] as const;

export const VerdictSchema = z.enum(VERDICTS);
export type Verdict = z.infer<typeof VerdictSchema>;

/**
 * Estado global de un montaje. `sin_piezas` = no hay nada que comprobar: no es un veredicto y nunca se pinta como un acierto.
 */
export const BuildVerdictSchema = z.enum([...VERDICTS, 'sin_piezas']);
export type BuildVerdict = z.infer<typeof BuildVerdictSchema>;

/** De dónde sale el dato. `comunidad` lleva el número de informes que lo respaldan. */
export const SourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('estandar'), reference: z.string().check(z.minLength(1)) }),
  z.object({ kind: z.literal('fabricante'), reference: z.string().check(z.minLength(1)) }),
  z.object({ kind: z.literal('comunidad'), reports: z.int().check(z.positive()) }),
  z.object({ kind: z.literal('manual'), reviewer: z.string().check(z.minLength(1)) }),
]);
export type Source = z.infer<typeof SourceSchema>;

/** Confianza entre 0 y 1. Se muestra como alta (≥ 0,8), media (≥ 0,5) o baja. */
export const ConfidenceSchema = z.number().check(z.minimum(0), z.maximum(1));
export type Confidence = z.infer<typeof ConfidenceSchema>;

export type ConfidenceLabel = 'alta' | 'media' | 'baja';

export function confidenceLabel(confidence: Confidence): ConfidenceLabel {
  const c = ConfidenceSchema.parse(confidence);
  if (c >= 0.8) return 'alta';
  if (c >= 0.5) return 'media';
  return 'baja';
}

export const VerdictReportSchema = z.readonly(
  z.object({
    verdict: VerdictSchema,
    reason: z.string().check(z.trim(), z.minLength(1, 'Todo veredicto explica su motivo')),
    source: SourceSchema,
    confidence: ConfidenceSchema,
  }),
);
export type VerdictReport = z.infer<typeof VerdictReportSchema>;

/**
 * Gravedad para el estado global de un build: manda el peor veredicto. `desconocido` pesa más
 * que cualquier forma de «encaja», porque nunca se presenta como compatible.
 */
const SEVERITY: Record<Verdict, number> = {
  compatible: 0,
  compatible_con_adaptador: 1,
  requiere_modificacion: 2,
  desconocido: 3,
  incompatible: 4,
};

/** Gravedad de un veredicto (0 = el mejor). `desconocido` pesa más que cualquier forma de «encaja». */
export const verdictSeverity = (v: Verdict): number => SEVERITY[v];

/**
 * Peor veredicto de un conjunto NO vacío (un montaje sin piezas es `sin_piezas`, lo decide quien llama). Un valor fuera del enum
 * (datos sin validar en tiempo de ejecución) cuenta como `desconocido`: nunca suma como compatible.
 */
export function overallVerdict(verdicts: Iterable<Verdict>): Verdict {
  let worst: Verdict = 'compatible';
  for (const raw of verdicts) {
    const v: Verdict = VerdictSchema.safeParse(raw).success ? raw : 'desconocido';
    if (SEVERITY[v] > SEVERITY[worst]) worst = v;
  }
  return worst;
}

/** ¿Se puede presentar como «encaja»? Solo los dos veredictos que no exigen trabajo de taller. */
export function fits(verdict: Verdict): boolean {
  return verdict === 'compatible' || verdict === 'compatible_con_adaptador';
}
