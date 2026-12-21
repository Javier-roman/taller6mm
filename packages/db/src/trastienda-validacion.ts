// Validación de las entradas de edición de la Trastienda (T3a): Zod ESTRICTO en el borde, con las mismas reglas que los CHECK de
// `core` (interfaces_verified_has_source_ck y dimensions_honest_ck), que se mantienen como segunda línea de defensa.
// Reglas comunes (docs/08 §6, ASVS V2/V5): límites de longitud, normalización Unicode NFC, sin caracteres de control ni de formato
// (U+202E y compañía), rechazo de campos desconocidos o repetidos, y NUNCA se acepta del cliente `id` (al editar), `is_demo`,
// `deleted_at` ni `version` como dato de negocio: la versión es el token de concurrencia y se lee aparte.
// Lógica pura y sin E/S: la fecha de «hoy» llega por parámetro (reloj inyectado), así que se prueba sin tocar el reloj real.
import { z } from 'zod';

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;
/** Segmentos de ruta que existen bajo `/trastienda/<entidad>/`: no pueden ser identificadores de registros. */
export const SLUGS_RESERVADOS: readonly string[] = ['nueva', 'editar', 'baja', 'restaurar', 'pendiente'];
const CLAVE_COTA_RE = /^[a-z0-9][a-z0-9_.-]{0,79}$/;
const DECIMAL_RE = /^\d{1,6}(?:[.,]\d{1,3})?$/;
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

export const ESTADOS_INTERFAZ = ['verified', 'pending', 'proposed'] as const;
export const ESTADOS_COTA_EDICION = ['verified', 'cited'] as const;
export const ESTADOS_COTA_ALTA = ['verified', 'cited', 'pending'] as const;
export const CONFIANZAS = ['high', 'medium', 'low'] as const;
export const UNIDADES = ['mm', 'count'] as const;
export const SUJETOS_EDITABLES = ['interface', 'platform'] as const;
export const MAX_FUENTES = 3;
const MAX_URL = 1024;

export type Errores = Record<string, string>;
export type Validado<T> = { ok: true; valor: T } | { ok: false; errores: Errores; resumen: string[] };

/** «Rosca de boca 14 mm» → `rosca-de-boca-14-mm`: sin tildes, en minúsculas y con el separador pedido. Vacío si no queda nada. */
export function slugDe(texto: string, separador: '-' | '_' = '-'): string {
  // Se recorta con índices y no con `new RegExp(separador…)`: una expresión armada con texto es justo lo que Semgrep bloquea.
  const recortar = (s: string, solo_final = false): string => {
    let a = 0;
    let b = s.length;
    if (!solo_final) while (a < b && s[a] === separador) a++;
    while (b > a && s[b - 1] === separador) b--;
    return s.slice(a, b);
  };
  const base = texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, separador);
  return recortar(recortar(base).slice(0, 80), true);
}

/** Texto del usuario: NFC, saltos de línea unificados y sin espacios en los extremos. */
export const limpiarTexto = (v: string): string => v.normalize('NFC').replace(/\r\n?/g, '\n').trim();
// \p{C} = control, formato, sustitutos, uso privado y sin asignar. En campos de varias líneas se admite el salto de línea.
const PROHIBIDO_UNA_LINEA = /[\p{C}\p{Zl}\p{Zp}]/u;
const PROHIBIDO_VARIAS = /[^\P{C}\n]/u;

/** Fecha de calendario real (no «2026-02-31») y no posterior a `hoy` (AAAA-MM-DD, UTC). */
export function fechaValida(texto: string, hoy: string): string | null {
  if (!FECHA_RE.test(texto)) return 'Usa el formato AAAA-MM-DD.';
  const [a, m, d] = texto.split('-').map(Number) as [number, number, number];
  const f = new Date(Date.UTC(a, m - 1, d));
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d)
    return 'No es una fecha del calendario.';
  if (a < 1990) return 'La fecha es demasiado antigua para ser una comprobación.';
  if (texto > hoy) return 'La fecha de comprobación no puede ser futura.';
  return null;
}

