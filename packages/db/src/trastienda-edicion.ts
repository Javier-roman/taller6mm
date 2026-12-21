// Escritura del catálogo desde la Trastienda (T3a): interfaces y cotas. Reglas de todo cambio (diseño en
// docs/informes/plan-trastienda-minima.md y runbook docs/runbooks/trastienda-edicion.md):
//   1. ATÓMICO: el cambio y su fila de `audit_log` van en el MISMO batch (una transacción en D1 y en SQLite). Si falla la
//      auditoría, el cambio no se guarda.
//   2. CONCURRENCIA OPTIMISTA: cada registro lleva `version`. Las sentencias del batch son TODAS condicionales a la misma versión de
//      partida: con una versión desfasada no cambia nada ni se audita nada (si la auditoría fuera incondicional, el historial
//      diría que se guardó algo que no se guardó). El UPDATE va el último y su `changes` dice si hubo choque.
//   3. SIN BORRADOS: baja lógica (`deleted_at`) y restauración, las dos auditadas. Una interfaz en uso no se da de baja: lo público
//      la seguiría mostrando por las relaciones.
//   4. BÚSQUEDA: el índice FTS5 vive en otra base y no cabe en la transacción. El batch deja una marca en `reindex_pending`
//      (en SU transacción) y después se reindexa; si eso falla, la marca sobrevive y se reintenta en la siguiente escritura.
//      Solo las interfaces están en el índice: las cotas no son texto buscable.
// Sin dependencias de `@taller6mm/auth`: la fila de auditoría llega por una fábrica inyectada (`auditar`).
import type { AlmacenDatos, SentenciaEnlazada } from '@taller6mm/platform';
import { reindexarPieza, reindexarPlataforma } from './trastienda-indice.ts';
import {
  type DatosCota,
  type DatosCotaAlta,
  type DatosInterfaz,
  type DatosInterfazAlta,
  SUJETOS_EDITABLES,
} from './trastienda-validacion.ts';

export interface FragmentoSql {
  readonly sql: string;
  readonly valores: readonly unknown[];
}
export interface EntradaAuditar {
  readonly actorId: string;
  readonly accion: string;
  readonly entidad: string;
  readonly entidadId: string | FragmentoSql;
  readonly antes?: unknown;
  readonly despues?: unknown;
  readonly donde?: FragmentoSql;
}
export type FabricaAuditoria = (entrada: EntradaAuditar) => Promise<SentenciaEnlazada>;

export interface Escritor {
  readonly core: AlmacenDatos;
  readonly busqueda: AlmacenDatos;
  readonly auditar: FabricaAuditoria;
  /** Milisegundos desde la época (reloj inyectado). */
  readonly ahora: () => number;
  readonly actorId: string;
}

/**
 * `conflicto` es el ÚNICO motivo que la web responde con 409 (versión desfasada). `campo` es un error de validación ligado a un
 * campo del formulario (422); el resto son 422 sin campo concreto o 404.
 */
export type MotivoFallo = 'conflicto' | 'no-existe' | 'duplicada' | 'en-uso' | 'estado' | 'sujeto' | 'campo';
export interface Exito {
  readonly ok: true;
  readonly id: string;
  readonly version: number;
  /** `true` = no había nada que cambiar (no se escribe ni se audita). */
  readonly sinCambios?: boolean;
  /** `true` = el cambio está guardado pero el índice de búsqueda se actualizará en el siguiente reintento. */
  readonly indicePendiente: boolean;
}
export interface Fallo {
  readonly ok: false;
  readonly motivo: MotivoFallo;
  readonly mensaje: string;
  /** Campo del formulario al que se liga el error (`checked_on`, `unit`…). */
  readonly campo?: string;
  /** Registro que ya existe (`duplicada`): id de la interfaz o de la cota, para enlazarlo. */
  readonly existente?: string;
  /** `en-uso`: qué lo bloquea, por clave y cantidad (la web lo traduce a un enlace con su filtro). */
  readonly bloqueos?: Readonly<Record<string, number>>;
}
export type Resultado = Exito | Fallo;

