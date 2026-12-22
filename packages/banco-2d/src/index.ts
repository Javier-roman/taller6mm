// Vista 2D con profundidad del Banco (B7, parte 2D). TS puro: cadenas dentro, cadena fuera.

export type { PerfilId } from './perfiles.ts';
export { perfilDeSlug } from './perfiles.ts';
export type {
  Aviso,
  Nivel,
  OpcionesVista2D,
  PiezaRenderizada,
  ResolverActivo,
  Vista2D,
} from './render.ts';
export { renderVista2D } from './render.ts';
export {
  MAX_FRAGMENT_DEPTH,
  MAX_FRAGMENT_ELEMENTS,
  MAX_FRAGMENT_LENGTH,
  type SanitizeOptions,
  type SanitizeResult,
  sanitizeSvgFragment,
} from './sanitize.ts';