/** URL de una fuente: https, sin credenciales, con dominio de verdad y sin espacios. Nunca se descarga (solo se guarda). */
export function urlDeFuente(texto: string): { url: string } | { error: string } {
  if (texto.length > MAX_URL) return { error: `La URL no puede pasar de ${MAX_URL} caracteres.` };
  if (/\s/.test(texto)) return { error: 'La URL no puede llevar espacios.' };
  let u: URL;
  try {
    u = new URL(texto);
  } catch {
    return { error: 'No es una URL válida. Debe empezar por https://.' };
  }
  if (u.protocol !== 'https:')
    return { error: 'La fuente debe ser una URL https:// (no se admite http ni otros esquemas).' };
  if (u.username || u.password) return { error: 'La URL no puede llevar usuario ni contraseña.' };
  if (!u.hostname.includes('.') || u.hostname.endsWith('.')) return { error: 'La URL necesita un dominio completo.' };
  if (u.href.length > MAX_URL) return { error: `La URL no puede pasar de ${MAX_URL} caracteres.` };
  return { url: u.href };
}

// --- Lectura del formulario ----------------------------------------------------------------------------------------------

export interface CamposLeidos {
  readonly valores: Readonly<Record<string, string>>;
  /** Campos que el formulario no declara o que llegan repetidos: se rechaza TODO el envío (asignación masiva). */
  readonly rechazados: readonly string[];
}
/** Solo pasan los campos de la lista (más `csrf`, que el middleware ya comprobó y aquí se descarta). Nada de `__proto__`: va a un Map. */
export function leerCampos(formulario: URLSearchParams, permitidos: readonly string[]): CamposLeidos {
  const valores = new Map<string, string>();
  const rechazados: string[] = [];
  for (const [clave, valor] of formulario) {
    if (clave === 'csrf') continue;
    if (!permitidos.includes(clave) || valores.has(clave)) {
      rechazados.push(clave.slice(0, 40));
      continue;
    }
    valores.set(clave, valor);
  }
  // Un campo que el formulario no manda (un envío hecho a mano) cuenta como vacío: lo decide la validación, no un «campo requerido» de Zod.
  for (const c of permitidos) if (c !== 'version' && !valores.has(c)) valores.set(c, '');
  return { valores: Object.fromEntries(valores), rechazados };
}

/** Versión (token de concurrencia) del formulario: entero no negativo; `null` si falta o es basura. */
export function leerVersion(texto: string | undefined): number | null {
  if (texto === undefined || !/^\d{1,9}$/.test(texto)) return null;
  return Number(texto);
}

// --- Piezas de Zod --------------------------------------------------------------------------------------------------------

const texto = (max: number, etiqueta: string, varias = false) =>
  z
    .string()
    .transform(limpiarTexto)
    .refine(
      (v) => !(varias ? PROHIBIDO_VARIAS : PROHIBIDO_UNA_LINEA).test(v),
      `${etiqueta}: hay caracteres no permitidos (de control o invisibles).`,
    )
    .refine((v) => [...v].length <= max, `${etiqueta}: máximo ${max} caracteres.`);
const requerido = (max: number, etiqueta: string) =>
  texto(max, etiqueta).refine((v) => v !== '', `${etiqueta} es obligatorio.`);
const opcional = (max: number, etiqueta: string, varias = false) =>
  texto(max, etiqueta, varias).transform((v) => (v === '' ? null : v));
const enumeracion = <const T extends readonly [string, ...string[]]>(valores: T, etiqueta: string) =>
  z.enum(valores, { error: `${etiqueta}: elige una de las opciones.` });
const opcionalEnum = <const T extends readonly [string, ...string[]]>(valores: T, etiqueta: string) =>
  z
    .string()
    .transform((v) => v.trim())
    .pipe(z.union([z.literal('').transform(() => null), enumeracion(valores, etiqueta)]));

/** Convierte las incidencias de Zod en un mensaje por campo (el primero de cada uno) y un resumen ordenado. */
function aErrores(error: z.ZodError, orden: readonly string[]): { errores: Errores; resumen: string[] } {
  const errores: Errores = {};
  for (const i of error.issues) {
    const campo = typeof i.path[0] === 'string' ? i.path[0] : '_';
    if (!(campo in errores)) errores[campo] = i.message;
  }
  const claves = Object.keys(errores).sort((a, b) => (orden.indexOf(a) + 1 || 99) - (orden.indexOf(b) + 1 || 99));
  return { errores, resumen: claves.map((c) => errores[c] as string) };
}

