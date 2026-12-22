// Consultas de LECTURA de la Trastienda (T2): listas con filtro, orden y paginación hechos siempre en SQL (nunca se carga
// el catálogo entero para filtrar en memoria) y fichas con sus relaciones, cotas e historial. Reciben la base por parámetro
// (D1 o SQLite de Node, vía `LectorDatos`), usan solo parámetros enlazados y no escriben nada: la edición llega con T3.
//
// Seguridad de las consultas: el SQL de cada entidad es una constante del código. Lo que viene de la URL entra SIEMPRE como
// valor enlazado (`?`) o, en el orden, como clave de una lista cerrada que se traduce a un fragmento fijo. El texto de búsqueda
// se escapa para `LIKE … ESCAPE '\'`. Limitación conocida: `LIKE` de SQLite solo ignora mayúsculas en ASCII («é» ≠ «É»).
//
// Honestidad (principios 1-3): lo desconocido es `null`; el estado de publicación NO es de la réplica ni de la pieza sino de sus
// activos, así que aquí se deriva (el mejor de sus activos) y se llama `publicacion`; el estado de la fuente (`status`) va aparte.
import type { LectorDatos } from '@taller6mm/platform';

export type Db = LectorDatos;

export const ENTIDADES = ['plataformas', 'replicas', 'piezas', 'interfaces', 'relaciones', 'cotas'] as const;
export type Entidad = (typeof ENTIDADES)[number];
export const esEntidad = (valor: string): valor is Entidad => (ENTIDADES as readonly string[]).includes(valor);

/**
 * Valor de `audit_log.entidad` de cada entidad. Es el contrato con T3: las escrituras del catálogo tienen que auditar con
 * estos mismos textos, o el historial de la ficha no las encontrará.
 */
export const ENTIDAD_AUDITORIA = {
  plataformas: 'plataforma',
  replicas: 'replica',
  piezas: 'pieza',
  interfaces: 'interfaz',
  relaciones: 'relacion',
  cotas: 'cota',
} as const satisfies Record<Entidad, string>;

export const TAMANOS_PAGINA = [25, 50, 100] as const;
export const TAM_DEFECTO = 25;
export const PAGINA_MAX = 100_000;
export const HISTORIAL_MAX = 50;
/** Tope de filas de las listas relacionadas dentro de una ficha (con el total aparte, para decir cuántas faltan). */
export const RELACIONADOS_MAX = 100;

export const NIVELES = ['T0', 'T1', 'T2', 'T3'] as const;
export const PUBLICACIONES = ['sin-modelo', 'interno', 'preview', 'publico'] as const;
export const VERIFICACIONES_FUENTE = ['verified', 'pending', 'proposed'] as const;
export const VERIFICACIONES_COTA = ['verified', 'cited', 'pending'] as const;
export const CONFIANZAS_FILTRO = ['high', 'medium', 'low', 'sin'] as const;
export const TIPOS_PIEZA = ['part', 'accessory', 'consumable'] as const;
export const SUJETOS_COTA = ['interface', 'platform', 'part_family', 'part', 'replica'] as const;
export const TIPOS_RELACION = [
  'plataforma-interfaz',
  'pieza-interfaz',
  'familia-interfaz',
  'familia-plataformas',
] as const;
export type TipoRelacion = (typeof TIPOS_RELACION)[number];
export const DEMO = ['si', 'no'] as const;
export const BAJA = ['si', 'no'] as const;

/** Claves de orden permitidas por entidad (la primera es la de por defecto). */
export const ORDENES = {
  plataformas: ['nombre', 'id', 'familia', 'verificacion', 'replicas'],
  replicas: ['nombre', 'id', 'marca', 'plataforma', 'nivel', 'publicacion'],
  piezas: ['nombre', 'id', 'tipo', 'marca', 'familia', 'nivel', 'publicacion'],
  interfaces: ['nombre', 'id', 'tipo', 'verificacion', 'usos'],
  relaciones: ['tipo', 'origen', 'destino'],
  cotas: ['clave', 'sujeto', 'estado', 'fecha', 'id'],
} as const satisfies Record<Entidad, readonly string[]>;

/** Nombres de los filtros que admite cada entidad (el valor se valida en la web; aquí solo se enlaza). */
export const FILTROS = {
  plataformas: ['familia', 'verificacion', 'demo', 'baja'],
  replicas: ['plataforma', 'marca', 'nivel', 'publicacion', 'demo'],
  piezas: ['familia', 'tipo', 'marca', 'nivel', 'publicacion', 'demo', 'baja', 'pose'],
  interfaces: ['tipo', 'verificacion', 'demo', 'baja'],
  relaciones: ['tipo', 'interfaz', 'plataforma', 'pieza'],
  cotas: ['sujeto', 'verificacion', 'confianza', 'demo'],
} as const satisfies Record<Entidad, readonly string[]>;

export interface ConsultaLista {
  readonly entidad: Entidad;
  readonly q: string;
  readonly orden: string;
  readonly descendente: boolean;
  readonly pagina: number;
  readonly tam: number;
  readonly filtros: Readonly<Record<string, string>>;
}

export interface Pagina<T> {
  readonly filas: T[];
  readonly total: number;
  readonly pagina: number;
  readonly tam: number;
  /** Páginas que hay con este filtro (al menos 1, aunque no haya resultados). */
  readonly paginas: number;
}

// --- Filas de las listas -----------------------------------------------------------------------------------------------

