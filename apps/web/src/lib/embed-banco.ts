// Socios del configurador embebido (ADR-0015 §7): archivos versionados `socios/<id>.json`, validados con el contrato.
// Lógica pura y comprobable; la página `/embed/banco` solo la llama. Principios:
//   - lista cerrada: un socio desconocido, mal formado o fuera del entorno no existe (404), nunca «uno por defecto»;
//   - `socios/demo/` (datos de ejemplo) NO se carga en producción;
//   - en producción solo valen orígenes `https` (el contrato admite `http://localhost` para desarrollo y la demo local).
import {
  MAX_PARTNER_ORIGINS,
  OriginSchema,
  type PartnerConfig,
  parsePartnerConfig,
  SlugSchema,
} from '@taller6mm/compat';

/** Archivos de socio incluidos en la build (la ruta relativa decide si es de demostración). */
export const ARCHIVOS_SOCIOS = import.meta.glob<unknown>('../socios/**/*.json', { eager: true, import: 'default' });

export interface Socio {
  config: PartnerConfig;
  /** Orígenes que pueden enmarcarlo en ESTE entorno (producción: solo https). */
  origenes: string[];
  demo: boolean;
}

export const LOCALES = ['es', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

/** Construye el mapa de socios de un entorno. Los archivos inválidos se descartan (y se avisan sin volcar su contenido). */
export function cargarSocios(archivos: Record<string, unknown>, entorno: string | undefined): Map<string, Socio> {
  const produccion = entorno !== 'local' && entorno !== 'preview';
  const socios = new Map<string, Socio>();
  for (const [ruta, datos] of Object.entries(archivos)) {
    const demo = ruta.includes('/socios/demo/');
    if (demo && produccion) continue;
    const parsed = parsePartnerConfig(datos);
    if (!parsed.ok) {
      console.warn(`embed: archivo de socio no válido (${ruta.split('/').pop() ?? '?'}); se ignora`);
      continue;
    }
    const config = parsed.value;
    const origenes = produccion ? config.allowedOrigins.filter((o) => o.startsWith('https://')) : config.allowedOrigins;
    if (origenes.length === 0 || socios.has(config.id)) continue;
    socios.set(config.id, { config, origenes, demo });
  }
  return socios;
}

let memoria: { entorno: string | undefined; socios: Map<string, Socio> } | undefined;
/** Socios del entorno actual, con los archivos de la build (una vez por isolate). */
export function sociosDe(entorno: string | undefined): Map<string, Socio> {
  if (!memoria || memoria.entorno !== entorno) memoria = { entorno, socios: cargarSocios(ARCHIVOS_SOCIOS, entorno) };
  return memoria.socios;
}

/** Lo que llega en `?socio=`: solo un slug que exista. Cualquier otra cosa, `null`. */
export function resolverSocio(valor: unknown, socios: Map<string, Socio>): Socio | null {
  const slug = SlugSchema.safeParse(valor);
  return slug.success ? (socios.get(slug.data) ?? null) : null;
}

/** `?plataforma=`: un slug o nada. Si el socio limita plataformas, solo las suyas. */
export function plataformaPedida(valor: unknown, socio: Socio): string | null {
  const slug = SlugSchema.safeParse(valor);
  if (!slug.success) return null;
  const permitidas = socio.config.platforms;
  return !permitidas || permitidas.includes(slug.data) ? slug.data : null;
}

export function idiomaPedido(valor: unknown): Locale {
  return LOCALES.find((l) => l === valor) ?? 'es';
}

/** Configuración que viaja a la isla: JSON en un `<script type="application/json">`, con `<` escapado (nunca rompe el HTML). */
export interface ConfigEmbebido {
  socio: Pick<PartnerConfig, 'id' | 'name' | 'theme' | 'skus' | 'texts'> & { platforms: string[] };
  origenes: string[];
  plataforma: string | null;
  idioma: Locale;
  /** Tienda de demostración: puede enseñar el catálogo de ejemplo (en producción estos socios no se cargan). */
  ejemplo: boolean;
}

export function configEmbebido(socio: Socio, plataforma: string | null, idioma: Locale): ConfigEmbebido {
  const { id, name, theme, skus, texts, platforms } = socio.config;
  return {
    socio: { id, name, theme, skus, texts, platforms: platforms ?? [] },
    origenes: socio.origenes,
    plataforma,
    idioma,
    ejemplo: socio.demo,
  };
}

export const jsonSeguro = (valor: unknown): string =>
  JSON.stringify(valor).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');

/**
 * El socio de demostración con el origen de la propia página añadido a los permitidos (si es válido y no está ya).
 * Un socio que no es de demostración se devuelve tal cual.
 */
export function conOrigenPropio(socio: Socio, origenPropio: string): Socio {
  if (
    !socio.demo ||
    !OriginSchema.safeParse(origenPropio).success ||
    socio.origenes.includes(origenPropio) ||
    socio.origenes.length >= MAX_PARTNER_ORIGINS
  )
    return socio;
  return { ...socio, origenes: [...socio.origenes, origenPropio] };
}