/**
 * Valida y, si hay errores de campo, añade además las reglas cruzadas calculadas con lo que llegó en bruto (un campo que falló
 * cuenta como «presente»): así una persona ve TODOS los errores de una vez y no uno por envío. `cruzadas` devuelve los mensajes por campo.
 */
function resolver<T>(
  esquema: z.ZodType<T>,
  valores: Readonly<Record<string, string>>,
  orden: readonly string[],
  cruzadas?: (crudo: Readonly<Record<string, string>>) => Errores,
): Validado<T> {
  const r = esquema.safeParse(valores);
  if (r.success) return { ok: true, valor: r.data };
  const { errores } = aErrores(r.error, orden);
  for (const [campo, mensaje] of Object.entries(cruzadas?.(valores) ?? {}))
    if (!(campo in errores)) errores[campo] = mensaje;
  const claves = Object.keys(errores).sort((a, b) => (orden.indexOf(a) + 1 || 99) - (orden.indexOf(b) + 1 || 99));
  return { ok: false, errores, resumen: claves.map((c) => errores[c] as string) };
}

/** Rechazo de campos desconocidos o repetidos (sin eco del contenido: solo los nombres, truncados). */
export function rechazoDeCampos(leidos: CamposLeidos): Validado<never> | null {
  if (leidos.rechazados.length === 0) return null;
  const mensaje = 'El formulario trae campos que no se esperan. Recarga la página e inténtalo de nuevo.';
  return { ok: false, errores: { _: mensaje }, resumen: [mensaje] };
}

// --- Interfaz -------------------------------------------------------------------------------------------------------------

export interface DatosInterfaz {
  name: string;
  kind: string | null;
  description: string | null;
  status: (typeof ESTADOS_INTERFAZ)[number];
  source_url: string | null;
  source_checked_on: string | null;
  confidence: (typeof CONFIANZAS)[number] | null;
  notes: string | null;
}
export interface DatosInterfazAlta extends DatosInterfaz {
  id: string;
}
export const CAMPOS_INTERFAZ = [
  'name',
  'kind',
  'description',
  'status',
  'source_url',
  'source_checked_on',
  'confidence',
  'notes',
] as const;
const ORDEN_INTERFAZ = ['id', ...CAMPOS_INTERFAZ];

const urlOpcional = z
  .string()
  .transform(limpiarTexto)
  .transform((v, ctx) => {
    if (v === '') return null;
    const r = urlDeFuente(v);
    if ('error' in r) {
      ctx.addIssue({ code: 'custom', message: r.error });
      return z.NEVER;
    }
    return r.url;
  });
const fechaOpcional = (hoy: string) =>
  z
    .string()
    .transform(limpiarTexto)
    .transform((v, ctx) => {
      if (v === '') return null;
      const error = fechaValida(v, hoy);
      if (error) {
        ctx.addIssue({ code: 'custom', message: error });
        return z.NEVER;
      }
      return v;
    });

const baseInterfaz = (hoy: string) => ({
  name: requerido(120, 'El nombre'),
  kind: opcional(40, 'El tipo'),
  description: opcional(1000, 'La descripción', true),
  status: enumeracion(ESTADOS_INTERFAZ, 'El estado de la fuente'),
  source_url: urlOpcional,
  source_checked_on: fechaOpcional(hoy),
  confidence: opcionalEnum(CONFIANZAS, 'La confianza'),
  notes: opcional(1000, 'Las notas', true),
});

/** Reglas cruzadas: las de `interfaces_verified_has_source_ck`, dichas campo a campo, más «una fecha sin fuente no es un dato». */
function reglasInterfaz(d: DatosInterfaz, ctx: z.RefinementCtx): void {
  const falta = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
  if (d.status === 'verified') {
    if (!d.source_url) falta('source_url', 'Una interfaz verificada necesita la URL de su fuente (https).');
    if (!d.source_checked_on)
      falta('source_checked_on', 'Una interfaz verificada necesita la fecha en que se comprobó la fuente.');
    if (!d.confidence) falta('confidence', 'Una interfaz verificada necesita indicar la confianza.');
  }
  if (d.source_checked_on && !d.source_url)
    falta('source_url', 'Una fecha de comprobación necesita la URL de la fuente comprobada.');
}