type Publicacion = 'interno' | 'preview' | 'publico';
export interface FilaPlataforma {
  id: string;
  name: string;
  family_id: string;
  family_name: string;
  status: string;
  confidence: string | null;
  source_checked_on: string | null;
  is_demo: number;
  /** Baja lógica (T3b): instante ISO, o `null` si está vigente. */
  deleted_at: string | null;
  n_replicas: number;
}
export interface FilaReplica {
  id: string;
  model: string;
  brand_id: string;
  brand_name: string;
  platform_id: string;
  platform_name: string;
  mechanism: string | null;
  level: string;
  source_url: string | null;
  source_checked_on: string | null;
  is_demo: number;
  /** Derivada de sus activos; `null` = ninguno (sin modelo). */
  publication: Publicacion | null;
  /** Licencias de sus activos, separadas por coma; `null` = sin activos. */
  licenses: string | null;
}
export interface FilaPieza {
  id: string;
  name: string;
  display_name: string | null;
  kind: string;
  brand_id: string | null;
  brand_name: string | null;
  part_family_id: string | null;
  family_name: string | null;
  level: string;
  pose_of: string | null;
  is_demo: number;
  deleted_at: string | null;
  publication: Publicacion | null;
}
export interface FilaInterfaz {
  id: string;
  name: string;
  kind: string | null;
  status: string;
  confidence: string | null;
  source_checked_on: string | null;
  is_demo: number;
  /** Baja lógica (T3a): instante ISO, o `null` si está vigente. */
  deleted_at: string | null;
  n_usos: number;
}
export interface FilaRelacion {
  tipo: TipoRelacion;
  origen_tipo: string;
  origen_id: string;
  origen_nombre: string;
  destino_tipo: string;
  destino_id: string;
  destino_nombre: string;
  rol: string | null;
  nota: string | null;
  is_demo: number;
}
export interface FilaCota {
  id: number;
  subject_type: string;
  subject_id: string;
  subject_name: string | null;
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
}
export interface FilasPorEntidad {
  plataformas: FilaPlataforma;
  replicas: FilaReplica;
  piezas: FilaPieza;
  interfaces: FilaInterfaz;
  relaciones: FilaRelacion;
  cotas: FilaCota;
}

// --- Definición SQL de cada lista --------------------------------------------------------------------------------------

interface Condicion {
  readonly sql: string;
  readonly valores: readonly unknown[];
}
interface Definicion {
  readonly columnas: string;
  readonly desde: string;
  /** Expresiones donde buscar el texto (se unen con OR). */
  readonly buscar: readonly string[];
  readonly filtros: Readonly<Record<string, (valor: string) => Condicion>>;
  /** Clave de orden → fragmento SQL fijo. */
  readonly orden: Readonly<Record<string, string>>;
  /** Desempate estable (la paginación no puede repetir ni saltarse filas). */
  readonly desempate: string;
}

const igual =
  (columna: string) =>
  (valor: string): Condicion => ({ sql: `${columna} = ?`, valores: [valor] });
/** Filtro de baja lógica: `si` = solo las dadas de baja, `no` = solo las vigentes. */
const baja =
  (columna: string) =>
  (valor: string): Condicion => ({ sql: `${columna} IS ${valor === 'si' ? 'NOT ' : ''}NULL`, valores: [] });
const demo =
  (columna: string) =>
  (valor: string): Condicion => ({
    sql: `${columna} = ${valor === 'si' ? 1 : 0}`,
    valores: [],
  });

/** Estado de publicación derivado de los activos de un dueño: el más avanzado; `NULL` si no tiene ninguno. */
const publicacion = (columnaActivo: 'replica_id' | 'part_id', dueno: string) =>
  `(SELECT CASE MAX(CASE a.publication_state WHEN 'publico' THEN 3 WHEN 'preview' THEN 2 ELSE 1 END) WHEN 3 THEN 'publico' WHEN 2 THEN 'preview' WHEN 1 THEN 'interno' END FROM assets a WHERE a.${columnaActivo} = ${dueno})`;
const filtroPublicacion =
  (expresion: string) =>
  (valor: string): Condicion =>
    valor === 'sin-modelo'
      ? { sql: `${expresion} IS NULL`, valores: [] }
      : { sql: `${expresion} = ?`, valores: [valor] };

const PUB_REPLICA = publicacion('replica_id', 'r.id');
const PUB_PIEZA = publicacion('part_id', 't.id');

const NOMBRE_SUJETO = `CASE d.subject_type
  WHEN 'platform' THEN (SELECT name FROM platforms WHERE id = d.subject_id)
  WHEN 'replica' THEN (SELECT model FROM replicas WHERE id = d.subject_id)
  WHEN 'part' THEN (SELECT COALESCE(display_name, name) FROM parts WHERE id = d.subject_id)
  WHEN 'interface' THEN (SELECT name FROM interfaces WHERE id = d.subject_id)
  WHEN 'part_family' THEN (SELECT name FROM part_families WHERE id = d.subject_id)
END`;

