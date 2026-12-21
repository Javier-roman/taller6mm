// Motor de compatibilidad de Taller6mm (docs/03 §5). TS puro, sin E/S y determinista.

export * from './contract/index.ts';
export {
  ConfidenceSchema,
  confidenceLabel,
  fits,
  overallVerdict,
  SourceSchema,
  VERDICTS,
  VerdictReportSchema,
  VerdictSchema,
} from './verdict.ts';
