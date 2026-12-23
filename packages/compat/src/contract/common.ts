// Piezas comunes del contrato del Banco (ADR-0015): identificadores estables, URLs y fechas estrictas, y el
// resultado de `parse*` (que nunca lanza). TS puro, sin E/S. Todo objeto del contrato es `strictObject`: un campo
// desconocido se rechaza, así el contrato no crece por accidente (ni un socio puede colar datos en él).
import * as z from 'zod/mini';

/** Slug estable del catálogo (ADR-0012). Mismo formato que `SLUG_RE` de `@taller6mm/domain`. */
export const SlugSchema = z.string().check(z.regex(/^[a-z0-9][a-z0-9-]{0,79}$/, 'Slug no válido'));

/** Clave de ranura (`rail.top`, `muzzle`…): segmentos en minúsculas separados por puntos. */
export const SlotKeySchema = z
  .string()
  .check(z.maxLength(64), z.regex(/^[a-z0-9]+(?:[._][a-z0-9]+)*$/, 'Clave de ranura no válida'));

/** ULID (Crockford, 26 caracteres): id de nodo del build. */
export const UlidSchema = z.string().check(z.regex(/^[0-9A-HJKMNP-TV-Z]{26}$/, 'ULID no válido'));

/** Fecha ISO 8601 (solo día, UTC) de la última comprobación. */
export const IsoDateSchema = z.string().check(
  z.regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha ISO 8601 AAAA-MM-DD'),
  // Ida y vuelta: rechaza 2026-02-30, que `Date.parse` aceptaría desplazándola a marzo.
  z.refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'Fecha inexistente'),
);

const HOSTS_LOCALES = new Set(['localhost', '127.0.0.1']);

function tieneEspaciosOControl(s: string): boolean {
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    if (c <= 0x20 || c === 0x7f) return true;
  }
  return false;
}

/**
 * URL https sin credenciales ni espacios. Se parsea con `URL`, pero además debe empezar por `https://` y no llevar `\`: `URL`
 * arregla solo `https:tienda.example` o `https:\\tienda.example`, y quien la reciba (el cargador del socio, otro lenguaje) puede leer
 * otro destino. Solo valida la forma: NO impide hosts internos (`https://127.0.0.1`). Hoy nada
 * descarga estas URLs; si algún día se comprueban enlaces o se bajan fuentes, hará falta lista de dominios y bloqueo de IP privadas.
 */
export const HttpsUrlSchema = z.string().check(
  z.maxLength(2048),
  z.refine((s) => {
    if (tieneEspaciosOControl(s) || !s.startsWith('https://') || s.includes('\\')) return false;
    try {
      const u = new URL(s);
      return u.protocol === 'https:' && u.username === '' && u.password === '' && u.hostname !== '';
    } catch {
      return false;
    }
  }, 'Debe ser una URL https sin credenciales'),
);

/**
 * Origen exacto (`https://tienda.example`, con puerto si lo hay): sin ruta, sin credenciales, sin comodines. `http` solo
 * para `localhost` y `127.0.0.1` (la demo de integración se sirve desde un segundo origen local, ADR-0015 §11).
 */
export const OriginSchema = z.string().check(
  z.maxLength(200),
  z.refine((s) => {
    if (tieneEspaciosOControl(s) || s.includes('*')) return false;
    try {
      const u = new URL(s);
      if (u.origin !== s || u.username !== '' || u.password !== '') return false;
      // Host solo con letras, dígitos, puntos y guiones (punycode incluido): el origen acaba en `frame-ancestors`, y un `;` o una `,`
      // en el host inyectaría directivas de CSP.
      if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(u.hostname)) return false;
      return u.protocol === 'https:' || (u.protocol === 'http:' && HOSTS_LOCALES.has(u.hostname));
    } catch {
      return false;
    }
  }, 'Debe ser un origen exacto (https, sin ruta ni comodines)'),
);

/**
 * Confianza de un hecho del catálogo. Se mantiene la etiqueta de la base y de `@taller6mm/domain`: pasarla a un
 * número inventaría precisión (principio 2). El motor la combina tomando la peor.
 */
export const FactConfidenceSchema = z.enum(['high', 'medium', 'low']);
export type FactConfidence = z.infer<typeof FactConfidenceSchema>;

/** Tipos de fuente de una regla curada (las comunitarias no crean reglas: docs/03 §5.2 regla 6). */
export const RULE_SOURCE_KINDS = ['estandar', 'fabricante', 'manual'] as const;
export const RuleSourceKindSchema = z.enum(RULE_SOURCE_KINDS);

/** Fuente, confianza y fecha de un hecho: sin ellos no hay regla (principios 2 y 3). */
export const factShape = {
  /** Regla de ejemplo (`is_demo`): nunca se presenta como dato real. */
  isDemo: z.boolean(),
  sourceKind: RuleSourceKindSchema,
  sources: z.array(HttpsUrlSchema).check(z.minLength(1), z.maxLength(8)),
  checkedOn: IsoDateSchema,
  confidence: FactConfidenceSchema,
} as const;

export interface ContractIssue {
  /** Ruta del campo (`nodes.2.slotKey`). Nunca incluye el valor recibido. */
  path: string;
  message: string;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; issues: ContractIssue[] };

const MAX_ISSUES = 20;

/** `safeParse` con un resultado propio: sin excepciones, sin eco de los valores y con tope de incidencias. */
export function parseWith<S extends z.ZodMiniType>(schema: S, input: unknown): ParseResult<z.output<S>> {
  const r = schema.safeParse(input);
  if (r.success) return { ok: true, value: r.data };
  return {
    ok: false,
    issues: r.error.issues.slice(0, MAX_ISSUES).map((i) => ({ path: i.path.join('.'), message: i.message })),
  };
}