/** Las relaciones no tienen tabla propia: son la unión de las cuatro tablas puente del catálogo. */
const RELACIONES = `(
  SELECT 'plataforma-interfaz' AS tipo, 'platform' AS origen_tipo, x.platform_id AS origen_id, p.name AS origen_nombre,
         'interface' AS destino_tipo, x.interface_id AS destino_id, i.name AS destino_nombre, NULL AS rol, x.note AS nota,
         MAX(p.is_demo, i.is_demo) AS is_demo
    FROM platform_interfaces x JOIN platforms p ON p.id = x.platform_id JOIN interfaces i ON i.id = x.interface_id
  UNION ALL
  SELECT 'pieza-interfaz', 'part', x.part_id, COALESCE(t.display_name, t.name),
         'interface', x.interface_id, i.name, x.role, NULL, MAX(t.is_demo, i.is_demo)
    FROM part_interfaces x JOIN parts t ON t.id = x.part_id JOIN interfaces i ON i.id = x.interface_id
  UNION ALL
  SELECT 'familia-interfaz', 'part_family', x.part_family_id, f.name,
         'interface', x.interface_id, i.name, x.role, NULL, MAX(f.is_demo, i.is_demo)
    FROM part_family_interfaces x JOIN part_families f ON f.id = x.part_family_id JOIN interfaces i ON i.id = x.interface_id
  UNION ALL
  SELECT 'familia-plataformas', 'part_family', x.part_family_id, f.name,
         'platform_family', x.platform_family_id, pf.name, NULL, NULL, MAX(f.is_demo, pf.is_demo)
    FROM part_family_platform_families x JOIN part_families f ON f.id = x.part_family_id
    JOIN platform_families pf ON pf.id = x.platform_family_id
)`;

const DEFINICIONES: Readonly<Record<Entidad, Definicion>> = {
  plataformas: {
    columnas: `p.id, p.name, p.family_id, f.name AS family_name, p.status, p.confidence, p.source_checked_on, p.is_demo, p.deleted_at,
      (SELECT COUNT(*) FROM replicas r WHERE r.platform_id = p.id) AS n_replicas`,
    desde: 'platforms p JOIN platform_families f ON f.id = p.family_id',
    buscar: ['p.id', 'p.name'],
    filtros: {
      familia: igual('p.family_id'),
      verificacion: igual('p.status'),
      demo: demo('p.is_demo'),
      baja: baja('p.deleted_at'),
    },
    orden: {
      nombre: 'p.name COLLATE NOCASE',
      id: 'p.id',
      familia: 'f.name COLLATE NOCASE',
      verificacion: 'p.status',
      replicas: 'n_replicas',
    },
    desempate: 'p.id',
  },
  replicas: {
    columnas: `r.id, r.model, r.brand_id, b.name AS brand_name, r.platform_id, p.name AS platform_name, r.mechanism, r.level,
      r.source_url, r.source_checked_on, r.is_demo, ${PUB_REPLICA} AS publication,
      (SELECT group_concat(DISTINCT a.license_status) FROM assets a WHERE a.replica_id = r.id) AS licenses`,
    desde: 'replicas r JOIN brands b ON b.id = r.brand_id JOIN platforms p ON p.id = r.platform_id',
    buscar: ['r.id', 'r.model', 'b.name', 'p.name'],
    filtros: {
      plataforma: igual('r.platform_id'),
      marca: igual('r.brand_id'),
      nivel: igual('r.level'),
      publicacion: filtroPublicacion(PUB_REPLICA),
      demo: demo('r.is_demo'),
    },
    orden: {
      nombre: 'b.name COLLATE NOCASE, r.model COLLATE NOCASE',
      id: 'r.id',
      marca: 'b.name COLLATE NOCASE',
      plataforma: 'p.name COLLATE NOCASE',
      nivel: 'r.level',
      publicacion: `COALESCE(${PUB_REPLICA}, '')`,
    },
    desempate: 'r.id',
  },
  piezas: {
    columnas: `t.id, t.name, t.display_name, t.kind, t.brand_id, b.name AS brand_name, t.part_family_id, f.name AS family_name,
      t.level, t.pose_of, t.is_demo, t.deleted_at, ${PUB_PIEZA} AS publication`,
    desde: 'parts t LEFT JOIN brands b ON b.id = t.brand_id LEFT JOIN part_families f ON f.id = t.part_family_id',
    buscar: ['t.id', 't.name', 't.display_name', 'b.name'],
    filtros: {
      familia: igual('t.part_family_id'),
      tipo: igual('t.kind'),
      marca: igual('t.brand_id'),
      nivel: igual('t.level'),
      publicacion: filtroPublicacion(PUB_PIEZA),
      demo: demo('t.is_demo'),
      baja: baja('t.deleted_at'),
      pose: igual('t.pose_of'),
    },
    orden: {
      nombre: 'COALESCE(t.display_name, t.name) COLLATE NOCASE',
      id: 't.id',
      tipo: 't.kind',
      marca: "COALESCE(b.name, '') COLLATE NOCASE",
      familia: "COALESCE(f.name, '') COLLATE NOCASE",
      nivel: 't.level',
      publicacion: `COALESCE(${PUB_PIEZA}, '')`,
    },
    desempate: 't.id',
  },
  interfaces: {
    columnas: `i.id, i.name, i.kind, i.status, i.confidence, i.source_checked_on, i.is_demo, i.deleted_at,
      (SELECT COUNT(*) FROM platform_interfaces WHERE interface_id = i.id)
      + (SELECT COUNT(*) FROM part_interfaces WHERE interface_id = i.id)
      + (SELECT COUNT(*) FROM part_family_interfaces WHERE interface_id = i.id)
      + (SELECT COUNT(*) FROM platforms WHERE magazine_well_interface_id = i.id) AS n_usos`,
    desde: 'interfaces i',
    buscar: ['i.id', 'i.name', 'i.kind'],
    filtros: {
      tipo: (valor) => ({ sql: 'i.kind = ? COLLATE NOCASE', valores: [valor] }),
      verificacion: igual('i.status'),
      demo: demo('i.is_demo'),
      baja: baja('i.deleted_at'),
    },
    orden: {
      nombre: 'i.name COLLATE NOCASE',
      id: 'i.id',
      tipo: "COALESCE(i.kind, '')",
      verificacion: 'i.status',
      usos: 'n_usos',
    },
    desempate: 'i.id',
  },
  relaciones: {
    columnas:
      'r.tipo, r.origen_tipo, r.origen_id, r.origen_nombre, r.destino_tipo, r.destino_id, r.destino_nombre, r.rol, r.nota, r.is_demo',
    desde: `${RELACIONES} r`,
    buscar: ['r.origen_id', 'r.origen_nombre', 'r.destino_id', 'r.destino_nombre'],
    filtros: {
      tipo: igual('r.tipo'),
      interfaz: (valor) => ({ sql: "r.destino_tipo = 'interface' AND r.destino_id = ?", valores: [valor] }),
      // Las relaciones de UN registro (el aviso «quita primero esas relaciones» de la baja lleva aquí).
      plataforma: (valor) => ({ sql: "r.origen_tipo = 'platform' AND r.origen_id = ?", valores: [valor] }),
      pieza: (valor) => ({ sql: "r.origen_tipo = 'part' AND r.origen_id = ?", valores: [valor] }),
    },
    orden: {
      tipo: 'r.tipo',
      origen: 'r.origen_nombre COLLATE NOCASE',
      destino: 'r.destino_nombre COLLATE NOCASE',
    },
    desempate: "r.tipo, r.origen_id, r.destino_id, COALESCE(r.rol, '')",
  },
  cotas: {
    columnas: `d.id, d.subject_type, d.subject_id, ${NOMBRE_SUJETO} AS subject_name, d.key, d.value, d.value_min, d.value_max,
      d.unit, d.status, d.sources, d.confidence, d.checked_on, d.note, d.is_demo`,
    desde: 'dimensions d',
    buscar: ['d.key', 'd.subject_id', 'd.note'],
    filtros: {
      sujeto: igual('d.subject_type'),
      verificacion: igual('d.status'),
      confianza: (valor) =>
        valor === 'sin' ? { sql: 'd.confidence IS NULL', valores: [] } : igual('d.confidence')(valor),
      demo: demo('d.is_demo'),
    },
    orden: {
      clave: 'd.key',
      sujeto: 'd.subject_type, d.subject_id',
      estado: 'd.status',
      fecha: "COALESCE(d.checked_on, '')",
      id: 'd.id',
    },
    desempate: 'd.id',
  },
};

