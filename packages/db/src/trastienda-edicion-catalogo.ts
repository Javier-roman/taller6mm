// Escritura de PLATAFORMAS y PIEZAS desde la Trastienda (T3b). Reutiliza las reglas de T3a (docs/runbooks/trastienda-edicion.md):
//   1. ATÓMICO: el cambio y su fila de `audit_log` van en el MISMO batch; si falla la auditoría, el cambio no se guarda.
//   2. CONCURRENCIA OPTIMISTA por `version`: todas las sentencias del batch son condicionales a la misma versión de partida.
//   3. SIN BORRADOS: baja lógica (`deleted_at`) y restauración, las dos auditadas.
//   4. INTEGRIDAD: nada que tenga relaciones, réplicas o modelos «vivos» apoyados en ello se da de baja, y ningún registro apunta a
//      otro dado de baja (`trastienda-integridad.ts`). Las guardas van DENTRO del batch y, antes, como lectura que explica el motivo.
//   5. BÚSQUEDA: marca en `reindex_pending` dentro de la transacción y reindexado después (reintentable).
// La mecánica de los tres tipos de cambio (editar, baja, restaurar) es una sola (`cambiar`), guiada por una configuración cerrada por
// entidad: tabla, auditoría, índice y guardas de uso. `cambiarInterfaz` de T3a se deja como está.
import type { AlmacenDatos, SentenciaEnlazada } from '@taller6mm/platform';
import {
  drenarReindexados,
  type Escritor,
  esUnica,
  type Fallo,
  type FragmentoSql,
  fallo,
  iso,
  MENSAJE_CONFLICTO,
  marcaReindexado,
  type Resultado,
} from './trastienda-edicion.ts';
import { comprobarExtremos, extremoVivo, type TipoExtremo, todosVivos } from './trastienda-integridad.ts';
import type { DatosPieza, DatosPiezaAlta, DatosPlataforma, DatosPlataformaAlta } from './trastienda-validacion.ts';