/** Reglas cruzadas con los valores en bruto: «hay algo escrito» basta (si está mal escrito, ya tiene su propio error de campo). */
function cruzadasInterfaz(crudo: Readonly<Record<string, string>>): Errores {
  const hay = (c: string) => (crudo[c] ?? '').trim() !== '';
  const errores: Errores = {};
  const ctx = {
    addIssue: (i: { path?: PropertyKey[]; message?: string }) => {
      const campo = String(i.path?.[0]);
      if (!(campo in errores)) errores[campo] = i.message ?? '';
    },
  };
  reglasInterfaz(
    {
      status: (crudo['status'] ?? '') as DatosInterfaz['status'],
      source_url: hay('source_url') ? 'presente' : null,
      source_checked_on: hay('source_checked_on') ? 'presente' : null,
      confidence: hay('confidence') ? (crudo['confidence'] as DatosInterfaz['confidence']) : null,
    } as DatosInterfaz,
    ctx as unknown as z.RefinementCtx,
  );
  return errores;
}

export function validarInterfaz(valores: Readonly<Record<string, string>>, hoy: string): Validado<DatosInterfaz> {
  const esquema = z.strictObject(baseInterfaz(hoy)).superRefine(reglasInterfaz);
  return resolver(esquema, valores, ORDEN_INTERFAZ, cruzadasInterfaz);
}
export function validarInterfazAlta(
  valores: Readonly<Record<string, string>>,
  hoy: string,
): Validado<DatosInterfazAlta> {
  // El identificador se puede dejar vacío: el sistema lo genera del nombre (el administrador no tiene por qué saber qué es un slug).
  const id = z
    .string()
    .transform((v) => v.trim())
    .pipe(
      z
        .string()
        .refine(
          (v) => v === '' || SLUG_RE.test(v),
          'El identificador usa minúsculas, números y guiones (máximo 80), y empieza por letra o número.',
        )
        .refine((v) => !SLUGS_RESERVADOS.includes(v), 'Ese identificador está reservado.'),
    );
  const esquema = z
    .strictObject({ id, ...baseInterfaz(hoy) })
    .superRefine(reglasInterfaz)
    .superRefine((d, ctx) => {
      if (d.id === '' && (slugDe(d.name) === '' || SLUGS_RESERVADOS.includes(slugDe(d.name))))
        ctx.addIssue({
          code: 'custom',
          path: ['id'],
          message: 'No se ha podido generar un identificador a partir del nombre: escríbelo a mano.',
        });
    })
    .transform((d) => ({ ...d, id: d.id === '' ? slugDe(d.name) : d.id }));
  return resolver(esquema, valores, ORDEN_INTERFAZ, cruzadasInterfaz);
}

// --- Cota -----------------------------------------------------------------------------------------------------------------

export interface DatosCota {
  value: number | null;
  value_min: number | null;
  value_max: number | null;
  unit: (typeof UNIDADES)[number];
  status: 'verified' | 'cited' | 'pending';
  sources: string[];
  confidence: (typeof CONFIANZAS)[number] | null;
  checked_on: string | null;
  note: string | null;
}
export interface DatosCotaAlta extends DatosCota {
  subject_type: (typeof SUJETOS_EDITABLES)[number];
  subject_id: string;
  key: string;
}
export const CAMPOS_COTA = [
  'value',
  'value_min',
  'value_max',
  'unit',
  'status',
  'sources',
  'confidence',
  'checked_on',
  'note',
] as const;
const ORDEN_COTA = ['subject', 'key', 'key_nueva', ...CAMPOS_COTA];

const numeroOpcional = (etiqueta: string) =>
  z
    .string()
    .transform(limpiarTexto)
    .transform((v, ctx) => {
      if (v === '') return null;
      if (!DECIMAL_RE.test(v)) {
        ctx.addIssue({
          code: 'custom',
          message: `${etiqueta}: escribe un número positivo con hasta 3 decimales (5,23 o 5.23), sin unidades.`,
        });
        return z.NEVER;
      }
      return Number(v.replace(',', '.'));
    });