const rows = async <T>(db: Db, sql: string, ...valores: unknown[]): Promise<T[]> =>
  (
    await db
      .prepare(sql)
      .bind(...valores)
      .all<T>()
  ).results;
const one = async <T>(db: Db, sql: string, ...valores: unknown[]): Promise<T | null> =>
  db
    .prepare(sql)
    .bind(...valores)
    .first<T>();

/** `%` y `_` del texto del usuario no son comodines: se escapan junto con la propia barra. */
export const patronLike = (texto: string): string => `%${texto.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export const MAX_PALABRAS_BUSQUEDA = 6;
/** Palabras de una búsqueda (separadas por espacios, sin repetir, hasta 6): acota el SQL que puede construir una persona. */
export const palabrasDeBusqueda = (q: string): string[] =>
  [...new Set(q.split(/\s+/).filter((p) => p !== ''))].slice(0, MAX_PALABRAS_BUSQUEDA);

/**
 * Una página de una lista. Filtro, orden y paginación se resuelven en SQL; el total sale del mismo WHERE. Una clave de orden o un
 * filtro que la entidad no admite se IGNORAN (la web ya los valida; esto es el último cerrojo, nunca se interpola nada del usuario).
 */
export async function listar<E extends Entidad>(
  db: Db,
  consulta: ConsultaLista & { entidad: E },
): Promise<Pagina<FilasPorEntidad[E]>> {
  const def = DEFINICIONES[consulta.entidad];
  const condiciones: string[] = [];
  const valores: unknown[] = [];
  // Por palabras, en cualquier orden: «rosca 14» encuentra «Rosca de boca 14 mm». Cada palabra debe aparecer en alguna columna.
  for (const palabra of palabrasDeBusqueda(consulta.q)) {
    condiciones.push(`(${def.buscar.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(' OR ')})`);
    for (let i = 0; i < def.buscar.length; i++) valores.push(patronLike(palabra));
  }
  for (const [nombre, valor] of Object.entries(consulta.filtros)) {
    const construir = Object.hasOwn(def.filtros, nombre) ? def.filtros[nombre] : undefined;
    if (!construir || valor === '') continue;
    const c = construir(valor);
    condiciones.push(`(${c.sql})`);
    valores.push(...c.valores);
  }
  const donde = condiciones.length > 0 ? ` WHERE ${condiciones.join(' AND ')}` : '';
  const ordenSql = Object.hasOwn(def.orden, consulta.orden) ? def.orden[consulta.orden] : undefined;
  const ordenFinal = ordenSql ?? (Object.values(def.orden)[0] as string);
  const direccion = consulta.descendente ? 'DESC' : 'ASC';
  const tam = Math.min(Math.max(1, Math.trunc(consulta.tam)), 100);
  const pagina = Math.min(Math.max(1, Math.trunc(consulta.pagina)), PAGINA_MAX);

  const total = (await one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${def.desde}${donde}`, ...valores))?.n ?? 0;
  const filas = await rows<FilasPorEntidad[E]>(
    db,
    `SELECT ${def.columnas} FROM ${def.desde}${donde} ORDER BY ${ordenFinal} ${direccion}, ${def.desempate} ASC LIMIT ? OFFSET ?`,
    ...valores,
    tam,
    (pagina - 1) * tam,
  );
  return { filas, total, pagina, tam, paginas: Math.max(1, Math.ceil(total / tam)) };
}