/** Fuentes guardadas como JSON: si una fila antigua está corrupta se lee vacía (la edición obliga a escribirlas de nuevo), nunca revienta. */
function fuentesDe(texto: string): string[] {
  try {
    const j: unknown = JSON.parse(texto);
    return Array.isArray(j) ? j.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const fallo = (
  motivo: MotivoFallo,
  mensaje: string,
  extra: { campo?: string; existente?: string; bloqueos?: Readonly<Record<string, number>> } = {},
): Fallo => ({
  ok: false,
  motivo,
  mensaje,
  ...extra,
});
const hoyDe = (ms: number) => iso(ms).slice(0, 10);
export const iso = (ms: number) => new Date(ms).toISOString();
export const esUnica = (e: unknown): boolean => e instanceof Error && /UNIQUE|PRIMARY KEY/i.test(e.message);

export const MENSAJE_CONFLICTO =
  'Otra persona ha modificado este registro mientras lo editabas. No se ha guardado nada: revisa la diferencia y guarda tu cambio sobre la versión actual.';

// --- Interfaces ----------------------------------------------------------------------------------------------------------

interface FilaInterfazEdicion extends DatosInterfaz {
  id: string;
  version: number;
  updated_at: string | null;
  deleted_at: string | null;
  is_demo: number;
}
const COLUMNAS_INTERFAZ =
  'id, name, kind, description, status, source_url, source_checked_on, confidence, notes, is_demo, version, updated_at, deleted_at';

export const leerInterfazEdicion = (core: AlmacenDatos, id: string) =>
  core.prepare(`SELECT ${COLUMNAS_INTERFAZ} FROM interfaces WHERE id = ?`).bind(id).first<FilaInterfazEdicion>();

/** Lo auditado de una interfaz: sus datos editables y su estado (sin `is_demo` ni marcas internas que no cambian por edición). */
const instantanea = (f: FilaInterfazEdicion) => ({
  name: f.name,
  kind: f.kind,
  description: f.description,
  status: f.status,
  source_url: f.source_url,
  source_checked_on: f.source_checked_on,
  confidence: f.confidence,
  notes: f.notes,
  version: f.version,
  baja: f.deleted_at !== null,
});

/** Usos de una interfaz (relaciones que la apuntan): mientras haya alguno, no se da de baja. */
const SQL_SIN_USOS = `NOT EXISTS (SELECT 1 FROM platform_interfaces WHERE interface_id = ?)
  AND NOT EXISTS (SELECT 1 FROM part_interfaces WHERE interface_id = ?)
  AND NOT EXISTS (SELECT 1 FROM part_family_interfaces WHERE interface_id = ?)
  AND NOT EXISTS (SELECT 1 FROM platforms WHERE magazine_well_interface_id = ?)`;
export async function usosDeInterfaz(core: AlmacenDatos, id: string): Promise<number> {
  const f = await core
    .prepare(
      `SELECT (SELECT COUNT(*) FROM platform_interfaces WHERE interface_id = ?1)
            + (SELECT COUNT(*) FROM part_interfaces WHERE interface_id = ?1)
            + (SELECT COUNT(*) FROM part_family_interfaces WHERE interface_id = ?1)
            + (SELECT COUNT(*) FROM platforms WHERE magazine_well_interface_id = ?1) AS n`,
    )
    .bind(id)
    .first<{ n: number }>();
  return f?.n ?? 0;
}

/** Marca de reindexado: solo si la auditoría inmediatamente anterior del batch se escribió (`changes() = 1`). */
export const marcaReindexado = (core: AlmacenDatos, kind: string, id: string, ahoraMs: number) =>
  core
    .prepare(
      `INSERT INTO reindex_pending (kind, entity_id, requested_at) SELECT ?, ?, ? WHERE changes() = 1
       ON CONFLICT (kind, entity_id) DO UPDATE SET requested_at = excluded.requested_at`,
    )
    .bind(kind, id, iso(ahoraMs));

/** Cambio de una interfaz con guardas de estado: edición, baja y restauración comparten la mecánica. */
async function cambiarInterfaz(
  e: Escritor,
  id: string,
  versionEsperada: number,
  opciones: {
    accion: string;
    /** Estado en que debe estar (`vigente` o `baja`). */
    requiere: 'vigente' | 'baja';
    /** SET adicional (sin `version` ni `updated_at`, que se ponen siempre) y sus valores. */
    set: FragmentoSql;
    despues: (antes: FilaInterfazEdicion) => unknown;
    exigeSinUsos?: boolean;
  },
): Promise<Resultado> {
  const antes = await leerInterfazEdicion(e.core, id);
  if (!antes) return fallo('no-existe', 'La interfaz no existe.');
  const estaDeBaja = antes.deleted_at !== null;
  if (opciones.requiere === 'vigente' && estaDeBaja)
    return fallo('estado', 'La interfaz está de baja. Restáurala antes de editarla.');
  if (opciones.requiere === 'baja' && !estaDeBaja) return fallo('estado', 'La interfaz no está de baja.');
  if (antes.version !== versionEsperada) return fallo('conflicto', MENSAJE_CONFLICTO);
  if (opciones.exigeSinUsos) {
    const usos = await usosDeInterfaz(e.core, id);
    if (usos > 0)
      return fallo(
        'en-uso',
        `No se puede dar de baja: la usan ${usos} relaciones (plataformas, familias o piezas). Quita primero esas relaciones.`,
      );
  }
  // Las mismas guardas, dentro del batch (otra petición pudo cambiar el registro entre la lectura y aquí).
  const estadoSql = opciones.requiere === 'vigente' ? 'deleted_at IS NULL' : 'deleted_at IS NOT NULL';
  const usosSql = opciones.exigeSinUsos ? ` AND ${SQL_SIN_USOS}` : '';
  const usosValores = opciones.exigeSinUsos ? [id, id, id, id] : [];
  const condicion: FragmentoSql = {
    sql: `EXISTS (SELECT 1 FROM interfaces WHERE id = ? AND version = ? AND ${estadoSql}${usosSql})`,
    valores: [id, versionEsperada, ...usosValores],
  };
  const ahora = e.ahora();
  const despues = opciones.despues(antes);
  const sentencias: SentenciaEnlazada[] = [
    await e.auditar({
      actorId: e.actorId,
      accion: opciones.accion,
      entidad: 'interfaz',
      entidadId: id,
      antes: instantanea(antes),
      despues,
      donde: condicion,
    }),
    marcaReindexado(e.core, 'interface', id, ahora),
    e.core
      .prepare(
        `UPDATE interfaces SET ${opciones.set.sql}, version = version + 1, updated_at = ?
          WHERE id = ? AND version = ? AND ${estadoSql}${usosSql}`,
      )
      .bind(...opciones.set.valores, iso(ahora), id, versionEsperada, ...usosValores),
  ];
  const resultados = await e.core.batch(sentencias);
  if ((resultados[2]?.meta.changes ?? 0) !== 1) {
    // Nada se escribió (ni cambio, ni auditoría, ni marca): se averigua por qué para decírselo a la persona.
    const ahoraFila = await leerInterfazEdicion(e.core, id);
    if (!ahoraFila) return fallo('no-existe', 'La interfaz no existe.');
    if (ahoraFila.version !== versionEsperada) return fallo('conflicto', MENSAJE_CONFLICTO);
    if (opciones.exigeSinUsos && (await usosDeInterfaz(e.core, id)) > 0)
      return fallo('en-uso', 'No se puede dar de baja: la interfaz está en uso.');
    return fallo('estado', 'El estado de la interfaz ha cambiado. Recarga la página.');
  }
  const indicePendiente = await drenarReindexados(e);
  return { ok: true, id, version: versionEsperada + 1, indicePendiente };
}

/**
 * El tipo («raíl», «rosca»…) es texto libre, y «Rosca» y «rosca» acaban como dos filtros. Si ya existe uno que solo difiere en
 * mayúsculas, se guarda con la grafía que ya existe (la más usada). No toca ningún dato ya guardado.
 */
export async function tipoCanonico(core: AlmacenDatos, kind: string | null): Promise<string | null> {
  if (kind === null) return null;
  const f = await core
    .prepare(
      'SELECT kind FROM interfaces WHERE kind = ? COLLATE NOCASE GROUP BY kind ORDER BY COUNT(*) DESC, kind LIMIT 1',
    )
    .bind(kind)
    .first<{ kind: string }>();
  return f?.kind ?? kind;
}

export async function crearInterfaz(e: Escritor, entrada: DatosInterfazAlta): Promise<Resultado> {
  const datos = { ...entrada, kind: await tipoCanonico(e.core, entrada.kind) };
  const ahora = e.ahora();
  const despues = { ...datosEditables(datos), version: 0, baja: false };
  const insertar = e.core
    .prepare(
      `INSERT INTO interfaces (id, name, kind, description, status, source_url, source_checked_on, confidence, notes, is_demo, version, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, NULL)`,
    )
    .bind(
      datos.id,
      datos.name,
      datos.kind,
      datos.description,
      datos.status,
      datos.source_url,
      datos.source_checked_on,
      datos.confidence,
      datos.notes,
      iso(ahora),
    );
  try {
    await e.core.batch([
      insertar,
      await e.auditar({
        actorId: e.actorId,
        accion: 'interfaz.crear',
        entidad: 'interfaz',
        entidadId: datos.id,
        despues,
        donde: { sql: 'changes() = 1', valores: [] },
      }),
      marcaReindexado(e.core, 'interface', datos.id, ahora),
    ]);
  } catch (error) {
    if (esUnica(error))
      return fallo('duplicada', 'Ya existe una interfaz con ese identificador.', { campo: 'id', existente: datos.id });
    throw error;
  }
  const indicePendiente = await drenarReindexados(e);
  return { ok: true, id: datos.id, version: 0, indicePendiente };
}

function datosEditables(d: DatosInterfaz) {
  return {
    name: d.name,
    kind: d.kind,
    description: d.description,
    status: d.status,
    source_url: d.source_url,
    source_checked_on: d.source_checked_on,
    confidence: d.confidence,
    notes: d.notes,
  };
}

export async function editarInterfaz(
  e: Escritor,
  id: string,
  versionEsperada: number,
  entrada: DatosInterfaz,
): Promise<Resultado> {
  const datos = { ...entrada, kind: await tipoCanonico(e.core, entrada.kind) };
  const actual = await leerInterfazEdicion(e.core, id);
  if (actual && actual.deleted_at === null && actual.version === versionEsperada) {
    const mismo = (Object.keys(datosEditables(datos)) as (keyof DatosInterfaz)[]).every((k) => actual[k] === datos[k]);
    if (mismo) return { ok: true, id, version: actual.version, sinCambios: true, indicePendiente: false };
  }
  return cambiarInterfaz(e, id, versionEsperada, {
    accion: 'interfaz.editar',
    requiere: 'vigente',
    set: {
      sql: 'name = ?, kind = ?, description = ?, status = ?, source_url = ?, source_checked_on = ?, confidence = ?, notes = ?',
      valores: [
        datos.name,
        datos.kind,
        datos.description,
        datos.status,
        datos.source_url,
        datos.source_checked_on,
        datos.confidence,
        datos.notes,
      ],
    },
    despues: (antes) => ({ ...datosEditables(datos), version: antes.version + 1, baja: false }),
  });
}

export function bajaInterfaz(e: Escritor, id: string, versionEsperada: number): Promise<Resultado> {
  const ahora = iso(e.ahora());
  return cambiarInterfaz(e, id, versionEsperada, {
    accion: 'interfaz.baja',
    requiere: 'vigente',
    exigeSinUsos: true,
    set: { sql: 'deleted_at = ?', valores: [ahora] },
    despues: (antes) => ({ ...instantanea(antes), version: antes.version + 1, baja: true }),
  });
}

export function restaurarInterfaz(e: Escritor, id: string, versionEsperada: number): Promise<Resultado> {
  return cambiarInterfaz(e, id, versionEsperada, {
    accion: 'interfaz.restaurar',
    requiere: 'baja',
    set: { sql: 'deleted_at = NULL', valores: [] },
    despues: (antes) => ({ ...instantanea(antes), version: antes.version + 1, baja: false }),
  });
}

// --- Cotas ---------------------------------------------------------------------------------------------------------------

interface FilaCotaEdicion {
  id: number;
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
  is_demo: number;
  version: number;
  updated_at: string | null;
}
export const leerCotaEdicion = (core: AlmacenDatos, id: number) =>
  core
    .prepare(
      `SELECT id, subject_type, subject_id, key, value, value_min, value_max, unit, status, sources, confidence, checked_on, note, is_demo, version, updated_at
         FROM dimensions WHERE id = ?`,
    )
    .bind(id)
    .first<FilaCotaEdicion>();

const instantaneaCota = (f: FilaCotaEdicion) => ({
  subject_type: f.subject_type,
  subject_id: f.subject_id,
  key: f.key,
  value: f.value,
  value_min: f.value_min,
  value_max: f.value_max,
  unit: f.unit,
  status: f.status,
  sources: fuentesDe(f.sources),
  confidence: f.confidence,
  checked_on: f.checked_on,
  note: f.note,
  version: f.version,
});
const instantaneaDatosCota = (
  d: DatosCota,
  base: { subject_type: string; subject_id: string; key: string },
  version: number,
) => ({
  ...base,
  value: d.value,
  value_min: d.value_min,
  value_max: d.value_max,
  unit: d.unit,
  status: d.status,
  sources: d.sources,
  confidence: d.confidence,
  checked_on: d.checked_on,
  note: d.note,
  version,
});

/** Sujeto vivo: una interfaz o plataforma de baja no recibe cotas (sus datos desaparecen de lo público con ella). */
const SQL_SUJETO_VIVO = `(CASE d.subject_type
    WHEN 'interface' THEN NOT EXISTS (SELECT 1 FROM interfaces i WHERE i.id = d.subject_id AND i.deleted_at IS NOT NULL)
    WHEN 'platform' THEN NOT EXISTS (SELECT 1 FROM platforms p WHERE p.id = d.subject_id AND p.deleted_at IS NOT NULL)
    ELSE 1 END)`;

export async function crearCota(e: Escritor, datos: DatosCotaAlta): Promise<Resultado> {
  const existeSujeto =
    datos.subject_type === 'interface'
      ? 'SELECT 1 FROM interfaces WHERE id = ? AND deleted_at IS NULL'
      : 'SELECT 1 FROM platforms WHERE id = ? AND deleted_at IS NULL';
  const sujeto = await e.core.prepare(existeSujeto).bind(datos.subject_id).first();
  if (!sujeto) return fallo('sujeto', 'El sujeto no existe o está de baja.');
  const ahora = e.ahora();
  const base = { subject_type: datos.subject_type, subject_id: datos.subject_id, key: datos.key };
  const clave: FragmentoSql = {
    sql: 'SELECT CAST(id AS TEXT) FROM dimensions WHERE subject_type = ? AND subject_id = ? AND key = ?',
    valores: [datos.subject_type, datos.subject_id, datos.key],
  };
  let resultados: Awaited<ReturnType<AlmacenDatos['batch']>>;
  try {
    resultados = await e.core.batch([
      e.core
        .prepare(
          `INSERT INTO dimensions (subject_type, subject_id, key, value, value_min, value_max, unit, status, sources, confidence, checked_on, note, is_demo, version, updated_at)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT is_demo FROM ${datos.subject_type === 'interface' ? 'interfaces' : 'platforms'} WHERE id = ?), 0, ? WHERE EXISTS (${existeSujeto})`,
        )
        .bind(
          datos.subject_type,
          datos.subject_id,
          datos.key,
          datos.value,
          datos.value_min,
          datos.value_max,
          datos.unit,
          datos.status,
          JSON.stringify(datos.sources),
          datos.confidence,
          datos.checked_on,
          datos.note,
          datos.subject_id,
          iso(ahora),
          datos.subject_id,
        ),
      await e.auditar({
        actorId: e.actorId,
        accion: 'cota.crear',
        entidad: 'cota',
        entidadId: clave,
        despues: instantaneaDatosCota(datos, base, 0),
        donde: { sql: 'changes() = 1', valores: [] },
      }),
    ]);
  } catch (error) {
    if (esUnica(error)) {
      const ya = await e.core
        .prepare('SELECT id FROM dimensions WHERE subject_type = ? AND subject_id = ? AND key = ?')
        .bind(datos.subject_type, datos.subject_id, datos.key)
        .first<{ id: number }>();
      return fallo('duplicada', 'Ya existe esa medida para ese sujeto. Edítala en su ficha.', {
        campo: 'key',
        ...(ya ? { existente: String(ya.id) } : {}),
      });
    }
    throw error;
  }
  if ((resultados[0]?.meta.changes ?? 0) !== 1) return fallo('sujeto', 'El sujeto no existe o está de baja.');
  const id = String(resultados[0]?.meta.last_row_id ?? '');
  return { ok: true, id, version: 0, indicePendiente: false };
}

async function cambiarCota(
  e: Escritor,
  id: number,
  versionEsperada: number,
  accion: string,
  nuevosOFn: DatosCota | ((antes: FilaCotaEdicion) => DatosCota),
  validarAntes?: (antes: FilaCotaEdicion) => Fallo | null,
): Promise<Resultado> {
  const antes = await leerCotaEdicion(e.core, id);
  if (!antes) return fallo('no-existe', 'La cota no existe.');
  // Solo las cotas de interfaces y plataformas se editan en T3a; las de réplicas y piezas llegan con T4 (el formulario tampoco las ofrece).
  if (!(SUJETOS_EDITABLES as readonly string[]).includes(antes.subject_type))
    return fallo('estado', 'Las cotas de este tipo de registro aún no se pueden editar desde la Trastienda.');
  const invalido = validarAntes?.(antes);
  if (invalido) return invalido;
  if (antes.version !== versionEsperada) return fallo('conflicto', MENSAJE_CONFLICTO);
  const nuevos = typeof nuevosOFn === 'function' ? nuevosOFn(antes) : nuevosOFn;
  const vivo = await e.core
    .prepare(`SELECT ${SQL_SUJETO_VIVO} AS vivo FROM dimensions d WHERE d.id = ?`)
    .bind(id)
    .first<{ vivo: number }>();
  if (!vivo?.vivo) return fallo('sujeto', 'El sujeto de la cota está de baja. Restáurala antes de editar sus cotas.');
  const condicion: FragmentoSql = {
    sql: `EXISTS (SELECT 1 FROM dimensions d WHERE d.id = ? AND d.version = ? AND ${SQL_SUJETO_VIVO})`,
    valores: [id, versionEsperada],
  };
  const ahora = e.ahora();
  const base = { subject_type: antes.subject_type, subject_id: antes.subject_id, key: antes.key };
  const resultados = await e.core.batch([
    await e.auditar({
      actorId: e.actorId,
      accion,
      entidad: 'cota',
      entidadId: String(id),
      antes: instantaneaCota(antes),
      despues: instantaneaDatosCota(nuevos, base, antes.version + 1),
      donde: condicion,
    }),
    e.core
      .prepare(
        `UPDATE dimensions AS d SET value = ?, value_min = ?, value_max = ?, unit = ?, status = ?, sources = ?, confidence = ?, checked_on = ?, note = ?,
                version = version + 1, updated_at = ?
          WHERE d.id = ? AND d.version = ? AND ${SQL_SUJETO_VIVO}`,
      )
      .bind(
        nuevos.value,
        nuevos.value_min,
        nuevos.value_max,
        nuevos.unit,
        nuevos.status,
        JSON.stringify(nuevos.sources),
        nuevos.confidence,
        nuevos.checked_on,
        nuevos.note,
        iso(ahora),
        id,
        versionEsperada,
      ),
  ]);
  if ((resultados[1]?.meta.changes ?? 0) !== 1) {
    const ahoraFila = await leerCotaEdicion(e.core, id);
    if (!ahoraFila) return fallo('no-existe', 'La cota no existe.');
    if (ahoraFila.version !== versionEsperada) return fallo('conflicto', MENSAJE_CONFLICTO);
    return fallo('sujeto', 'El sujeto de la cota está de baja.');
  }
  return { ok: true, id: String(id), version: versionEsperada + 1, indicePendiente: false };
}

/**
 * Regla de honestidad de la fecha de comprobación (replanteada tras el informe de UX, B2): la fecha dice CUÁNDO se comprobó el dato,
 * así que lo que no se puede hacer es cambiar la medida o la fuente conservando la fecha de una comprobación ANTERIOR (sería decir
 * que el dato nuevo se miró un día en que no se miró). Antes se exigía «fecha distinta», lo que impedía corregir dos veces el mismo
 * día (la única fecha distinta era futura). Ahora:
 *   - la fecha nunca es futura (la valida Zod con el reloj del servidor);
 *   - si cambian valor o fuentes, la fecha no puede ser anterior a la ya guardada;
 *   - si cambian valor o fuentes y la fecha sigue siendo la guardada y es de un día pasado, el servidor la pone en HOY (el cambio
 *     se está comprobando ahora) y el aviso de guardado enseña ese cambio de fecha;
 *   - si la fecha guardada ya es de hoy, se acepta igual: una segunda corrección el mismo día es legítima.
 */
function cambiaElDato(antes: FilaCotaEdicion, datos: DatosCota): boolean {
  return (
    antes.status !== 'pending' &&
    (antes.value !== datos.value ||
      antes.value_min !== datos.value_min ||
      antes.value_max !== datos.value_max ||
      JSON.stringify(fuentesDe(antes.sources)) !== JSON.stringify(datos.sources))
  );
}

export function editarCota(e: Escritor, id: number, versionEsperada: number, datos: DatosCota): Promise<Resultado> {
  const hoy = hoyDe(e.ahora());
  return cambiarCota(
    e,
    id,
    versionEsperada,
    'cota.editar',
    (antes) =>
      cambiaElDato(antes, datos) &&
      antes.checked_on !== null &&
      datos.checked_on === antes.checked_on &&
      antes.checked_on < hoy
        ? { ...datos, checked_on: hoy }
        : datos,
    (antes) => {
      if (antes.unit !== datos.unit)
        return fallo('campo', 'La unidad no se puede cambiar: crea otra cota con la unidad correcta.', {
          campo: 'unit',
        });
      if (
        cambiaElDato(antes, datos) &&
        antes.checked_on !== null &&
        datos.checked_on !== null &&
        datos.checked_on < antes.checked_on
      )
        return fallo(
          'campo',
          `Has cambiado la medida o la fuente: la fecha no puede ser anterior a la última comprobación (${antes.checked_on}). Usa la de hoy.`,
          { campo: 'checked_on' },
        );
      return null;
    },
  );
}

/** «Sin dato»: vacía valor, fuente, confianza y fecha (lo que exige el CHECK) y deja el motivo en la nota. La unidad se conserva. */
export function marcarCotaPendiente(
  e: Escritor,
  id: number,
  versionEsperada: number,
  motivo: string,
): Promise<Resultado> {
  return cambiarCota(
    e,
    id,
    versionEsperada,
    'cota.pendiente',
    (antes) => ({
      value: null,
      value_min: null,
      value_max: null,
      unit: antes.unit as DatosCota['unit'],
      status: 'pending',
      sources: [],
      confidence: null,
      checked_on: null,
      note: motivo,
    }),
    (antes) => (antes.status === 'pending' ? fallo('estado', 'La cota ya está sin dato.') : null),
  );
}

// --- Búsqueda -------------------------------------------------------------------------------------------------------------

/**
 * Reindexa UNA interfaz en `search_catalog`: borra su fila y la vuelve a insertar con el estado actual de `core` (una interfaz de
 * baja solo se borra). Idempotente: se puede repetir sin efectos. Lanza si la base de búsqueda falla.
 */
export async function reindexarInterfaz(core: AlmacenDatos, busqueda: AlmacenDatos, id: string): Promise<void> {
  const f = await leerInterfazEdicion(core, id);
  const sentencias = [
    busqueda.prepare("DELETE FROM search_catalog WHERE kind = 'interface' AND entity_id = ?").bind(id),
  ];
  if (f && f.deleted_at === null) {
    sentencias.push(
      busqueda
        .prepare(
          "INSERT INTO search_catalog (kind, entity_id, is_demo, name, brand, model, aliases) VALUES ('interface', ?, ?, ?, '', '', ?)",
        )
        .bind(id, f.is_demo === 1 ? '1' : '0', f.name, f.kind ?? ''),
    );
  }
  await busqueda.batch(sentencias);
}

export const MAX_REINDEXADOS_POR_VEZ = 20;

/**
 * Procesa las marcas pendientes (las más antiguas primero). Devuelve `true` si quedó alguna sin resolver. Un fallo de la base de
 * búsqueda NUNCA tumba la escritura que ya se guardó: la marca queda para el siguiente intento.
 */
export async function drenarReindexados(e: Pick<Escritor, 'core' | 'busqueda'>): Promise<boolean> {
  try {
    return await drenar(e);
  } catch (error) {
    // El cambio ya está guardado y auditado: un fallo aquí solo deja el índice pendiente, nunca un «no se guardó».
    console.error('trastienda: no se pudo drenar el reindexado', error instanceof Error ? error.name : typeof error);
    return true;
  }
}

async function drenar(e: Pick<Escritor, 'core' | 'busqueda'>): Promise<boolean> {
  const marcas = await e.core
    .prepare('SELECT kind, entity_id, requested_at FROM reindex_pending ORDER BY requested_at, entity_id LIMIT ?')
    .bind(MAX_REINDEXADOS_POR_VEZ)
    .all<{ kind: string; entity_id: string; requested_at: string }>();
  let quedan = false;
  for (const m of marcas.results) {
    try {
      if (m.kind === 'interface') await reindexarInterfaz(e.core, e.busqueda, m.entity_id);
      else if (m.kind === 'platform') await reindexarPlataforma(e.core, e.busqueda, m.entity_id);
      else if (m.kind === 'part') await reindexarPieza(e.core, e.busqueda, m.entity_id);
      // Se borra solo si nadie la ha renovado mientras tanto (una escritura nueva cambia `requested_at`).
      await e.core
        .prepare('DELETE FROM reindex_pending WHERE kind = ? AND entity_id = ? AND requested_at = ?')
        .bind(m.kind, m.entity_id, m.requested_at)
        .run();
    } catch (error) {
      quedan = true;
      console.error('trastienda: reindexado pendiente', m.kind, error instanceof Error ? error.name : typeof error);
    }
  }
  const restantes = await e.core.prepare('SELECT COUNT(*) AS n FROM reindex_pending').bind().first<{ n: number }>();
  return quedan || (restantes?.n ?? 0) > 0;
}