const fuentes = z
  .string()
  .transform((v) => v.normalize('NFC').replace(/\r\n?/g, '\n'))
  .transform((v, ctx) => {
    const lineas = v
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l !== '');
    if (lineas.length > MAX_FUENTES) {
      ctx.addIssue({ code: 'custom', message: `Como mucho ${MAX_FUENTES} fuentes (una URL por línea).` });
      return z.NEVER;
    }
    const urls: string[] = [];
    for (const l of lineas) {
      const r = urlDeFuente(l);
      if ('error' in r) {
        ctx.addIssue({ code: 'custom', message: r.error });
        return z.NEVER;
      }
      if (!urls.includes(r.url)) urls.push(r.url);
    }
    return urls;
  });

function reglasCota(d: DatosCota, ctx: z.RefinementCtx): void {
  const falta = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
  const hayValor = d.value !== null || d.value_min !== null || d.value_max !== null;
  if (d.status === 'pending') {
    if (hayValor) falta('value', 'Una cota sin dato no lleva valor: bórralo o elige «verificada» o «citada».');
    if (d.sources.length > 0) falta('sources', 'Una cota sin dato no lleva fuente: sin valor no hay nada que citar.');
    if (d.confidence) falta('confidence', 'Una cota sin dato no lleva confianza.');
    if (d.checked_on) falta('checked_on', 'Una cota sin dato no lleva fecha de comprobación.');
    if (!d.note) falta('note', 'Explica por qué no hay dato (qué falta o qué se ha intentado).');
    return;
  }
  if (!hayValor)
    falta('value', 'Una cota necesita un valor, o un mínimo y un máximo. Si no se conoce, déjala «sin dato».');
  if (d.sources.length === 0) falta('sources', 'Ninguna cota sin fuente: escribe al menos una URL https://.');
  if (!d.confidence) falta('confidence', 'Indica la confianza (alta, media o baja).');
  if (!d.checked_on) falta('checked_on', 'Indica la fecha en que se comprobó la medida.');
  if (d.value !== null && (d.value_min !== null || d.value_max !== null))
    falta('value', 'Escribe un valor o un rango (mínimo y máximo), no los dos.');
  if (d.value_min !== null && d.value_max !== null && d.value_min > d.value_max)
    falta('value_min', 'El mínimo no puede ser mayor que el máximo.');
  for (const [campo, v] of [
    ['value', d.value],
    ['value_min', d.value_min],
    ['value_max', d.value_max],
  ] as const) {
    if (v === null) continue;
    if (v <= 0) falta(campo, 'Una medida tiene que ser mayor que cero.');
    else if (d.unit === 'count' && !Number.isInteger(v)) falta(campo, 'Un recuento es un número entero.');
  }
}

const baseCota = (hoy: string, estados: readonly [string, ...string[]]) => ({
  value: numeroOpcional('El valor'),
  value_min: numeroOpcional('El mínimo'),
  value_max: numeroOpcional('El máximo'),
  unit: enumeracion(UNIDADES, 'La unidad'),
  status: enumeracion(estados as readonly ['verified', ...string[]], 'El estado'),
  sources: fuentes,
  confidence: opcionalEnum(CONFIANZAS, 'La confianza'),
  checked_on: fechaOpcional(hoy),
  note: opcional(500, 'La nota', true),
});

function cruzadasCota(crudo: Readonly<Record<string, string>>): Errores {
  const hay = (c: string) => (crudo[c] ?? '').trim() !== '';
  const errores: Errores = {};
  const ctx = {
    addIssue: (i: { path?: PropertyKey[]; message?: string }) => {
      const campo = String(i.path?.[0]);
      if (!(campo in errores)) errores[campo] = i.message ?? '';
    },
  };
  reglasCota(
    {
      value: hay('value') ? 1 : null,
      value_min: hay('value_min') ? 1 : null,
      value_max: hay('value_max') ? 1 : null,
      unit: 'mm',
      status: (crudo['status'] ?? '') as DatosCota['status'],
      sources: hay('sources') ? ['presente'] : [],
      confidence: hay('confidence') ? (crudo['confidence'] as DatosCota['confidence']) : null,
      checked_on: hay('checked_on') ? 'presente' : null,
      note: hay('note') ? 'presente' : null,
    },
    ctx as unknown as z.RefinementCtx,
  );
  return errores;
}