/** Lista guardada como JSON (mecanismos, variantes): una fila corrupta se lee vacía, nunca revienta. */
function listaDe(texto: string | null): string[] {
  try {
    const j: unknown = JSON.parse(texto ?? '[]');
    return Array.isArray(j) ? j.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

// --- Mecánica común ------------------------------------------------------------------------------------------------------

interface FilaBase {
  id: string;
  version: number;
  deleted_at: string | null;
}
interface Configuracion<F extends FilaBase> {
  readonly tabla: 'platforms' | 'parts';
  /** Valor de `audit_log.entidad` (contrato con T2: `ENTIDAD_AUDITORIA`). */
  readonly entidad: 'plataforma' | 'pieza';
  /** Clave de `reindex_pending` y de `search_catalog`. */
  readonly kind: 'platform' | 'part';
  readonly articulo: string;
  readonly leer: (core: AlmacenDatos, id: string) => Promise<F | null>;
  readonly instantanea: (f: F) => unknown;
  /** «Sin usos» en SQL (para el batch) y su recuento (para decirle a la persona qué lo bloquea). */
  readonly sinUsos: (id: string) => FragmentoSql;
  readonly usos: (core: AlmacenDatos, id: string) => Promise<Record<string, number>>;
  readonly textoUsos: (u: Record<string, number>) => string;
}

interface Operacion<F extends FilaBase> {
  readonly accion: string;
  readonly requiere: 'vigente' | 'baja';
  /** SET adicional (sin `version` ni `updated_at`). */
  readonly set: FragmentoSql;
  readonly despues: (antes: F) => unknown;
  readonly exigeSinUsos?: boolean;
  /** Referencias que tienen que estar vivas para guardar (familia, pozo de cargador…): en SQL y como comprobación previa. */
  readonly referencias?: (antes: F) => { sql: FragmentoSql; comprobar: () => Promise<Fallo | null> };
}

async function cambiar<F extends FilaBase>(
  e: Escritor,
  cfg: Configuracion<F>,
  id: string,
  versionEsperada: number,
  op: Operacion<F>,
): Promise<Resultado> {
  const antes = await cfg.leer(e.core, id);
  if (!antes) return fallo('no-existe', `${cfg.articulo} no existe.`);
  const estaDeBaja = antes.deleted_at !== null;
  if (op.requiere === 'vigente' && estaDeBaja)
    return fallo('estado', `${cfg.articulo} está dada de baja. Restáurala antes de editarla.`);
  if (op.requiere === 'baja' && !estaDeBaja) return fallo('estado', `${cfg.articulo} no está dada de baja.`);
  if (antes.version !== versionEsperada) return fallo('conflicto', MENSAJE_CONFLICTO);
  const refs = op.referencias?.(antes);
  if (refs) {
    const invalido = await refs.comprobar();
    if (invalido) return invalido;
  }
  if (op.exigeSinUsos) {
    const bloqueo = await bloqueoPorUsos(e.core, cfg, id);
    if (bloqueo) return bloqueo;
  }
  const estadoSql = op.requiere === 'vigente' ? 'deleted_at IS NULL' : 'deleted_at IS NOT NULL';
  const sinUsos = op.exigeSinUsos ? cfg.sinUsos(id) : { sql: '1', valores: [] };
  const extra = refs?.sql ?? { sql: '1', valores: [] };
  const condicion: FragmentoSql = {
    sql: `EXISTS (SELECT 1 FROM ${cfg.tabla} WHERE id = ? AND version = ? AND ${estadoSql}) AND (${sinUsos.sql}) AND (${extra.sql})`,
    valores: [id, versionEsperada, ...sinUsos.valores, ...extra.valores],
  };
  const ahora = e.ahora();
  const sentencias: SentenciaEnlazada[] = [
    await e.auditar({
      actorId: e.actorId,
      accion: op.accion,
      entidad: cfg.entidad,
      entidadId: id,
      antes: cfg.instantanea(antes),
      despues: op.despues(antes),
      donde: condicion,
    }),
    marcaReindexado(e.core, cfg.kind, id, ahora),
    e.core
      .prepare(
        `UPDATE ${cfg.tabla} SET ${op.set.sql}, version = version + 1, updated_at = ?
          WHERE id = ? AND version = ? AND ${estadoSql} AND (${sinUsos.sql}) AND (${extra.sql})`,
      )
      .bind(...op.set.valores, iso(ahora), id, versionEsperada, ...sinUsos.valores, ...extra.valores),
  ];
  const resultados = await e.core.batch(sentencias);
  if ((resultados[2]?.meta.changes ?? 0) !== 1) {
    // Nada se escribió (ni cambio, ni auditoría, ni marca): se averigua por qué para decírselo a la persona.
    const ahoraFila = await cfg.leer(e.core, id);
    if (!ahoraFila) return fallo('no-existe', `${cfg.articulo} no existe.`);
    if (ahoraFila.version !== versionEsperada) return fallo('conflicto', MENSAJE_CONFLICTO);
    if (op.exigeSinUsos) {
      const bloqueo = await bloqueoPorUsos(e.core, cfg, id);
      if (bloqueo) return bloqueo;
    }
    if (refs) {
      const invalido = await refs.comprobar();
      if (invalido) return invalido;
    }
    return fallo('estado', `El estado de ${cfg.articulo.toLowerCase()} ha cambiado. Recarga la página.`);
  }
  const indicePendiente = await drenarReindexados(e);
  return { ok: true, id, version: versionEsperada + 1, indicePendiente };
}

async function bloqueoPorUsos<F extends FilaBase>(
  core: AlmacenDatos,
  cfg: Configuracion<F>,
  id: string,
): Promise<Fallo | null> {
  const u = await cfg.usos(core, id);
  if (Object.values(u).every((n) => n === 0)) return null;
  const que = cfg.entidad === 'plataforma' ? 'la plataforma' : 'la pieza';
  return fallo('en-uso', `No se puede dar de baja ${que}: tiene ${cfg.textoUsos(u)}. Quita primero eso.`, {
    bloqueos: u,
  });
}

/** Una referencia (familia, marca, pozo) que debe existir y estar viva: da el error ligado a SU campo del formulario. */
async function referenciaComoCampo(
  core: AlmacenDatos,
  tipo: TipoExtremo,
  id: string | null,
  campo: string,
): Promise<Fallo | null> {
  if (id === null) return null;
  const f = extremoVivo(tipo, id);
  const vivo = await core
    .prepare(`SELECT ${f.sql} AS vivo`)
    .bind(...f.valores)
    .first<{ vivo: number }>();
  if (vivo?.vivo === 1) return null;
  const m = await comprobarExtremos(core, [{ tipo, id }]);
  return fallo('campo', m?.mensaje ?? 'La opción elegida ya no existe. Elige otra de la lista.', { campo });
}

// --- Plataformas ---------------------------------------------------------------------------------------------------------

export interface FilaPlataformaEdicion extends FilaBase {
  name: string;
  family_id: string;
  mechanisms: string;
  variants: string;
  magazine_well_interface_id: string | null;
  status: string;
  source_url: string | null;
  source_checked_on: string | null;
  confidence: string | null;
  notes: string | null;
  is_demo: number;
  updated_at: string | null;
}
export const leerPlataformaEdicion = (core: AlmacenDatos, id: string) =>
  core
    .prepare(
      `SELECT id, name, family_id, mechanisms, variants, magazine_well_interface_id, status, source_url, source_checked_on,
              confidence, notes, is_demo, version, updated_at, deleted_at FROM platforms WHERE id = ?`,
    )
    .bind(id)
    .first<FilaPlataformaEdicion>();

const instantaneaPlataforma = (f: FilaPlataformaEdicion) => ({
  name: f.name,
  family_id: f.family_id,
  mechanisms: listaDe(f.mechanisms),
  variants: listaDe(f.variants),
  magazine_well_interface_id: f.magazine_well_interface_id,
  status: f.status,
  source_url: f.source_url,
  source_checked_on: f.source_checked_on,
  confidence: f.confidence,
  notes: f.notes,
  version: f.version,
  baja: f.deleted_at !== null,
});
const datosDePlataforma = (d: DatosPlataforma, version: number, baja: boolean) => ({
  name: d.name,
  family_id: d.family_id,
  mechanisms: d.mechanisms,
  variants: d.variants,
  magazine_well_interface_id: d.magazine_well_interface_id,
  status: d.status,
  source_url: d.source_url,
  source_checked_on: d.source_checked_on,
  confidence: d.confidence,
  notes: d.notes,
  version,
  baja,
});

/** Réplicas y relaciones con interfaces apoyadas en una plataforma: mientras haya alguna, no se da de baja. */
export async function usosDePlataforma(
  core: AlmacenDatos,
  id: string,
): Promise<{ replicas: number; relaciones: number }> {
  const f = await core
    .prepare(
      `SELECT (SELECT COUNT(*) FROM replicas WHERE platform_id = ?1) AS replicas,
              (SELECT COUNT(*) FROM platform_interfaces WHERE platform_id = ?1) AS relaciones`,
    )
    .bind(id)
    .first<{ replicas: number; relaciones: number }>();
  return { replicas: f?.replicas ?? 0, relaciones: f?.relaciones ?? 0 };
}
const CFG_PLATAFORMA: Configuracion<FilaPlataformaEdicion> = {
  tabla: 'platforms',
  entidad: 'plataforma',
  kind: 'platform',
  articulo: 'La plataforma',
  leer: leerPlataformaEdicion,
  instantanea: instantaneaPlataforma,
  sinUsos: (id) => ({
    sql: 'NOT EXISTS (SELECT 1 FROM replicas WHERE platform_id = ?) AND NOT EXISTS (SELECT 1 FROM platform_interfaces WHERE platform_id = ?)',
    valores: [id, id],
  }),
  usos: usosDePlataforma,
  textoUsos: (u) =>
    [
      u['replicas'] ? plural(u['replicas'], 'réplica', 'réplicas') : '',
      u['relaciones'] ? plural(u['relaciones'], 'relación con una interfaz', 'relaciones con interfaces') : '',
    ]
      .filter(Boolean)
      .join(' y '),
};

/** Familia y pozo de cargador de una plataforma: vivos en SQL (dentro del batch) y como error de campo (antes). */
const referenciasPlataforma = (d: { family_id: string; magazine_well_interface_id: string | null }) => ({
  sql: todosVivos([
    extremoVivo('platform_family', d.family_id),
    ...(d.magazine_well_interface_id ? [extremoVivo('interface', d.magazine_well_interface_id)] : []),
  ]),
  comprobar: async (core: AlmacenDatos) =>
    (await referenciaComoCampo(core, 'platform_family', d.family_id, 'family_id')) ??
    (await referenciaComoCampo(core, 'interface', d.magazine_well_interface_id, 'magazine_well_interface_id')),
});

export async function crearPlataforma(e: Escritor, d: DatosPlataformaAlta): Promise<Resultado> {
  const refs = referenciasPlataforma(d);
  const invalido = await refs.comprobar(e.core);
  if (invalido) return invalido;
  const ahora = e.ahora();
  let resultados: Awaited<ReturnType<AlmacenDatos['batch']>>;
  try {
    resultados = await e.core.batch([
      e.core
        .prepare(
          `INSERT INTO platforms (id, name, family_id, mechanisms, variants, magazine_well_interface_id, status, source_url, source_checked_on, confidence, notes, is_demo, version, updated_at, deleted_at)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, NULL WHERE ${refs.sql.sql}`,
        )
        .bind(
          d.id,
          d.name,
          d.family_id,
          JSON.stringify(d.mechanisms),
          JSON.stringify(d.variants),
          d.magazine_well_interface_id,
          d.status,
          d.source_url,
          d.source_checked_on,
          d.confidence,
          d.notes,
          iso(ahora),
          ...refs.sql.valores,
        ),
      await e.auditar({
        actorId: e.actorId,
        accion: 'plataforma.crear',
        entidad: 'plataforma',
        entidadId: d.id,
        despues: datosDePlataforma(d, 0, false),
        donde: { sql: 'changes() = 1', valores: [] },
      }),
      marcaReindexado(e.core, 'platform', d.id, ahora),
    ]);
  } catch (error) {
    if (esUnica(error))
      return fallo('duplicada', 'Ya existe una plataforma con ese identificador.', { campo: 'id', existente: d.id });
    throw error;
  }
  if ((resultados[0]?.meta.changes ?? 0) !== 1)
    return (
      (await refs.comprobar(e.core)) ?? fallo('estado', 'No se ha podido crear la plataforma. Inténtalo de nuevo.')
    );
  const indicePendiente = await drenarReindexados(e);
  return { ok: true, id: d.id, version: 0, indicePendiente };
}

const editablesPlataforma = (d: DatosPlataforma | FilaPlataformaEdicion) => ({
  name: d.name,
  family_id: d.family_id,
  mechanisms: JSON.stringify(typeof d.mechanisms === 'string' ? listaDe(d.mechanisms) : d.mechanisms),
  variants: JSON.stringify(typeof d.variants === 'string' ? listaDe(d.variants) : d.variants),
  magazine_well_interface_id: d.magazine_well_interface_id,
  status: d.status,
  source_url: d.source_url,
  source_checked_on: d.source_checked_on,
  confidence: d.confidence,
  notes: d.notes,
});

export async function editarPlataforma(
  e: Escritor,
  id: string,
  versionEsperada: number,
  d: DatosPlataforma,
): Promise<Resultado> {
  const actual = await leerPlataformaEdicion(e.core, id);
  if (actual && actual.deleted_at === null && actual.version === versionEsperada) {
    const nuevo = editablesPlataforma(d);
    const viejo = editablesPlataforma(actual);
    if ((Object.keys(nuevo) as (keyof typeof nuevo)[]).every((k) => nuevo[k] === viejo[k]))
      return { ok: true, id, version: actual.version, sinCambios: true, indicePendiente: false };
    // «Verificada» dice que alguien comprobó estos datos contra la fuente en esa fecha: si cambian los datos (o la URL) y la fecha
    // se queda igual, la ficha seguiría afirmando una comprobación que no los cubrió (ADR-0011).
    const sustantivos = [
      'name',
      'family_id',
      'mechanisms',
      'variants',
      'magazine_well_interface_id',
      'source_url',
    ] as const;
    if (
      actual.status === 'verified' &&
      d.status === 'verified' &&
      nuevo.source_checked_on === viejo.source_checked_on &&
      sustantivos.some((k) => nuevo[k] !== viejo[k])
    )
      return fallo(
        'campo',
        'Has cambiado datos de una plataforma verificada: vuelve a comprobar la fuente y actualiza la fecha, o márcala como pendiente.',
        { campo: 'source_checked_on' },
      );
  }
  const refs = referenciasPlataforma(d);
  return cambiar(e, CFG_PLATAFORMA, id, versionEsperada, {
    accion: 'plataforma.editar',
    requiere: 'vigente',
    set: {
      sql: 'name = ?, family_id = ?, mechanisms = ?, variants = ?, magazine_well_interface_id = ?, status = ?, source_url = ?, source_checked_on = ?, confidence = ?, notes = ?',
      valores: [
        d.name,
        d.family_id,
        JSON.stringify(d.mechanisms),
        JSON.stringify(d.variants),
        d.magazine_well_interface_id,
        d.status,
        d.source_url,
        d.source_checked_on,
        d.confidence,
        d.notes,
      ],
    },
    despues: (antes) => datosDePlataforma(d, antes.version + 1, false),
    referencias: () => ({ sql: refs.sql, comprobar: () => refs.comprobar(e.core) }),
  });
}

export const bajaPlataforma = (e: Escritor, id: string, versionEsperada: number): Promise<Resultado> =>
  cambiar(e, CFG_PLATAFORMA, id, versionEsperada, {
    accion: 'plataforma.baja',
    requiere: 'vigente',
    exigeSinUsos: true,
    set: { sql: 'deleted_at = ?', valores: [iso(e.ahora())] },
    despues: (antes) => ({ ...instantaneaPlataforma(antes), version: antes.version + 1, baja: true }),
  });

/** Restaurar NO resucita un enlace a algo muerto: su familia y su pozo de cargador tienen que seguir vivos. */
export const restaurarPlataforma = (e: Escritor, id: string, versionEsperada: number): Promise<Resultado> =>
  cambiar(e, CFG_PLATAFORMA, id, versionEsperada, {
    accion: 'plataforma.restaurar',
    requiere: 'baja',
    set: { sql: 'deleted_at = NULL', valores: [] },
    despues: (antes) => ({ ...instantaneaPlataforma(antes), version: antes.version + 1, baja: false }),
    referencias: (antes) => {
      const refs = referenciasPlataforma(antes);
      return { sql: refs.sql, comprobar: () => refs.comprobar(e.core) };
    },
  });

// --- Piezas --------------------------------------------------------------------------------------------------------------

export interface FilaPiezaEdicion extends FilaBase {
  name: string;
  display_name: string | null;
  kind: string;
  brand_id: string | null;
  part_family_id: string | null;
  notes: string | null;
  level: string;
  pose_of: string | null;
  is_demo: number;
  updated_at: string | null;
}
export const leerPiezaEdicion = (core: AlmacenDatos, id: string) =>
  core
    .prepare(
      `SELECT id, name, display_name, kind, brand_id, part_family_id, notes, level, pose_of, is_demo, version, updated_at, deleted_at
         FROM parts WHERE id = ?`,
    )
    .bind(id)
    .first<FilaPiezaEdicion>();

const instantaneaPieza = (f: FilaPiezaEdicion) => ({
  name: f.name,
  display_name: f.display_name,
  kind: f.kind,
  brand_id: f.brand_id,
  part_family_id: f.part_family_id,
  notes: f.notes,
  version: f.version,
  baja: f.deleted_at !== null,
});
const datosDePieza = (d: DatosPieza, version: number, baja: boolean) => ({
  name: d.name,
  display_name: d.display_name,
  kind: d.kind,
  brand_id: d.brand_id,
  part_family_id: d.part_family_id,
  notes: d.notes,
  version,
  baja,
});

/** Relaciones, poses vigentes y modelos (activos) apoyados en una pieza: mientras haya alguno, no se da de baja. */
export async function usosDePieza(
  core: AlmacenDatos,
  id: string,
): Promise<{ relaciones: number; poses: number; modelos: number }> {
  const f = await core
    .prepare(
      `SELECT (SELECT COUNT(*) FROM part_interfaces WHERE part_id = ?1) AS relaciones,
              (SELECT COUNT(*) FROM parts WHERE pose_of = ?1 AND deleted_at IS NULL) AS poses,
              (SELECT COUNT(*) FROM assets WHERE part_id = ?1) AS modelos`,
    )
    .bind(id)
    .first<{ relaciones: number; poses: number; modelos: number }>();
  return { relaciones: f?.relaciones ?? 0, poses: f?.poses ?? 0, modelos: f?.modelos ?? 0 };
}
const CFG_PIEZA: Configuracion<FilaPiezaEdicion> = {
  tabla: 'parts',
  entidad: 'pieza',
  kind: 'part',
  articulo: 'La pieza',
  leer: leerPiezaEdicion,
  instantanea: instantaneaPieza,
  sinUsos: (id) => ({
    sql: `NOT EXISTS (SELECT 1 FROM part_interfaces WHERE part_id = ?) AND NOT EXISTS (SELECT 1 FROM parts c WHERE c.pose_of = ? AND c.deleted_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM assets WHERE part_id = ?)`,
    valores: [id, id, id],
  }),
  usos: usosDePieza,
  textoUsos: (u) =>
    [
      u['relaciones'] ? plural(u['relaciones'], 'relación con una interfaz', 'relaciones con interfaces') : '',
      u['poses'] ? plural(u['poses'], 'pose', 'poses') : '',
      u['modelos'] ? plural(u['modelos'], 'modelo', 'modelos') : '',
    ]
      .filter(Boolean)
      .join(', '),
};

const referenciasPieza = (d: { brand_id: string | null; part_family_id: string | null; pose_of?: string | null }) => ({
  sql: todosVivos([
    ...(d.brand_id ? [extremoVivo('brand', d.brand_id)] : []),
    ...(d.part_family_id ? [extremoVivo('part_family', d.part_family_id)] : []),
    // Una pose no puede volver a la vida colgando de una pieza madre que se dio de baja mientras tanto.
    ...(d.pose_of ? [extremoVivo('part', d.pose_of)] : []),
  ]),
  comprobar: async (core: AlmacenDatos) => {
    if (d.pose_of) {
      const madre = await comprobarExtremos(core, [{ tipo: 'part', id: d.pose_of }]);
      if (madre)
        return fallo('estado', `No se puede restaurar: ${madre.mensaje} Restaura primero la pieza de la que es pose.`);
    }
    return (
      (await referenciaComoCampo(core, 'brand', d.brand_id, 'brand_id')) ??
      (await referenciaComoCampo(core, 'part_family', d.part_family_id, 'part_family_id'))
    );
  },
});

export async function crearPieza(e: Escritor, d: DatosPiezaAlta): Promise<Resultado> {
  const refs = referenciasPieza(d);
  const invalido = await refs.comprobar(e.core);
  if (invalido) return invalido;
  const ahora = e.ahora();
  let resultados: Awaited<ReturnType<AlmacenDatos['batch']>>;
  try {
    resultados = await e.core.batch([
      e.core
        .prepare(
          `INSERT INTO parts (id, name, display_name, kind, brand_id, part_family_id, notes, level, is_demo, version, updated_at, deleted_at)
           SELECT ?, ?, ?, ?, ?, ?, ?, 'T0', 0, 0, ?, NULL WHERE ${refs.sql.sql}`,
        )
        .bind(
          d.id,
          d.name,
          d.display_name,
          d.kind,
          d.brand_id,
          d.part_family_id,
          d.notes,
          iso(ahora),
          ...refs.sql.valores,
        ),
      await e.auditar({
        actorId: e.actorId,
        accion: 'pieza.crear',
        entidad: 'pieza',
        entidadId: d.id,
        despues: datosDePieza(d, 0, false),
        donde: { sql: 'changes() = 1', valores: [] },
      }),
      marcaReindexado(e.core, 'part', d.id, ahora),
    ]);
  } catch (error) {
    if (esUnica(error))
      return fallo('duplicada', 'Ya existe una pieza con ese identificador.', { campo: 'id', existente: d.id });
    throw error;
  }
  if ((resultados[0]?.meta.changes ?? 0) !== 1)
    return (await refs.comprobar(e.core)) ?? fallo('estado', 'No se ha podido crear la pieza. Inténtalo de nuevo.');
  const indicePendiente = await drenarReindexados(e);
  return { ok: true, id: d.id, version: 0, indicePendiente };
}

export async function editarPieza(e: Escritor, id: string, versionEsperada: number, d: DatosPieza): Promise<Resultado> {
  const actual = await leerPiezaEdicion(e.core, id);
  if (actual && actual.deleted_at === null && actual.version === versionEsperada) {
    const mismo = (['name', 'display_name', 'kind', 'brand_id', 'part_family_id', 'notes'] as const).every(
      (k) => actual[k] === d[k],
    );
    if (mismo) return { ok: true, id, version: actual.version, sinCambios: true, indicePendiente: false };
  }
  const refs = referenciasPieza(d);
  return cambiar(e, CFG_PIEZA, id, versionEsperada, {
    accion: 'pieza.editar',
    requiere: 'vigente',
    set: {
      sql: 'name = ?, display_name = ?, kind = ?, brand_id = ?, part_family_id = ?, notes = ?',
      valores: [d.name, d.display_name, d.kind, d.brand_id, d.part_family_id, d.notes],
    },
    despues: (antes) => datosDePieza(d, antes.version + 1, false),
    referencias: () => ({ sql: refs.sql, comprobar: () => refs.comprobar(e.core) }),
  });
}

export const bajaPieza = (e: Escritor, id: string, versionEsperada: number): Promise<Resultado> =>
  cambiar(e, CFG_PIEZA, id, versionEsperada, {
    accion: 'pieza.baja',
    requiere: 'vigente',
    exigeSinUsos: true,
    set: { sql: 'deleted_at = ?', valores: [iso(e.ahora())] },
    despues: (antes) => ({ ...instantaneaPieza(antes), version: antes.version + 1, baja: true }),
  });

export const restaurarPieza = (e: Escritor, id: string, versionEsperada: number): Promise<Resultado> =>
  cambiar(e, CFG_PIEZA, id, versionEsperada, {
    accion: 'pieza.restaurar',
    requiere: 'baja',
    set: { sql: 'deleted_at = NULL', valores: [] },
    despues: (antes) => ({ ...instantaneaPieza(antes), version: antes.version + 1, baja: false }),
    referencias: (antes) => {
      const refs = referenciasPieza(antes);
      return { sql: refs.sql, comprobar: () => refs.comprobar(e.core) };
    },
  });
