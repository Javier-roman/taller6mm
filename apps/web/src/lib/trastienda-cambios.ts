// «Qué ha cambiado»: piezas puras (sin E/S) que traducen las instantáneas de `audit_log` y los valores de los formularios a lo que
// lee quien administra el catálogo: campos con su nombre en español, valores con su formato y solo lo que cambió (antes → después).
// Las usan el aviso tras guardar, el historial de cada ficha y la pantalla de conflicto de edición (T3a). Las prueba
// trastienda-cambios.test.ts.
import { etiquetaConfianza, etiquetaVerificacion, fechaCorta, textoTipoPieza } from './trastienda-lectura';

export type EntidadCambio = 'interfaz' | 'cota' | 'plataforma' | 'pieza';

/**
 * Nombres para los campos que guardan un identificador (familia, marca, pozo de cargador): `campo → id → nombre`. La persona nunca
 * ve el identificador: ve «AR-15», no `ar15`. Los construye la página con las opciones que ya tiene en memoria.
 */
export type Nombres = Readonly<Record<string, Readonly<Record<string, string>>>>;
const CAMPOS_REFERENCIA = new Set(['family_id', 'magazine_well_interface_id', 'brand_id', 'part_family_id']);
const CAMPOS_LISTA = new Set(['mechanisms', 'variants']);

export interface Cambio {
  /** Clave del campo (`status`, `value`…). */
  readonly campo: string;
  /** Nombre del campo en español. */
  readonly etiqueta: string;
  readonly antes: string;
  readonly despues: string;
}

/** Campos que se enseñan, en el orden en que se enseñan. */
const ETIQUETAS: Readonly<Record<EntidadCambio, ReadonlyArray<readonly [string, string]>>> = {
  interfaz: [
    ['name', 'Nombre'],
    ['kind', 'Tipo'],
    ['description', 'Descripción'],
    ['status', 'Estado de la fuente'],
    ['source_url', 'URL de la fuente'],
    ['source_checked_on', 'Comprobada el'],
    ['confidence', 'Confianza'],
    ['notes', 'Notas'],
    ['baja', 'Situación'],
  ],
  plataforma: [
    ['name', 'Nombre'],
    ['family_id', 'Familia'],
    ['mechanisms', 'Mecanismos'],
    ['variants', 'Variantes'],
    ['magazine_well_interface_id', 'Pozo de cargador'],
    ['status', 'Estado de la fuente'],
    ['source_url', 'URL de la fuente'],
    ['source_checked_on', 'Comprobada el'],
    ['confidence', 'Confianza'],
    ['notes', 'Notas'],
    ['baja', 'Situación'],
  ],
  pieza: [
    ['name', 'Nombre técnico'],
    ['display_name', 'Nombre en la web'],
    ['kind', 'Tipo'],
    ['brand_id', 'Marca'],
    ['part_family_id', 'Familia'],
    ['notes', 'Notas'],
    ['baja', 'Situación'],
  ],
  cota: [
    ['value', 'Valor'],
    ['value_min', 'Mínimo'],
    ['value_max', 'Máximo'],
    ['unit', 'Unidad'],
    ['status', 'Estado'],
    ['sources', 'Fuentes'],
    ['confidence', 'Confianza'],
    ['checked_on', 'Comprobada el'],
    ['note', 'Nota'],
  ],
};

/** Nombre en español de un campo. */
export const etiquetaDeCampo = (entidad: EntidadCambio, campo: string): string =>
  ETIQUETAS[entidad].find(([c]) => c === campo)?.[1] ?? campo;

const FECHAS = new Set(['source_checked_on', 'checked_on']);
const NUMEROS = new Set(['value', 'value_min', 'value_max']);

/** Para COMPARAR (no para enseñar): «21,2» y «21.2» son lo mismo; las fuentes, por líneas sin espacios sobrantes. */
const normal = (campo: string, v: string): string =>
  NUMEROS.has(campo)
    ? v.trim().replace(',', '.')
    : campo === 'sources' || CAMPOS_LISTA.has(campo)
      ? v
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .join('\n')
      : v.trim();

const aTexto = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const coma = (v: unknown): string => aTexto(v).replace('.', ',');

