// Vista de las fichas del catálogo (Fase 2, C3): lógica pura que convierte filas de la base en lo que
// se enseña. Reglas de honestidad (principio 2, ADR-0011, ADR-0012):
//   - una cota solo se muestra con valor si pasa `DimensionSchema` (fuente, confianza y fecha); si no,
//     se muestra como desconocida y NUNCA su número;
//   - el valor conserva la precisión publicada (sin redondear a 0,1 mm);
//   - el JSON-LD lleva una lista blanca de campos y solo cotas `verified`.
import { type Confidence, type Dimension, DimensionSchema } from './catalog.ts';

/** Slug estable del catálogo (ADR-0012): minúsculas, dígitos y guiones. Se valida antes de tocar la base. */
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;
export const isSlug = (value: unknown): value is string => typeof value === 'string' && SLUG_RE.test(value);

// --- Textos ---------------------------------------------------------------------------------------

/** Prefijos internos de id que no son parte del nombre (`opt-`, `acc-`…): solo los conocidos. */
const PREFIJOS_INTERNOS = new Set(['opt', 'acc', 'pist', 'carg', 'sup']);

/**
 * `parts.name` llega como slug del generador (`opt-red-dot-…-tubo-de-25-4-mm`). Lo vuelve legible sin
 * inventar nada: quita el prefijo interno, cambia guiones por espacios y recompone los decimales «25 4 mm».
 */
export function nombrePieza(name: string): string {
  const tokens = name.trim().split('-').filter(Boolean);
  const [first] = tokens;
  if (tokens.length > 1 && first && PREFIJOS_INTERNOS.has(first)) tokens.shift();
  const text = tokens
    .join(' ')
    .replace(/\b(\d+) (\d{1,2}) (mm|in)\b/g, '$1,$2 $3')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : name;
}

/** Claves del generador cuya etiqueta automática sale sin tildes o engaña (el largo es del arma, no del armazón). */
const ETIQUETAS_CONOCIDAS: Readonly<Record<string, string>> = {
  'armazon.largo_total_referencia': 'Largo total del arma completa (referencia)',
};