export function validarCotaEdicion(valores: Readonly<Record<string, string>>, hoy: string): Validado<DatosCota> {
  const esquema = z
    .strictObject(baseCota(hoy, ESTADOS_COTA_EDICION))
    .superRefine(reglasCota as (d: unknown, c: z.RefinementCtx) => void);
  return resolver(esquema as unknown as z.ZodType<DatosCota>, valores, ORDEN_COTA, cruzadasCota);
}
/**
 * Alta de una cota. El sujeto llega de una lista (`interface:id` / `platform:id`) y la medida, de la lista de medidas que ya existen
 * (`key`) o, si es nueva, como nombre en español (`key_nueva`) del que el sistema deriva la clave. Que la clave elegida exista de
 * verdad en el catálogo lo comprueba quien llama (necesita la base); aquí solo se cuida su forma.
 */
export function validarCotaAlta(entrada: Readonly<Record<string, string>>, hoy: string): Validado<DatosCotaAlta> {
  // El formulario rellena la fecha con «hoy» por defecto: en una cota pendiente (sin dato) esa fecha automática no es un dato y se
  // descarta. Una fecha escrita a propósito (distinta de hoy) sí se rechaza, como siempre.
  const sinFecha =
    entrada['status'] === 'pending' && (entrada['checked_on'] ?? '').trim() === hoy
      ? { ...entrada, checked_on: '' }
      : entrada;
  // «Otra medida nueva…» del desplegable no es una clave: significa «uso el nombre que escribo abajo».
  const valores = sinFecha['key']?.trim() === MEDIDA_NUEVA ? { ...sinFecha, key: '' } : sinFecha;
  const subject = z
    .string()
    .transform((v) => v.trim())
    .transform((v, ctx) => {
      const [tipo, id, ...resto] = v.split(':');
      if (
        resto.length > 0 ||
        !tipo ||
        !id ||
        !(SUJETOS_EDITABLES as readonly string[]).includes(tipo) ||
        !SLUG_RE.test(id)
      ) {
        ctx.addIssue({ code: 'custom', message: 'Elige a qué pertenece la medida (una interfaz o una plataforma).' });
        return z.NEVER;
      }
      return { subject_type: tipo as DatosCotaAlta['subject_type'], subject_id: id };
    });
  // Las claves reales del catálogo llevan espacios y tildes («diámetro nominal»): aquí solo se exige texto limpio y corto.
  const key = texto(80, 'La medida');
  const keyNueva = texto(60, 'El nombre de la medida nueva');
  const esquema = z
    .strictObject({ subject, key, key_nueva: keyNueva, ...baseCota(hoy, ESTADOS_COTA_ALTA) })
    .superRefine(reglasCota as unknown as (d: unknown, c: z.RefinementCtx) => void)
    .superRefine((d, ctx) => {
      if (d.key === '' && d.key_nueva === '') ctx.addIssue({ code: 'custom', path: ['key'], message: FALTA_MEDIDA });
      else if (d.key === '' && !CLAVE_COTA_RE.test(slugDe(d.key_nueva, '_')))
        ctx.addIssue({
          code: 'custom',
          path: ['key'],
          message: 'El nombre de la medida nueva necesita letras o números.',
        });
    })
    .transform(({ subject: s, key: k, key_nueva: n, ...resto }) => ({
      ...s,
      key: k !== '' ? k : slugDe(n, '_'),
      ...resto,
    }));
  return resolver(esquema as unknown as z.ZodType<DatosCotaAlta>, valores, ORDEN_COTA, (crudo) => ({
    ...cruzadasCota(crudo),
    ...((crudo['key'] ?? '').trim() === '' && (crudo['key_nueva'] ?? '').trim() === '' ? { key: FALTA_MEDIDA } : {}),
  }));
}
/** Valor de la opción «Otra medida nueva…» del desplegable de medidas (no es una clave real). */
export const MEDIDA_NUEVA = '__nueva';
const FALTA_MEDIDA = 'Elige la medida de la lista o escribe el nombre de una nueva.';

/** Motivo al marcar una cota como «sin dato»: obligatorio (el CHECK lo deja en NULL y la nota es lo único que explica por qué). */
export function validarMotivoPendiente(valores: Readonly<Record<string, string>>): Validado<{ note: string }> {
  const esquema = z.strictObject({ note: requerido(500, 'El motivo') });
  return resolver(esquema, valores, ['note']);
}

// --- Plataforma y pieza (T3b) ---------------------------------------------------------------------------------------------