// --- Opciones de los filtros -------------------------------------------------------------------------------------------

export interface Opcion {
  readonly id: string;
  readonly nombre: string;
}
export interface OpcionesFiltros {
  readonly marcas: Opcion[];
  readonly plataformas: Opcion[];
  readonly familiasPieza: Opcion[];
  readonly familiasPlataforma: Opcion[];
  readonly interfaces: Opcion[];
  /** Solo las vigentes: lo que se puede elegir como destino de una referencia (pozo de cargador…). */
  readonly interfacesVivas: Opcion[];
  readonly tiposInterfaz: string[];
}
const OPCIONES_MAX = 500;
/** Listas cortas para los desplegables de filtro (con tope: si el catálogo crece, la lista se recorta, no se carga entera). */
export async function opcionesFiltros(db: Db): Promise<OpcionesFiltros> {
  const lista = (tabla: string) =>
    rows<Opcion>(db, `SELECT id, name AS nombre FROM ${tabla} ORDER BY name COLLATE NOCASE, id LIMIT ${OPCIONES_MAX}`);
  const [marcas, plataformas, familiasPieza, familiasPlataforma, interfaces, interfacesVivas, tipos] =
    await Promise.all([
      lista('brands'),
      lista('platforms'),
      lista('part_families'),
      lista('platform_families'),
      lista('interfaces'),
      rows<Opcion>(
        db,
        `SELECT id, name AS nombre FROM interfaces WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE, id LIMIT ${OPCIONES_MAX}`,
      ),
      rows<{ kind: string }>(
        db,
        `SELECT MIN(kind) AS kind FROM interfaces WHERE kind IS NOT NULL GROUP BY kind COLLATE NOCASE ORDER BY kind COLLATE NOCASE LIMIT ${OPCIONES_MAX}`,
      ),
    ]);
  return {
    marcas,
    plataformas,
    familiasPieza,
    familiasPlataforma,
    interfaces,
    interfacesVivas,
    tiposInterfaz: tipos.map((t) => t.kind),
  };
}

// --- Fichas ------------------------------------------------------------------------------------------------------------