/**
 * De la instantánea de auditoría (`antes_json`/`despues_json`) a texto por campo, con la misma forma que los valores de un
 * formulario. Lo que no es un objeto, o no se reconoce, da un registro vacío: nunca revienta.
 */
export function valoresDeInstantanea(
  entidad: EntidadCambio,
  json: string | null | undefined,
): Record<string, string> | null {
  if (!json) return null;
  let o: unknown;
  try {
    o = JSON.parse(json);
  } catch {
    return null;
  }
  if (o === null || typeof o !== 'object' || Array.isArray(o)) return null;
  const r = o as Record<string, unknown>;
  const salida: Record<string, string> = {};
  for (const [campo] of ETIQUETAS[entidad]) {
    if (campo === 'baja') salida[campo] = r['baja'] === true ? 'baja' : 'vigente';
    else if (campo === 'sources' || CAMPOS_LISTA.has(campo))
      salida[campo] = Array.isArray(r[campo])
        ? (r[campo] as unknown[]).filter((x) => typeof x === 'string').join('\n')
        : '';
    else if (NUMEROS.has(campo)) salida[campo] = coma(r[campo]);
    else salida[campo] = aTexto(r[campo]);
  }
  return salida;
}

/** Cómo se lee el valor de un campo (en lenguaje de usuario, nunca el código de la base). Vacío = «sin dato». */
export function textoDeCampo(
  entidad: EntidadCambio,
  campo: string,
  valor: string,
  registro: Readonly<Record<string, string>> = {},
  nombres: Nombres = {},
): string {
  if (valor === '') return campo === 'note' || campo === 'notes' || campo === 'description' ? 'Sin texto' : 'Sin dato';
  if (campo === 'status') return etiquetaVerificacion(valor).texto;
  if (campo === 'confidence') return etiquetaConfianza(valor).texto;
  if (FECHAS.has(campo)) return fechaCorta(valor);
  if (campo === 'baja') return valor === 'baja' ? 'Dada de baja' : 'Vigente';
  if (campo === 'unit') return valor === 'mm' ? 'Milímetros' : valor === 'count' ? 'Unidades' : valor;
  if (NUMEROS.has(campo)) return registro['unit'] === 'mm' ? `${valor} mm` : valor;
  if (campo === 'sources' || CAMPOS_LISTA.has(campo)) return valor.split('\n').join(' · ');
  if (CAMPOS_REFERENCIA.has(campo)) return nombres[campo]?.[valor] ?? 'Un registro que ya no está en la lista';
  if (campo === 'kind' && entidad === 'pieza') return textoTipoPieza(valor);
  return entidad === 'cota' || CAMPOS_LISTA.has(campo) || valor.length <= 160 ? valor : `${valor.slice(0, 160)}…`;
}

/**
 * Los campos que difieren entre dos registros (cada uno ya como texto de formulario), con su nombre y su valor legible. Si no hay
 * `antes` (alta) no hay diferencia que contar: devuelve `[]` y quien llama dice «creada».
 */
export function diferencias(
  entidad: EntidadCambio,
  antes: Readonly<Record<string, string>> | null,
  despues: Readonly<Record<string, string>> | null,
  nombres: Nombres = {},
): Cambio[] {
  if (!antes || !despues) return [];
  const salida: Cambio[] = [];
  for (const [campo, etiqueta] of ETIQUETAS[entidad]) {
    const a = antes[campo] ?? '';
    const d = despues[campo] ?? '';
    if (normal(campo, a) === normal(campo, d)) continue;
    salida.push({
      campo,
      etiqueta,
      antes: textoDeCampo(entidad, campo, a, antes, nombres),
      despues: textoDeCampo(entidad, campo, d, despues, nombres),
    });
  }
  return salida;
}

/** Una línea: «Valor: 14 mm → 15 mm · Comprobada el: 11-11-2026 → 17-12-2026». */
export const resumenCambios = (cambios: readonly Cambio[]): string =>
  cambios.map((c) => `${c.etiqueta}: ${c.antes} → ${c.despues}`).join(' · ');