/** Identificador de una familia, marca o interfaz elegida de una lista: vacío = sin elegir; si no, un slug. Que EXISTA lo comprueba el servicio. */
const referencia = (etiqueta: string) =>
  z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v === '' || SLUG_RE.test(v), `${etiqueta}: elige una opción de la lista.`);
const referenciaObligatoria = (etiqueta: string) =>
  referencia(etiqueta).refine((v) => v !== '', `${etiqueta}: elige una opción de la lista.`);
const aNull = (v: string): string | null => (v === '' ? null : v);

/** Lista «uno por línea» (mecanismos, variantes): sin vacíos ni repetidos (sin distinguir mayúsculas), con tope de elementos y de longitud. */
const lineas = (maxElementos: number, maxLongitud: number, etiqueta: string) =>
  z
    .string()
    .transform((v) => v.normalize('NFC').replace(/\r\n?/g, '\n'))
    .transform((v, ctx) => {
      const salida: string[] = [];
      const vistos = new Set<string>();
      for (const crudo of v.split('\n')) {
        const l = crudo.trim().replace(/\s+/g, ' ');
        if (l === '') continue;
        if (PROHIBIDO_UNA_LINEA.test(l)) {
          ctx.addIssue({
            code: 'custom',
            message: `${etiqueta}: hay caracteres no permitidos (de control o invisibles).`,
          });
          return z.NEVER;
        }
        if ([...l].length > maxLongitud) {
          ctx.addIssue({
            code: 'custom',
            message: `${etiqueta}: cada línea admite como máximo ${maxLongitud} caracteres.`,
          });
          return z.NEVER;
        }
        if (vistos.has(l.toLowerCase())) continue;
        vistos.add(l.toLowerCase());
        salida.push(l);
      }
      if (salida.length > maxElementos) {
        ctx.addIssue({ code: 'custom', message: `${etiqueta}: como máximo ${maxElementos} líneas.` });
        return z.NEVER;
      }
      return salida;
    });

/** El identificador del alta: vacío = lo genera el sistema del nombre. */
const idDeAlta = z
  .string()
  .transform((v) => v.trim())
  .pipe(
    z
      .string()
      .refine(
        (v) => v === '' || SLUG_RE.test(v),
        'El identificador usa minúsculas, números y guiones (máximo 80), y empieza por letra o número.',
      )
      .refine((v) => !SLUGS_RESERVADOS.includes(v), 'Ese identificador está reservado.'),
  );
function reglasIdGenerado(d: { id: string; name: string }, ctx: z.RefinementCtx): void {
  if (d.id === '' && (slugDe(d.name) === '' || SLUGS_RESERVADOS.includes(slugDe(d.name))))
    ctx.addIssue({
      code: 'custom',
      path: ['id'],
      message: 'No se ha podido generar un identificador a partir del nombre: escríbelo a mano.',
    });
}

export const ESTADOS_PLATAFORMA = ['verified', 'pending'] as const;
export const TIPOS_PIEZA_EDICION = ['part', 'accessory', 'consumable'] as const;

export interface DatosPlataforma {
  name: string;
  family_id: string;
  mechanisms: string[];
  variants: string[];
  magazine_well_interface_id: string | null;
  status: (typeof ESTADOS_PLATAFORMA)[number];
  source_url: string | null;
  source_checked_on: string | null;
  confidence: (typeof CONFIANZAS)[number] | null;
  notes: string | null;
}
export interface DatosPlataformaAlta extends DatosPlataforma {
  id: string;
}
export const CAMPOS_PLATAFORMA = [
  'name',
  'family_id',
  'mechanisms',
  'variants',
  'magazine_well_interface_id',
  'status',
  'source_url',
  'source_checked_on',
  'confidence',
  'notes',
] as const;
const ORDEN_PLATAFORMA = ['id', ...CAMPOS_PLATAFORMA];

const basePlataforma = (hoy: string) => ({
  name: requerido(120, 'El nombre'),
  family_id: referenciaObligatoria('La familia'),
  mechanisms: lineas(8, 30, 'Los mecanismos'),
  variants: lineas(40, 80, 'Las variantes'),
  magazine_well_interface_id: referencia('El pozo de cargador').transform(aNull),
  status: enumeracion(ESTADOS_PLATAFORMA, 'El estado de la fuente'),
  source_url: urlOpcional,
  source_checked_on: fechaOpcional(hoy),
  confidence: opcionalEnum(CONFIANZAS, 'La confianza'),
  notes: opcional(1000, 'Las notas', true),
});