export interface Relacionado<T> {
  readonly filas: T[];
  readonly total: number;
}
async function relacionados<T>(
  db: Db,
  desde: string,
  donde: string,
  orden: string,
  columnas: string,
  ...valores: unknown[]
): Promise<Relacionado<T>> {
  const total = (await one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${desde} WHERE ${donde}`, ...valores))?.n ?? 0;
  const filas = await rows<T>(
    db,
    `SELECT ${columnas} FROM ${desde} WHERE ${donde} ORDER BY ${orden} LIMIT ${RELACIONADOS_MAX}`,
    ...valores,
  );
  return { filas, total };
}

export interface CotaConId {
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
  /** Token de la concurrencia optimista (T3a): sube en cada edición. */
  version: number;
  updated_at: string | null;
}
const COLUMNAS_COTA =
  'id, subject_type, subject_id, key, value, value_min, value_max, unit, status, sources, confidence, checked_on, note, is_demo, version, updated_at';
export const cotasDe = (db: Db, tipo: string, id: string): Promise<CotaConId[]> =>
  rows<CotaConId>(
    db,
    `SELECT ${COLUMNAS_COTA} FROM dimensions WHERE subject_type = ? AND subject_id = ? ORDER BY key LIMIT 200`,
    tipo,
    id,
  );

export interface ActivoFila {
  id: string;
  view: string;
  level: string;
  license_status: string;
  license_text: string | null;
  source_url: string | null;
  publication_state: string;
  publishable: number;
  attribution: string | null;
  derivation: string | null;
  provenance_reviewed_by: string | null;
  provenance_reviewed_on: string | null;
  is_demo: number;
}
const activosDe = (db: Db, columna: 'replica_id' | 'part_id', id: string): Promise<ActivoFila[]> =>
  rows<ActivoFila>(
    db,
    `SELECT id, view, level, license_status, license_text, source_url, publication_state, publishable, attribution, derivation,
            provenance_reviewed_by, provenance_reviewed_on, is_demo FROM assets WHERE ${columna} = ? ORDER BY view, id LIMIT 100`,
    id,
  );

export interface InterfazDeRegistro {
  interface_id: string;
  interface_name: string;
  interface_status: string;
  role: string | null;
  note: string | null;
}

export interface FichaPlataforma {
  plataforma: {
    id: string;
    name: string;
    family_id: string;
    family_name: string;
    mechanisms: string;
    variants: string;
    magazine_well_interface_id: string | null;
    magazine_well_interface_name: string | null;
    status: string;
    source_url: string | null;
    source_checked_on: string | null;
    confidence: string | null;
    notes: string | null;
    is_demo: number;
    version: number;
    updated_at: string | null;
    deleted_at: string | null;
  };
  interfaces: InterfazDeRegistro[];
  replicas: Relacionado<{ id: string; model: string; brand_name: string; level: string; is_demo: number }>;
  marcas: Opcion[];
  cotas: CotaConId[];
}
export async function fichaPlataforma(db: Db, id: string): Promise<FichaPlataforma | null> {
  const plataforma = await one<FichaPlataforma['plataforma']>(
    db,
    `SELECT p.id, p.name, p.family_id, f.name AS family_name, p.mechanisms, p.variants, p.magazine_well_interface_id,
            mw.name AS magazine_well_interface_name, p.status, p.source_url, p.source_checked_on, p.confidence, p.notes, p.is_demo,
            p.version, p.updated_at, p.deleted_at
       FROM platforms p JOIN platform_families f ON f.id = p.family_id LEFT JOIN interfaces mw ON mw.id = p.magazine_well_interface_id
      WHERE p.id = ?`,
    id,
  );
  if (!plataforma) return null;
  const [interfaces, replicas, marcas, cotas] = await Promise.all([
    rows<InterfazDeRegistro>(
      db,
      `SELECT x.interface_id, i.name AS interface_name, i.status AS interface_status, NULL AS role, x.note
         FROM platform_interfaces x JOIN interfaces i ON i.id = x.interface_id WHERE x.platform_id = ? ORDER BY i.name COLLATE NOCASE LIMIT 200`,
      id,
    ),
    relacionados<FichaPlataforma['replicas']['filas'][number]>(
      db,
      'replicas r JOIN brands b ON b.id = r.brand_id',
      'r.platform_id = ?',
      'b.name COLLATE NOCASE, r.model COLLATE NOCASE, r.id',
      'r.id, r.model, b.name AS brand_name, r.level, r.is_demo',
      id,
    ),
    rows<Opcion>(
      db,
      'SELECT b.id, b.name AS nombre FROM platform_brands x JOIN brands b ON b.id = x.brand_id WHERE x.platform_id = ? ORDER BY b.name COLLATE NOCASE LIMIT 200',
      id,
    ),
    cotasDe(db, 'platform', id),
  ]);
  return { plataforma, interfaces, replicas, marcas, cotas };
}

export interface FichaReplica {
  replica: {
    id: string;
    platform_id: string;
    platform_name: string;
    brand_id: string;
    brand_name: string;
    model: string;
    mechanism: string | null;
    level: string;
    source_url: string | null;
    source_checked_on: string | null;
    notes: string | null;
    is_demo: number;
  };
  activos: ActivoFila[];
  cotas: CotaConId[];
}
export async function fichaReplica(db: Db, id: string): Promise<FichaReplica | null> {
  const replica = await one<FichaReplica['replica']>(
    db,
    `SELECT r.id, r.platform_id, p.name AS platform_name, r.brand_id, b.name AS brand_name, r.model, r.mechanism, r.level,
            r.source_url, r.source_checked_on, r.notes, r.is_demo
       FROM replicas r JOIN platforms p ON p.id = r.platform_id JOIN brands b ON b.id = r.brand_id WHERE r.id = ?`,
    id,
  );
  if (!replica) return null;
  const [activos, cotas] = await Promise.all([activosDe(db, 'replica_id', id), cotasDe(db, 'replica', id)]);
  return { replica, activos, cotas };
}

export interface FichaPieza {
  pieza: {
    id: string;
    name: string;
    display_name: string | null;
    kind: string;
    generator_family: string | null;
    part_family_id: string | null;
    family_name: string | null;
    brand_id: string | null;
    brand_name: string | null;
    level: string;
    parameters: string | null;
    pose_of: string | null;
    pose_of_name: string | null;
    pose_label: string | null;
    notes: string | null;
    is_demo: number;
    version: number;
    updated_at: string | null;
    deleted_at: string | null;
  };
  poses: { id: string; name: string; pose_label: string | null }[];
  interfaces: InterfazDeRegistro[];
  activos: ActivoFila[];
  cotas: CotaConId[];
}
export async function fichaPieza(db: Db, id: string): Promise<FichaPieza | null> {
  const pieza = await one<FichaPieza['pieza']>(
    db,
    `SELECT t.id, t.name, t.display_name, t.kind, t.generator_family, t.part_family_id, f.name AS family_name, t.brand_id,
            b.name AS brand_name, t.level, t.parameters, t.pose_of, COALESCE(o.display_name, o.name) AS pose_of_name, t.pose_label,
            t.notes, t.is_demo, t.version, t.updated_at, t.deleted_at
       FROM parts t LEFT JOIN part_families f ON f.id = t.part_family_id LEFT JOIN brands b ON b.id = t.brand_id
       LEFT JOIN parts o ON o.id = t.pose_of WHERE t.id = ?`,
    id,
  );
  if (!pieza) return null;
  const [poses, interfaces, activos, cotas] = await Promise.all([
    rows<FichaPieza['poses'][number]>(
      db,
      'SELECT id, COALESCE(display_name, name) AS name, pose_label FROM parts WHERE pose_of = ? ORDER BY id LIMIT 50',
      id,
    ),
    rows<InterfazDeRegistro>(
      db,
      `SELECT x.interface_id, i.name AS interface_name, i.status AS interface_status, x.role, NULL AS note
         FROM part_interfaces x JOIN interfaces i ON i.id = x.interface_id WHERE x.part_id = ? ORDER BY x.role, i.name COLLATE NOCASE LIMIT 200`,
      id,
    ),
    activosDe(db, 'part_id', id),
    cotasDe(db, 'part', id),
  ]);
  return { pieza, poses, interfaces, activos, cotas };
}

const SQL_FICHA_INTERFAZ =
  'SELECT id, name, kind, description, status, source_url, source_checked_on, confidence, notes, is_demo, version, updated_at, deleted_at FROM interfaces WHERE id = ?';
export interface FichaInterfaz {
  interfaz: {
    id: string;
    name: string;
    kind: string | null;
    description: string | null;
    status: string;
    source_url: string | null;
    source_checked_on: string | null;
    confidence: string | null;
    notes: string | null;
    is_demo: number;
    version: number;
    updated_at: string | null;
    deleted_at: string | null;
  };
  plataformas: Relacionado<{ id: string; name: string; note: string | null }>;
  familias: Relacionado<{ id: string; name: string; role: string }>;
  piezas: Relacionado<{ id: string; name: string; role: string }>;
  cotas: CotaConId[];
}
export async function fichaInterfaz(db: Db, id: string): Promise<FichaInterfaz | null> {
  const interfaz = await one<FichaInterfaz['interfaz']>(db, SQL_FICHA_INTERFAZ, id);
  if (!interfaz) return null;
  const [plataformas, familias, piezas, cotas] = await Promise.all([
    relacionados<FichaInterfaz['plataformas']['filas'][number]>(
      db,
      'platform_interfaces x JOIN platforms p ON p.id = x.platform_id',
      'x.interface_id = ?',
      'p.name COLLATE NOCASE, p.id',
      'p.id, p.name, x.note',
      id,
    ),
    relacionados<FichaInterfaz['familias']['filas'][number]>(
      db,
      'part_family_interfaces x JOIN part_families f ON f.id = x.part_family_id',
      'x.interface_id = ?',
      'f.name COLLATE NOCASE, f.id, x.role',
      'f.id, f.name, x.role',
      id,
    ),
    relacionados<FichaInterfaz['piezas']['filas'][number]>(
      db,
      'part_interfaces x JOIN parts t ON t.id = x.part_id',
      'x.interface_id = ?',
      'COALESCE(t.display_name, t.name) COLLATE NOCASE, t.id, x.role',
      't.id, COALESCE(t.display_name, t.name) AS name, x.role',
      id,
    ),
    cotasDe(db, 'interface', id),
  ]);
  return { interfaz, plataformas, familias, piezas, cotas };
}

// Relación: su «id» en la URL es `tipo~origen~destino~rol` (los slugs no llevan `~`); `rol` es `-` si el tipo no lo tiene.
export const SEPARADOR_RELACION = '~';
export const idRelacion = (f: Pick<FilaRelacion, 'tipo' | 'origen_id' | 'destino_id' | 'rol'>): string =>
  [f.tipo, f.origen_id, f.destino_id, f.rol ?? '-'].join(SEPARADOR_RELACION);
export interface ClaveRelacion {
  tipo: TipoRelacion;
  origen: string;
  destino: string;
  rol: string | null;
}
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
export function leerIdRelacion(id: string): ClaveRelacion | null {
  const partes = id.split(SEPARADOR_RELACION);
  if (partes.length !== 4) return null;
  const [tipo, origen, destino, rol] = partes as [string, string, string, string];
  if (!(TIPOS_RELACION as readonly string[]).includes(tipo)) return null;
  if (!SLUG.test(origen) || !SLUG.test(destino)) return null;
  if (!['-', 'offers', 'requires', 'unspecified'].includes(rol)) return null;
  return { tipo: tipo as TipoRelacion, origen, destino, rol: rol === '-' ? null : rol };
}

export interface FichaRelacion {
  relacion: FilaRelacion & { destino_status: string | null };
  interfaz: FichaInterfaz['interfaz'] | null;
  cotas: CotaConId[];
}
export async function fichaRelacion(db: Db, clave: ClaveRelacion): Promise<FichaRelacion | null> {
  const relacion = await one<FichaRelacion['relacion']>(
    db,
    `SELECT r.*, (SELECT status FROM interfaces WHERE id = r.destino_id AND r.destino_tipo = 'interface') AS destino_status
       FROM ${RELACIONES} r WHERE r.tipo = ? AND r.origen_id = ? AND r.destino_id = ? AND COALESCE(r.rol, '-') = ?`,
    clave.tipo,
    clave.origen,
    clave.destino,
    clave.rol ?? '-',
  );
  if (!relacion) return null;
  const interfaz =
    relacion.destino_tipo === 'interface'
      ? await one<FichaInterfaz['interfaz']>(db, SQL_FICHA_INTERFAZ, relacion.destino_id)
      : null;
  const cotas = interfaz ? await cotasDe(db, 'interface', interfaz.id) : [];
  return { relacion, interfaz, cotas };
}

export interface FichaCota {
  cota: CotaConId;
  sujeto_nombre: string | null;
}
export async function fichaCota(db: Db, id: number): Promise<FichaCota | null> {
  const fila = await one<CotaConId & { subject_name: string | null }>(
    db,
    `SELECT d.id, d.subject_type, d.subject_id, d.key, d.value, d.value_min, d.value_max, d.unit, d.status, d.sources, d.confidence,
            d.checked_on, d.note, d.is_demo, d.version, d.updated_at, ${NOMBRE_SUJETO} AS subject_name
       FROM dimensions d WHERE d.id = ?`,
    id,
  );
  if (!fila) return null;
  const { subject_name, ...cota } = fila;
  return { cota, sujeto_nombre: subject_name };
}

// --- Historial ---------------------------------------------------------------------------------------------------------

export interface EntradaHistorial {
  id: string;
  cuando: string;
  accion: string;
  /** Entidad auditada (`interfaz`, `cota`…): el historial de una interfaz incluye los cambios de sus cotas. */
  entidad: string;
  entidad_id: string | null;
  actor_id: string | null;
  /** Correo de la cuenta si sigue existiendo; `null` = sin actor o cuenta ya inexistente. */
  actor_email: string | null;
  /** Instantáneas JSON de antes y después (sin IP ni datos de la petición). */
  antes_json: string | null;
  despues_json: string | null;
}
/** `subject_type` de las cotas de cada entidad que puede tenerlas. */
const SUJETO_DE_ENTIDAD: Partial<Record<Entidad, string>> = {
  interfaces: 'interface',
  plataformas: 'platform',
  replicas: 'replica',
  piezas: 'part',
};
/**
 * Historial de un registro, del más reciente al más antiguo: quién, cuándo, qué acción y el antes y el después (T3a). Nunca
 * `ip_hash` ni `request_id`. El de una interfaz o plataforma incluye también los cambios de sus cotas. El índice
 * `audit_log_entidad_idx` cubre el filtro por entidad.
 */
export async function historial(db: Db, entidad: Entidad, id: string): Promise<Relacionado<EntradaHistorial>> {
  const clave = ENTIDAD_AUDITORIA[entidad];
  const sujeto = SUJETO_DE_ENTIDAD[entidad];
  const donde = sujeto
    ? `((a.entidad = ? AND a.entidad_id = ?) OR (a.entidad = 'cota' AND a.entidad_id IN
         (SELECT CAST(d.id AS TEXT) FROM dimensions d WHERE d.subject_type = ? AND d.subject_id = ?)))`
    : '(a.entidad = ? AND a.entidad_id = ?)';
  const params = sujeto ? [clave, id, sujeto, id] : [clave, id];
  const total =
    (await one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM audit_log a WHERE ${donde}`, ...params))?.n ?? 0;
  const filas = await rows<EntradaHistorial>(
    db,
    `SELECT a.id, a.cuando, a.accion, a.entidad, a.entidad_id, a.actor_id, u.email AS actor_email, a.antes_json, a.despues_json
       FROM audit_log a LEFT JOIN staff_users u ON u.id = a.actor_id
      WHERE ${donde} ORDER BY a.id DESC LIMIT ${HISTORIAL_MAX}`,
    ...params,
  );
  return { filas, total };
}