const ACCIONES: Readonly<Record<string, string>> = {
  'interfaz.crear': 'Creó la interfaz',
  'interfaz.editar': 'Editó la interfaz',
  'interfaz.baja': 'Dio de baja la interfaz',
  'interfaz.restaurar': 'Restauró la interfaz',
  'plataforma.crear': 'Creó la plataforma',
  'plataforma.editar': 'Editó la plataforma',
  'plataforma.baja': 'Dio de baja la plataforma',
  'plataforma.restaurar': 'Restauró la plataforma',
  'pieza.crear': 'Creó la pieza',
  'pieza.editar': 'Editó la pieza',
  'pieza.baja': 'Dio de baja la pieza',
  'pieza.restaurar': 'Restauró la pieza',
  'cota.crear': 'Creó la cota',
  'cota.editar': 'Editó la cota',
  'cota.pendiente': 'Marcó la cota sin dato',
};
/** La acción auditada en lenguaje natural; una acción desconocida (de otro módulo) se enseña tal cual, sin inventar. */
export const accionLegible = (accion: string): string =>
  (Object.hasOwn(ACCIONES, accion) ? ACCIONES[accion] : undefined) ?? accion;

/** Entidad auditada → tipo de cambio que sabemos pintar (las demás solo muestran su acción). */
export const entidadDeCambio = (entidad: string): EntidadCambio | null =>
  entidad === 'interfaz' || entidad === 'cota' || entidad === 'plataforma' || entidad === 'pieza' ? entidad : null;

// --- Conflicto de edición ----------------------------------------------------------------------------------------------------

export interface FilaConflicto {
  readonly campo: string;
  readonly etiqueta: string;
  /** Lo que hay guardado ahora (lo que dejó la otra persona). */
  readonly ahora: string;
  /** Lo que tú has escrito. */
  readonly tuyo: string;
}
export interface ResolucionConflicto {
  /** Valores con los que se rellena el formulario: tu cambio sobre la versión actual. */
  readonly valores: Record<string, string>;
  /** Campos que difieren entre lo guardado y lo tuyo. */
  readonly filas: FilaConflicto[];
  /** Campos que cambió la otra persona y tú no tocaste: se quedan con su valor. */
  readonly deLaOtraPersona: string[];
}

/**
 * Fusión de tres vías. `base` es lo que tenías delante al empezar (la instantánea auditada de tu versión; `null` si no se conoce,
 * p. ej. un dato sembrado sin historial), `actual` lo guardado ahora y `mio` lo que enviaste.
 * - Campo que no tocaste (mío = base) → se queda el valor actual (el de la otra persona).
 * - Campo que sí tocaste → se queda el tuyo.
 * - Sin `base` no se puede saber qué tocaste: se respeta lo tuyo y la tabla enseña cada diferencia para decidir.
 * Nunca guarda nada: solo prepara el formulario y la tabla; guardar sigue siendo una decisión de la persona.
 */
export function resolverConflicto(
  entidad: EntidadCambio,
  base: Readonly<Record<string, string>> | null,
  actual: Readonly<Record<string, string>>,
  mio: Readonly<Record<string, string>>,
  nombres: Nombres = {},
): ResolucionConflicto {
  const valores: Record<string, string> = { ...mio };
  const deLaOtraPersona: string[] = [];
  const campos = ETIQUETAS[entidad].map(([c]) => c);
  for (const c of campos) {
    if (!(c in mio)) continue;
    if (
      base &&
      normal(c, mio[c] ?? '') === normal(c, base[c] ?? '') &&
      normal(c, actual[c] ?? '') !== normal(c, base[c] ?? '')
    ) {
      valores[c] = actual[c] ?? '';
      deLaOtraPersona.push(c);
    }
  }
  const filas: FilaConflicto[] = [];
  for (const [campo, etiqueta] of ETIQUETAS[entidad]) {
    if (!(campo in mio)) continue;
    // Se compara lo guardado con lo que quedará en el formulario (ya fusionado): lo que cambió solo la otra persona no es un choque.
    const a = actual[campo] ?? '';
    const t = valores[campo] ?? '';
    if (normal(campo, a) === normal(campo, t)) continue;
    filas.push({
      campo,
      etiqueta,
      ahora: textoDeCampo(entidad, campo, a, actual, nombres),
      tuyo: textoDeCampo(entidad, campo, t, mio, nombres),
    });
  }
  return { valores, filas, deLaOtraPersona };
}