/** Mismas reglas que `platforms_verified_has_source_ck`, dichas campo a campo (y «una fecha sin fuente no es un dato»). */
function reglasPlataforma(
  d: Pick<DatosPlataforma, 'status' | 'source_url' | 'source_checked_on' | 'confidence'>,
  ctx: z.RefinementCtx,
): void {
  const falta = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
  if (d.status === 'verified') {
    if (!d.source_url) falta('source_url', 'Una plataforma verificada necesita la URL de su fuente (https).');
    if (!d.source_checked_on)
      falta('source_checked_on', 'Una plataforma verificada necesita la fecha en que se comprobó la fuente.');
    if (!d.confidence) falta('confidence', 'Una plataforma verificada necesita indicar la confianza.');
  }
  if (d.source_checked_on && !d.source_url)
    falta('source_url', 'Una fecha de comprobación necesita la URL de la fuente comprobada.');
}
function cruzadasPlataforma(crudo: Readonly<Record<string, string>>): Errores {
  const hay = (c: string) => (crudo[c] ?? '').trim() !== '';
  const errores: Errores = {};
  const ctx = {
    addIssue: (i: { path?: PropertyKey[]; message?: string }) => {
      const campo = String(i.path?.[0]);
      if (!(campo in errores)) errores[campo] = i.message ?? '';
    },
  };
  reglasPlataforma(
    {
      status: (crudo['status'] ?? '') as DatosPlataforma['status'],
      source_url: hay('source_url') ? 'presente' : null,
      source_checked_on: hay('source_checked_on') ? 'presente' : null,
      confidence: hay('confidence') ? (crudo['confidence'] as DatosPlataforma['confidence']) : null,
    },
    ctx as unknown as z.RefinementCtx,
  );
  return errores;
}

export function validarPlataforma(valores: Readonly<Record<string, string>>, hoy: string): Validado<DatosPlataforma> {
  const esquema = z.strictObject(basePlataforma(hoy)).superRefine(reglasPlataforma);
  return resolver(esquema, valores, ORDEN_PLATAFORMA, cruzadasPlataforma);
}
export function validarPlataformaAlta(
  valores: Readonly<Record<string, string>>,
  hoy: string,
): Validado<DatosPlataformaAlta> {
  const esquema = z
    .strictObject({ id: idDeAlta, ...basePlataforma(hoy) })
    .superRefine(reglasPlataforma)
    .superRefine(reglasIdGenerado)
    .transform((d) => ({ ...d, id: d.id === '' ? slugDe(d.name) : d.id }));
  return resolver(esquema, valores, ORDEN_PLATAFORMA, cruzadasPlataforma);
}

export interface DatosPieza {
  name: string;
  display_name: string | null;
  kind: (typeof TIPOS_PIEZA_EDICION)[number];
  brand_id: string | null;
  part_family_id: string | null;
  notes: string | null;
}
export interface DatosPiezaAlta extends DatosPieza {
  id: string;
}
export const CAMPOS_PIEZA = ['name', 'display_name', 'kind', 'brand_id', 'part_family_id', 'notes'] as const;
const ORDEN_PIEZA = ['id', ...CAMPOS_PIEZA];

const basePieza = () => ({
  name: requerido(120, 'El nombre técnico'),
  display_name: opcional(120, 'El nombre visible'),
  kind: enumeracion(TIPOS_PIEZA_EDICION, 'El tipo'),
  brand_id: referencia('La marca').transform(aNull),
  part_family_id: referencia('La familia').transform(aNull),
  notes: opcional(1000, 'Las notas', true),
});
export function validarPieza(valores: Readonly<Record<string, string>>): Validado<DatosPieza> {
  return resolver(z.strictObject(basePieza()), valores, ORDEN_PIEZA);
}
export function validarPiezaAlta(valores: Readonly<Record<string, string>>): Validado<DatosPiezaAlta> {
  const esquema = z
    .strictObject({ id: idDeAlta, ...basePieza() })
    .superRefine(reglasIdGenerado)
    .transform((d) => ({ ...d, id: d.id === '' ? slugDe(d.name) : d.id }));
  return resolver(esquema, valores, ORDEN_PIEZA);
}