export interface CambioAuditado {
  cuando: string;
  accion: string;
  actor_id: string | null;
  antes_json: string | null;
  despues_json: string | null;
}
/**
 * La fila de auditoría que dejó un registro EN una versión concreta (`despues.version = version`). Sirve para dos cosas: enseñar
 * qué cambió tras guardar, y reconstruir lo que una persona tenía delante cuando editó (para el conflicto de edición).
 */
export const cambioDeVersion = (db: Db, entidad: string, id: string, version: number): Promise<CambioAuditado | null> =>
  one<CambioAuditado>(
    db,
    `SELECT cuando, accion, actor_id, antes_json, despues_json FROM audit_log
      WHERE entidad = ? AND entidad_id = ? AND json_extract(despues_json, '$.version') = ? ORDER BY id DESC LIMIT 1`,
    entidad,
    id,
    version,
  );

export interface OpcionSujeto {
  readonly tipo: 'interface' | 'platform';
  readonly id: string;
  readonly nombre: string;
}
/** Sujetos que admiten cotas desde la Trastienda (interfaces vigentes y plataformas), para el selector de «Nueva cota». */
export async function opcionesSujetos(db: Db): Promise<OpcionSujeto[]> {
  const [interfaces, plataformas] = await Promise.all([
    rows<{ id: string; nombre: string }>(
      db,
      'SELECT id, name AS nombre FROM interfaces WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE, id LIMIT 1000',
    ),
    rows<{ id: string; nombre: string }>(
      db,
      'SELECT id, name AS nombre FROM platforms WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE, id LIMIT 1000',
    ),
  ]);
  return [
    ...interfaces.map((o) => ({ tipo: 'interface' as const, ...o })),
    ...plataformas.map((o) => ({ tipo: 'platform' as const, ...o })),
  ];
}
/** Medidas que ya existen en el catálogo para interfaces y plataformas (clave tal cual está guardada) y cuántas cotas la usan. */
/** ¿Existe esta clave de medida en el catálogo? Consulta exacta (la lista de `medidasConocidas` está acotada). */
export const medidaExiste = async (db: Db, key: string): Promise<boolean> =>
  (
    await rows<{ n: number }>(
      db,
      `SELECT 1 AS n FROM dimensions WHERE key = ? AND subject_type IN ('interface', 'platform') LIMIT 1`,
      key,
    )
  ).length > 0;

export const medidasConocidas = (db: Db): Promise<{ key: string; n: number }[]> =>
  rows<{ key: string; n: number }>(
    db,
    `SELECT key, COUNT(*) AS n FROM dimensions WHERE subject_type IN ('interface', 'platform') GROUP BY key ORDER BY key COLLATE NOCASE LIMIT 1000`,
  );