/** `picatinny.ancho_ranura` → «Picatinny · ancho ranura». Las claves ya redactadas («longitud · X») se respetan. */
export function etiquetaCota(key: string): string {
  const redactada = ETIQUETAS_CONOCIDAS[key];
  if (redactada) return redactada;
  if (key.includes(' ')) return key.charAt(0).toUpperCase() + key.slice(1);
  const text = key.replaceAll('_', ' ').split('.').join(' · ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const numero = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 4, useGrouping: false });
const NBSP = ' ';

/** Valor con la precisión publicada, en es-ES («5,2324»). */
export const formatearValor = (n: number): string => numero.format(n);

// --- Cotas ----------------------------------------------------------------------------------------

/** Fila de `dimensions` tal como sale de D1. */
export interface CotaFila {
  subject_type: string;
  subject_id: string;
  key: string;
  value: number | null;
  value_min: number | null;
  value_max: number | null;
  unit: string;
  status: string;
  sources: string;
  confidence: string | null;
  checked_on: string | null;
  note: string | null;
}

export interface CotaVista {
  clave: string;
  etiqueta: string;
  /** `true` solo si pasa el esquema: con fuente, confianza y fecha. */
  conocida: boolean;
  /** «5,2324 mm»; `null` si es desconocida. */
  texto: string | null;
  estado: 'verified' | 'cited' | 'pending';
  fuentes: string[];
  confianza: Confidence | null;
  consultadaEl: string | null;
  nota: string | null;
}

function textoValor(d: Dimension): string {
  const unidad = d.unit === 'mm' ? `${NBSP}mm` : '';
  if (d.value !== null) return `${formatearValor(d.value)}${unidad}`;
  if (d.min !== null && d.max !== null) return `de ${formatearValor(d.min)} a ${formatearValor(d.max)}${unidad}`;
  if (d.min !== null) return `desde ${formatearValor(d.min)}${unidad}`;
  return `hasta ${formatearValor(d.max ?? 0)}${unidad}`;
}

function parseFuentes(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

/** Convierte una fila en cota visible. Una fila que no pasa el esquema se enseña como desconocida, sin valor. */
export function cotaDesdeFila(row: CotaFila): CotaVista {
  const base = { clave: row.key, etiqueta: etiquetaCota(row.key) };
  const desconocida = (nota: string | null): CotaVista => ({
    ...base,
    conocida: false,
    texto: null,
    estado: 'pending',
    fuentes: [],
    confianza: null,
    consultadaEl: null,
    nota,
  });
  const parsed = DimensionSchema.safeParse({
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    key: row.key,
    value: row.value,
    min: row.value_min,
    max: row.value_max,
    unit: row.unit,
    status: row.status,
    sources: parseFuentes(row.sources),
    confidence: row.confidence,
    checkedOn: row.checked_on,
    note: row.note,
  });
  if (!parsed.success) return desconocida('Dato descartado: no cumple las reglas de fuente, confianza y fecha.');
  const d = parsed.data;
  if (d.status === 'pending') return desconocida(d.note);
  return {
    ...base,
    conocida: true,
    texto: textoValor(d),
    estado: d.status,
    fuentes: d.sources,
    confianza: d.confidence,
    consultadaEl: d.checkedOn,
    nota: d.note,
  };
}

// --- Cotas esperadas ------------------------------------------------------------------------------

/** Cotas que una ficha de este tipo debería tener: mientras no haya dato salen como «Desconocida» (qué falta). */
const ESPERADAS_BASE = [
  ['longitud_total', 'Longitud total'],
  ['longitud_canon_exterior', 'Longitud del cañón exterior'],
  ['peso', 'Peso'],
] as const;

const ESPERADAS: Readonly<Record<string, ReadonlyArray<readonly [string, string]>>> = {
  part: [
    ['longitud', 'Longitud'],
    ['altura', 'Altura'],
    ['peso', 'Peso'],
  ],
  ar15: [
    ...ESPERADAS_BASE,
    ['longitud_raíl_superior', 'Longitud del raíl superior'],
    ['rosca_boca', 'Rosca de la boca'],
  ],
  ak: [...ESPERADAS_BASE, ['longitud_total_plegada', 'Longitud total con la culata plegada']],
  'pistolas-gbb-co2': [
    ['longitud_total', 'Longitud total'],
    ['altura', 'Altura'],
    ['peso', 'Peso'],
  ],
};

/**
 * Completa las cotas conocidas con las esperadas que faltan, como «Desconocida» (nunca un valor). `clave` es
 * `part` o el id de la familia de plataformas; si no hay plantilla para la familia, la base común.
 */
export function conCotasEsperadas(cotas: readonly CotaVista[], clave: string): CotaVista[] {
  const plantilla = ESPERADAS[clave] ?? ESPERADAS_BASE;
  const tiene = new Set(cotas.map((c) => c.clave));
  const faltan = plantilla
    .filter(([k]) => !tiene.has(k))
    .map(
      ([k, etiqueta]): CotaVista => ({
        clave: k,
        etiqueta,
        conocida: false,
        texto: null,
        estado: 'pending',
        fuentes: [],
        confianza: null,
        consultadaEl: null,
        nota: 'Sin dato con fuente en el catálogo.',
      }),
    );
  return [...cotas, ...faltan];
}

// --- JSON-LD --------------------------------------------------------------------------------------

export interface JsonLdEntrada {
  nombre: string;
  url: string;
  /** `null` o ausente: no se emite `brand`. */
  marca?: string | null;
  cotas: readonly CotaVista[];
}

/** Product de schema.org con lista blanca: nombre, url, marca conocida y cotas `verified` en mm. Sin offers ni image. */
export function jsonLdProducto(entrada: JsonLdEntrada): Record<string, unknown> {
  const verificadas = entrada.cotas.filter((c) => c.conocida && c.estado === 'verified' && c.texto?.endsWith('mm'));
  const propiedades = verificadas.flatMap((c) => {
    const valor = c.texto?.replace(`${NBSP}mm`, '').replace(',', '.');
    return valor && /^\d+(\.\d+)?$/.test(valor)
      ? [{ '@type': 'PropertyValue', name: c.etiqueta, value: Number(valor), unitCode: 'MMT' }]
      : [];
  });
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: entrada.nombre,
    url: entrada.url,
    ...(entrada.marca ? { brand: { '@type': 'Brand', name: entrada.marca } } : {}),
    ...(propiedades.length > 0 ? { additionalProperty: propiedades } : {}),
  };
}

/** Serializa para incrustar en `<script type="application/ld+json">`: `<` escapado para que un nombre no cierre la etiqueta. */
export const serializarJsonLd = (data: unknown): string =>
  JSON.stringify(data).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
