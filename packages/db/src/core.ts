// Esquema Drizzle de la base `core`, parte de catálogo (docs/07 §3.1, ADR-0012). Sin comunidad ni
// moderación todavía (fases 5-6). Reglas que garantiza la propia base con CHECK (principios 2, 3 y 5):
//   - una cota conocida lleva fuente, confianza y fecha; una desconocida es NULL + estado `pending`;
//   - un activo de terceros o de demostración nunca es publicable;
//   - todo lo `verified` lleva URL, fecha y confianza.
// Las mismas reglas viven en Zod (`@taller6mm/domain`) para validar antes de llegar aquí.
import { sql } from 'drizzle-orm';
import {
  type AnySQLiteColumn,
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import { metaTable } from './meta.ts';

export const meta = metaTable();

/** Valores permitidos como lista SQL (`'a','b'`). Solo constantes del código, nunca entrada externa. */
const list = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(','));

export const CONFIDENCE = ['high', 'medium', 'low'] as const;
export const LEVELS = ['T0', 'T1', 'T2', 'T3'] as const;
export const SOURCE_STATUS = ['verified', 'pending'] as const;
export const INTERFACE_STATUS = ['verified', 'pending', 'proposed'] as const;
export const INTERFACE_ROLES = ['offers', 'requires', 'unspecified'] as const;
export const PART_KINDS = ['part', 'accessory', 'consumable'] as const;
export const DIMENSION_SUBJECT_TYPES = ['interface', 'platform', 'part_family', 'part', 'replica'] as const;
export const DIMENSION_STATUS = ['verified', 'cited', 'pending'] as const;
export const DIMENSION_UNIT = ['mm', 'count'] as const;
export const ASSET_VIEW = ['2d', '3d'] as const;
export const ASSET_PUBLICATION = ['interno', 'preview', 'publico'] as const;
export const ASSET_LICENSE = ['own', 'ceded', 'cc0', 'cc-by', 'third-party-reference'] as const;

// --- Marcas, plataformas e interfaces --------------------------------------------------------------

export const brands = sqliteTable('brands', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  isDemo: integer('is_demo', { mode: 'boolean' }).notNull(),
});

export const platformFamilies = sqliteTable('platform_families', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  isDemo: integer('is_demo', { mode: 'boolean' }).notNull(),
});

/** Estándar de montaje (Picatinny, rosca de 14 mm, M-LOK, STANAG…). Sus medidas viven en `dimensions`. */
export const interfaces = sqliteTable(
  'interfaces',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    kind: text('kind'),
    description: text('description'),
    status: text('status', { enum: INTERFACE_STATUS }).notNull(),
    sourceUrl: text('source_url'),
    sourceCheckedOn: text('source_checked_on'),
    confidence: text('confidence', { enum: CONFIDENCE }),
    notes: text('notes'),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull(),
    /** Edición (0007). `version` sube en cada cambio: es la base de la concurrencia optimista de la Trastienda. */
    version: integer('version').notNull().default(0),
    /** Instante ISO de la última edición; NULL = nunca editada desde la Trastienda. */
    updatedAt: text('updated_at'),
    /** Baja lógica: NULL = vigente. Nunca se borra la fila; lo público la oculta. */
    deletedAt: text('deleted_at'),
  },
  (t) => [
    check('interfaces_status_ck', sql`${t.status} IN (${list(INTERFACE_STATUS)})`),
    check('interfaces_confidence_ck', sql`${t.confidence} IS NULL OR ${t.confidence} IN (${list(CONFIDENCE)})`),
    check(
      'interfaces_verified_has_source_ck',
      sql`${t.status} <> 'verified' OR (${t.sourceUrl} IS NOT NULL AND ${t.sourceCheckedOn} IS NOT NULL AND ${t.confidence} IS NOT NULL)`,
    ),
  ],
);

/** Plataforma de réplica (M4A1, AK-74…): agrupa réplicas de varios fabricantes con la misma base. */
export const platforms = sqliteTable(
  'platforms',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    familyId: text('family_id')
      .notNull()
      .references(() => platformFamilies.id),
    /** JSON validado con Zod: mecanismos (AEG, GBBR, HPA…) y variantes conocidas. */
    mechanisms: text('mechanisms').notNull(),
    variants: text('variants').notNull(),
    magazineWellInterfaceId: text('magazine_well_interface_id').references(() => interfaces.id),
    status: text('status', { enum: SOURCE_STATUS }).notNull(),
    sourceUrl: text('source_url'),
    sourceCheckedOn: text('source_checked_on'),
    confidence: text('confidence', { enum: CONFIDENCE }),
    notes: text('notes'),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull(),
  },
  (t) => [
    index('platforms_family_idx').on(t.familyId),
    check('platforms_status_ck', sql`${t.status} IN (${list(SOURCE_STATUS)})`),
    check('platforms_confidence_ck', sql`${t.confidence} IS NULL OR ${t.confidence} IN (${list(CONFIDENCE)})`),
    check(
      'platforms_verified_has_source_ck',
      sql`${t.status} <> 'verified' OR (${t.sourceUrl} IS NOT NULL AND ${t.sourceCheckedOn} IS NOT NULL AND ${t.confidence} IS NOT NULL)`,
    ),
  ],
);

/** Interfaces que expone una plataforma (rosca del cañón, raíl, pozo de cargador…). */
export const platformInterfaces = sqliteTable(
  'platform_interfaces',
  {
    platformId: text('platform_id')
      .notNull()
      .references(() => platforms.id),
    interfaceId: text('interface_id')
      .notNull()
      .references(() => interfaces.id),
    /** Matiz de la relación («según variante»…); NULL = sin matiz. La relación en sí no guarda fuente. */
    note: text('note'),
  },
  (t) => [
    primaryKey({ columns: [t.platformId, t.interfaceId] }),
    index('platform_interfaces_iface_idx').on(t.interfaceId),
  ],
);

/** Fabricantes que hacen réplicas de la plataforma (conocimiento del sector hasta que haya fuente por réplica). */
export const platformBrands = sqliteTable(
  'platform_brands',
  {
    platformId: text('platform_id')
      .notNull()
      .references(() => platforms.id),
    brandId: text('brand_id')
      .notNull()
      .references(() => brands.id),
  },
  (t) => [primaryKey({ columns: [t.platformId, t.brandId] })],
);

/** Modelo concreto de un fabricante sobre una plataforma. El nivel de fidelidad es siempre visible (ADR-0011). */
export const replicas = sqliteTable(
  'replicas',
  {
    id: text('id').primaryKey(),
    platformId: text('platform_id')
      .notNull()
      .references(() => platforms.id),
    brandId: text('brand_id')
      .notNull()
      .references(() => brands.id),
    model: text('model').notNull(),
    /** AEG, GBBR, HPA…; NULL = desconocido. */
    mechanism: text('mechanism'),
    level: text('level', { enum: LEVELS }).notNull().default('T0'),
    sourceUrl: text('source_url'),
    sourceCheckedOn: text('source_checked_on'),
    notes: text('notes'),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull(),
  },
  (t) => [
    uniqueIndex('replicas_brand_model_uq').on(t.brandId, t.model),
    index('replicas_platform_idx').on(t.platformId),
    check('replicas_level_ck', sql`${t.level} IN (${list(LEVELS)})`),
  ],
);

// --- Categorías, familias de piezas y piezas -------------------------------------------------------

/** Árbol de categorías (grupos: cuerpos, guardamanos, cañones, ópticas…). */
export const categories = sqliteTable(
  'categories',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    parentId: text('parent_id').references((): AnySQLiteColumn => categories.id),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull(),
  },
  (t) => [index('categories_parent_idx').on(t.parentId)],
);

/** Familia de piezas (guardamanos M-LOK, cargador AR midcap…): qué parámetros e interfaces maneja. */
export const partFamilies = sqliteTable(
  'part_families',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id),
    expectedLevel: text('expected_level', { enum: LEVELS }).notNull(),
    /** `aplica_a: ["*"]` del catálogo: sirve a cualquier plataforma. */
    appliesToAll: integer('applies_to_all', { mode: 'boolean' }).notNull(),
    parameters: text('parameters').notNull(),
    exampleBrands: text('example_brands').notNull(),
    status: text('status', { enum: SOURCE_STATUS }).notNull(),
    sourceUrl: text('source_url'),
    sourceCheckedOn: text('source_checked_on'),
    confidence: text('confidence', { enum: CONFIDENCE }),
    notes: text('notes'),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull(),
  },
  (t) => [
    index('part_families_category_idx').on(t.categoryId),
    check('part_families_level_ck', sql`${t.expectedLevel} IN (${list(LEVELS)})`),
    check('part_families_status_ck', sql`${t.status} IN (${list(SOURCE_STATUS)})`),
    check('part_families_confidence_ck', sql`${t.confidence} IS NULL OR ${t.confidence} IN (${list(CONFIDENCE)})`),
    check(
      'part_families_verified_has_source_ck',
      sql`${t.status} <> 'verified' OR (${t.sourceUrl} IS NOT NULL AND ${t.sourceCheckedOn} IS NOT NULL AND ${t.confidence} IS NOT NULL)`,
    ),
  ],
);

export const partFamilyPlatformFamilies = sqliteTable(
  'part_family_platform_families',
  {
    partFamilyId: text('part_family_id')
      .notNull()
      .references(() => partFamilies.id),
    platformFamilyId: text('platform_family_id')
      .notNull()
      .references(() => platformFamilies.id),
  },
  (t) => [primaryKey({ columns: [t.partFamilyId, t.platformFamilyId] })],
);

/**
 * Interfaces de una familia. El catálogo actual no distingue si la familia las ofrece o las requiere:
 * queda `unspecified` (honesto) hasta que el motor de compatibilidad lo aclare.
 */
export const partFamilyInterfaces = sqliteTable(
  'part_family_interfaces',
  {
    partFamilyId: text('part_family_id')
      .notNull()
      .references(() => partFamilies.id),
    interfaceId: text('interface_id')
      .notNull()
      .references(() => interfaces.id),
    role: text('role', { enum: INTERFACE_ROLES }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.partFamilyId, t.interfaceId, t.role] }),
    index('part_family_interfaces_iface_idx').on(t.interfaceId),
    check('part_family_interfaces_role_ck', sql`${t.role} IN (${list(INTERFACE_ROLES)})`),
  ],
);

/** Pieza o accesorio concreto. El nivel es siempre visible (ADR-0011): la etiqueta se deriva en `domain`. */
export const parts = sqliteTable(
  'parts',
  {
    id: text('id').primaryKey(),
    partFamilyId: text('part_family_id').references(() => partFamilies.id),
    /** Familia del generador paramétrico (`optica.red_dot_tubular`); NULL si no procede de uno. */
    generatorFamily: text('generator_family'),
    name: text('name').notNull(),
    /** Nombre visible en es-ES (pasada editorial, `catalogo/nombres-piezas.json`); NULL = sin revisar, se muestra `name`. */
    displayName: text('display_name'),
    /** Si es una pose (plegado/abierta…) de otra pieza: su id. Una sola ficha por pieza; las poses no se listan. */
    poseOf: text('pose_of').references((): AnySQLiteColumn => parts.id),
    /** Etiqueta de la pose («Plegado», «Cerrada»). */
    poseLabel: text('pose_label'),
    kind: text('kind', { enum: PART_KINDS }).notNull(),
    brandId: text('brand_id').references(() => brands.id),
    level: text('level', { enum: LEVELS }).notNull().default('T0'),
    /** Parámetros de entrada del generador (JSON). No son cotas: las cotas con fuente van en `dimensions`. */
    parameters: text('parameters'),
    notes: text('notes'),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull(),
  },
  (t) => [
    index('parts_family_idx').on(t.partFamilyId),
    check('parts_kind_ck', sql`${t.kind} IN (${list(PART_KINDS)})`),
    check('parts_level_ck', sql`${t.level} IN (${list(LEVELS)})`),
  ],
);

/** Interfaces que una pieza ofrece o requiere. */
export const partInterfaces = sqliteTable(
  'part_interfaces',
  {
    partId: text('part_id')
      .notNull()
      .references(() => parts.id),
    interfaceId: text('interface_id')
      .notNull()
      .references(() => interfaces.id),
    role: text('role', { enum: ['offers', 'requires'] as const }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.partId, t.interfaceId, t.role] }),
    index('part_interfaces_iface_idx').on(t.interfaceId),
    check('part_interfaces_role_ck', sql`${t.role} IN ('offers','requires')`),
  ],
);

// --- Cotas y activos -------------------------------------------------------------------------------

/**
 * Cotas con fuente, confianza y fecha. Polimórfica (`subject_type` + `subject_id`): la integridad
 * del sujeto la valida la capa de datos y las semillas. Lo desconocido: `status = 'pending'` y todo
 * NULL; nunca un valor inventado.
 */
export const dimensions = sqliteTable(
  'dimensions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    subjectType: text('subject_type', { enum: DIMENSION_SUBJECT_TYPES }).notNull(),
    subjectId: text('subject_id').notNull(),
    key: text('key').notNull(),
    /** Valor publicado, sin redondear (las interfaces vienen de pulgadas: 5,23 mm). */
    value: real('value'),
    valueMin: real('value_min'),
    valueMax: real('value_max'),
    unit: text('unit', { enum: DIMENSION_UNIT }).notNull(),
    status: text('status', { enum: DIMENSION_STATUS }).notNull(),
    /** JSON: lista de URLs https. */
    sources: text('sources').notNull(),
    confidence: text('confidence', { enum: CONFIDENCE }),
    checkedOn: text('checked_on'),
    note: text('note'),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull(),
    /** Edición (0007): ver `interfaces.version`. Las cotas no se dan de baja: se marcan pendientes (sin dato). */
    version: integer('version').notNull().default(0),
    updatedAt: text('updated_at'),
  },
  (t) => [
    uniqueIndex('dimensions_subject_key_uq').on(t.subjectType, t.subjectId, t.key),
    check('dimensions_subject_type_ck', sql`${t.subjectType} IN (${list(DIMENSION_SUBJECT_TYPES)})`),
    check('dimensions_unit_ck', sql`${t.unit} IN (${list(DIMENSION_UNIT)})`),
    check('dimensions_status_ck', sql`${t.status} IN (${list(DIMENSION_STATUS)})`),
    check('dimensions_confidence_ck', sql`${t.confidence} IS NULL OR ${t.confidence} IN (${list(CONFIDENCE)})`),
    check(
      'dimensions_nonnegative_ck',
      sql`(${t.value} IS NULL OR ${t.value} >= 0) AND (${t.valueMin} IS NULL OR ${t.valueMin} >= 0) AND (${t.valueMax} IS NULL OR ${t.valueMax} >= 0)`,
    ),
    // Desconocida: nada relleno. Conocida: valor (o rango), fuente, confianza y fecha.
    check(
      'dimensions_honest_ck',
      sql`(${t.status} = 'pending' AND ${t.value} IS NULL AND ${t.valueMin} IS NULL AND ${t.valueMax} IS NULL AND ${t.confidence} IS NULL AND ${t.checkedOn} IS NULL AND json_array_length(${t.sources}) = 0)
        OR (${t.status} <> 'pending' AND (${t.value} IS NOT NULL OR ${t.valueMin} IS NOT NULL OR ${t.valueMax} IS NOT NULL) AND ${t.confidence} IS NOT NULL AND ${t.checkedOn} IS NOT NULL AND json_array_length(${t.sources}) > 0)`,
    ),
    check('dimensions_range_ck', sql`${t.valueMin} IS NULL OR ${t.valueMax} IS NULL OR ${t.valueMin} <= ${t.valueMax}`),
  ],
);

/** Referencia a un activo (nivel y licencia). Los binarios viven en R2 privado: aquí solo su clave. */
export const assets = sqliteTable(
  'assets',
  {
    id: text('id').primaryKey(),
    partId: text('part_id').references(() => parts.id),
    replicaId: text('replica_id').references(() => replicas.id),
    view: text('view', { enum: ASSET_VIEW }).notNull(),
    level: text('level', { enum: LEVELS }).notNull(),
    licenseStatus: text('license_status', { enum: ASSET_LICENSE }).notNull(),
    licenseText: text('license_text'),
    sourceUrl: text('source_url'),
    /** Clave del objeto en R2 (nunca el binario). NULL = aún no subido. */
    r2Key: text('r2_key'),
    sha256: text('sha256'),
    publishable: integer('publishable', { mode: 'boolean' }).notNull().default(false),
    /**
     * Estado de publicación (0004): `interno` no sale de casa; `preview` se ve solo fuera de producción, con su atribución;
     * `publico` es lo único que se sirve en producción y exige `publishable` y la revisión humana de procedencia.
     * Las reglas cruzadas (`publico` ⇒ publishable, revisión y no demo; `preview` ⇒ no third-party) las comprueba un
     * CHECK de columna en la migración 0004 (SQLite no admite añadir un CHECK de tabla sin reconstruirla) y un disparador de inserción
     * en la 0005 (revisor con texto y fecha ISO; los cambios posteriores solo los vigila el CHECK). NINGUNO de los dos está en este esquema ni en el snapshot de drizzle-kit:
     * `test/core.test.ts` comprueba en `sqlite_master` que siguen en la base. No los quites al regenerar migraciones.
     */
    publicationState: text('publication_state', { enum: ASSET_PUBLICATION }).notNull().default('interno'),
    /** Atribución exacta de la licencia (CC BY la exige; se da también en CC0). NULL = sin atribución. */
    attribution: text('attribution'),
    /** «Derivada de X de Y»: qué se modificó del modelo de origen. */
    derivation: text('derivation'),
    provenanceReviewedBy: text('provenance_reviewed_by'),
    provenanceReviewedOn: text('provenance_reviewed_on'),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull(),
  },
  (t) => [
    index('assets_part_idx').on(t.partId),
    index('assets_replica_idx').on(t.replicaId),
    check('assets_view_ck', sql`${t.view} IN (${list(ASSET_VIEW)})`),
    check('assets_level_ck', sql`${t.level} IN (${list(LEVELS)})`),
    check('assets_license_ck', sql`${t.licenseStatus} IN (${list(ASSET_LICENSE)})`),
    check('assets_one_owner_ck', sql`(${t.partId} IS NULL) <> (${t.replicaId} IS NULL)`),
    // Principio 5: solo se publica lo propio o lo cedido; las fotos de terceros son referencia interna.
    check(
      'assets_publishable_ck',
      sql`${t.publishable} = 0 OR (${t.licenseStatus} <> 'third-party-reference' AND ${t.isDemo} = 0)`,
    ),
  ],
);

// --- Compatibilidad del Banco (0008, ADR-0015/0016) --------------------------------------------------------------
// Ranuras, monturas, adaptadores y excepciones: las reglas que el motor (B2) combina con las interfaces y las cotas.
// Principios 2 y 3: una regla SIN fuente no existe. Las cuatro tablas llevan tipo de fuente, URLs https (JSON), confianza y
// fecha de comprobación, todo obligatorio y comprobado por CHECK; lo desconocido (huella en el raíl, posición) es NULL + bandera,
// nunca un valor supuesto. La relación con el catálogo es por id (slug, ADR-0012). Sin disparadores ni acciones de clave foránea:
// la baja es lógica (`deleted_at`) y lo vigente se filtra al leer.
export const RULE_SOURCE_KINDS = ['estandar', 'fabricante', 'manual'] as const;
export const SLOT_CARDINALITY = ['one', 'many'] as const;
export const POSITION_STATUS = ['ilustrativa', 'citada'] as const;
export const FOOTPRINT_STATUS = ['cited', 'pending'] as const;
/** Mismos valores que `VERDICTS` de `@taller6mm/compat` (un test lo comprueba). */
export const OVERRIDE_VERDICTS = [
  'compatible',
  'compatible_con_adaptador',
  'requiere_modificacion',
  'incompatible',
  'desconocido',
] as const;

/** Columnas de procedencia y de edición comunes a toda regla de compatibilidad. */
const reglaColumnas = () => ({
  sourceKind: text('source_kind', { enum: RULE_SOURCE_KINDS }).notNull(),
  /** JSON: lista de URLs https (al menos una). */
  sourceUrls: text('source_urls').notNull(),
  /** ISO 8601 (día, UTC) de la última comprobación. */
  sourceCheckedOn: text('source_checked_on').notNull(),
  confidence: text('confidence', { enum: CONFIDENCE }).notNull(),
  isDemo: integer('is_demo', { mode: 'boolean' }).notNull(),
  version: integer('version').notNull().default(0),
  updatedAt: text('updated_at'),
  /** Baja lógica: NULL = vigente. */
  deletedAt: text('deleted_at'),
});

/** CHECK de procedencia compartidos (el nombre lleva el prefijo de la tabla). */
const reglaChecks = (
  p: string,
  t: {
    sourceKind: AnySQLiteColumn;
    sourceUrls: AnySQLiteColumn;
    sourceCheckedOn: AnySQLiteColumn;
    confidence: AnySQLiteColumn;
  },
) => [
  check(`${p}_source_kind_ck`, sql`${t.sourceKind} IN (${list(RULE_SOURCE_KINDS)})`),
  check(`${p}_confidence_ck`, sql`${t.confidence} IN (${list(CONFIDENCE)})`),
  // Sin fuente no hay regla: lista JSON válida, de 1 a 8 URLs y con la primera URL en https; fecha con forma AAAA-MM-DD.
  check(
    `${p}_sourced_ck`,
    sql`json_valid(${t.sourceUrls}) AND json_array_length(${t.sourceUrls}) BETWEEN 1 AND 8 AND json_extract(${t.sourceUrls}, '$[0]') LIKE 'https://%' AND ${t.sourceCheckedOn} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`,
  ),
];

/** Ranura de una plataforma o de una pieza (la pieza añade ranuras: el build es un árbol, docs/03 §3.2). */
export const slots = sqliteTable(
  'slots',
  {
    id: text('id').primaryKey(),
    platformId: text('platform_id').references(() => platforms.id),
    partId: text('part_id').references(() => parts.id),
    /** `rail.top`, `muzzle`…: minúsculas, dígitos, puntos y guiones bajos. */
    slotKey: text('slot_key').notNull(),
    acceptsInterfaceId: text('accepts_interface_id')
      .notNull()
      .references(() => interfaces.id),
    cardinality: text('cardinality', { enum: SLOT_CARDINALITY }).notNull(),
    required: integer('required', { mode: 'boolean' }).notNull(),
    /** Posición esquemática normalizada (0-1) para la vista 2D; ambas o ninguna. NULL = sin posición. */
    positionX: real('position_x'),
    positionY: real('position_y'),
    /** `ilustrativa` salvo que una fuente cite la posición real. */
    positionStatus: text('position_status', { enum: POSITION_STATUS }).notNull().default('ilustrativa'),
    ...reglaColumnas(),
  },
  (t) => [
    uniqueIndex('slots_platform_key_uq')
      .on(t.platformId, t.slotKey)
      .where(sql`${t.platformId} IS NOT NULL AND ${t.deletedAt} IS NULL`),
    uniqueIndex('slots_part_key_uq')
      .on(t.partId, t.slotKey)
      .where(sql`${t.partId} IS NOT NULL AND ${t.deletedAt} IS NULL`),
    index('slots_accepts_idx').on(t.acceptsInterfaceId),
    check('slots_one_owner_ck', sql`(${t.platformId} IS NULL) <> (${t.partId} IS NULL)`),
    check('slots_key_ck', sql`length(${t.slotKey}) BETWEEN 1 AND 64 AND ${t.slotKey} NOT GLOB '*[^a-z0-9._]*'`),
    check('slots_cardinality_ck', sql`${t.cardinality} IN (${list(SLOT_CARDINALITY)})`),
    check('slots_position_status_ck', sql`${t.positionStatus} IN (${list(POSITION_STATUS)})`),
    check(
      'slots_position_ck',
      sql`(${t.positionX} IS NULL AND ${t.positionY} IS NULL) OR (${t.positionX} IS NOT NULL AND ${t.positionY} IS NOT NULL AND ${t.positionX} BETWEEN 0 AND 1 AND ${t.positionY} BETWEEN 0 AND 1)`,
    ),
    ...reglaChecks('slots', t),
  ],
);

/**
 * Ranura de UNA réplica (0010). Una plataforma agrupa réplicas que difieren en lo que importa (el pozo del cargador, la
 * rosca de boca), así que un hecho citado de una sola no puede colgar de la plataforma. Sale en el snapshot como ranura de
 * plataforma con `replicaSlug` y sustituye, para esa réplica, a la de plataforma de la misma clave. Va en tabla aparte
 * porque el índice único de `slots` (plataforma, clave) impide dos réplicas con la misma clave y cambiarlo no es aditivo.
 */
export const replicaSlots = sqliteTable(
  'replica_slots',
  {
    id: text('id').primaryKey(),
    replicaId: text('replica_id')
      .notNull()
      .references(() => replicas.id),
    slotKey: text('slot_key').notNull(),
    acceptsInterfaceId: text('accepts_interface_id')
      .notNull()
      .references(() => interfaces.id),
    cardinality: text('cardinality', { enum: SLOT_CARDINALITY }).notNull(),
    required: integer('required', { mode: 'boolean' }).notNull(),
    positionX: real('position_x'),
    positionY: real('position_y'),
    positionStatus: text('position_status', { enum: POSITION_STATUS }).notNull().default('ilustrativa'),
    ...reglaColumnas(),
  },
  (t) => [
    uniqueIndex('replica_slots_key_uq').on(t.replicaId, t.slotKey).where(sql`${t.deletedAt} IS NULL`),
    index('replica_slots_accepts_idx').on(t.acceptsInterfaceId),
    check('replica_slots_key_ck', sql`length(${t.slotKey}) BETWEEN 1 AND 64 AND ${t.slotKey} NOT GLOB '*[^a-z0-9._]*'`),
    check('replica_slots_cardinality_ck', sql`${t.cardinality} IN (${list(SLOT_CARDINALITY)})`),
    check('replica_slots_position_status_ck', sql`${t.positionStatus} IN (${list(POSITION_STATUS)})`),
    check(
      'replica_slots_position_ck',
      sql`(${t.positionX} IS NULL AND ${t.positionY} IS NULL) OR (${t.positionX} IS NOT NULL AND ${t.positionY} IS NOT NULL AND ${t.positionX} BETWEEN 0 AND 1 AND ${t.positionY} BETWEEN 0 AND 1)`,
    ),
    ...reglaChecks('replica_slots', t),
  ],
);

/**
 * Exclusión declarada (0010): «una ranura que ofrece `slot` NO admite una pieza que exige `part`», porque la ficha lo dice
 * expresamente. Es lo único que da `incompatible` por interfaz: que dos interfaces sean distintas no basta.
 */
export const interfaceExclusions = sqliteTable(
  'interface_exclusions',
  {
    id: text('id').primaryKey(),
    slotInterfaceId: text('slot_interface_id')
      .notNull()
      .references(() => interfaces.id),
    partInterfaceId: text('part_interface_id')
      .notNull()
      .references(() => interfaces.id),
    ...reglaColumnas(),
  },
  (t) => [
    uniqueIndex('interface_exclusions_pair_uq')
      .on(t.slotInterfaceId, t.partInterfaceId)
      .where(sql`${t.deletedAt} IS NULL`),
    index('interface_exclusions_part_idx').on(t.partInterfaceId),
    check('interface_exclusions_distinct_ck', sql`${t.slotInterfaceId} <> ${t.partInterfaceId}`),
    ...reglaChecks('interface_exclusions', t),
  ],
);

/** Cómo se monta una pieza: clase de ranura, interfaz que requiere y huella en el raíl (NULL = desconocida). */
export const mounts = sqliteTable(
  'mounts',
  {
    id: text('id').primaryKey(),
    partId: text('part_id')
      .notNull()
      .references(() => parts.id),
    /** Clase de la ranura donde se monta (`rail`, `handguard`…), con el mismo formato que `slot_key`. */
    slotClass: text('slot_class').notNull(),
    requiredInterfaceId: text('required_interface_id')
      .notNull()
      .references(() => interfaces.id),
    /** Ranuras de raíl que ocupa; NULL + `pending` = desconocido (nunca se supone). */
    railFootprintSlots: integer('rail_footprint_slots'),
    footprintStatus: text('footprint_status', { enum: FOOTPRINT_STATUS }).notNull().default('pending'),
    ...reglaColumnas(),
  },
  (t) => [
    uniqueIndex('mounts_part_class_iface_uq')
      .on(t.partId, t.slotClass, t.requiredInterfaceId)
      .where(sql`${t.deletedAt} IS NULL`),
    index('mounts_interface_idx').on(t.requiredInterfaceId),
    check('mounts_class_ck', sql`length(${t.slotClass}) BETWEEN 1 AND 64 AND ${t.slotClass} NOT GLOB '*[^a-z0-9._]*'`),
    check('mounts_footprint_status_ck', sql`${t.footprintStatus} IN (${list(FOOTPRINT_STATUS)})`),
    // Desconocida: nada relleno. Conocida: al menos una ranura.
    check(
      'mounts_footprint_honest_ck',
      sql`(${t.footprintStatus} = 'pending' AND ${t.railFootprintSlots} IS NULL) OR (${t.footprintStatus} = 'cited' AND ${t.railFootprintSlots} IS NOT NULL AND ${t.railFootprintSlots} >= 1)`,
    ),
    ...reglaChecks('mounts', t),
  ],
);

/** Adaptador: la pieza que convierte la interfaz A en la B (el motor busca en este grafo, máximo 2 saltos). */
export const adapters = sqliteTable(
  'adapters',
  {
    id: text('id').primaryKey(),
    fromInterfaceId: text('from_interface_id')
      .notNull()
      .references(() => interfaces.id),
    toInterfaceId: text('to_interface_id')
      .notNull()
      .references(() => interfaces.id),
    partId: text('part_id')
      .notNull()
      .references(() => parts.id),
    ...reglaColumnas(),
  },
  (t) => [
    uniqueIndex('adapters_from_to_part_uq')
      .on(t.fromInterfaceId, t.toInterfaceId, t.partId)
      .where(sql`${t.deletedAt} IS NULL`),
    index('adapters_from_idx').on(t.fromInterfaceId),
    index('adapters_to_idx').on(t.toInterfaceId),
    index('adapters_part_idx').on(t.partId),
    check('adapters_distinct_ck', sql`${t.fromInterfaceId} <> ${t.toInterfaceId}`),
    ...reglaChecks('adapters', t),
  ],
);

/** Excepción conocida y verificada que contradice al estándar (docs/03 §5.2 regla 5). Siempre con motivo y fuente. */
export const compatOverrides = sqliteTable(
  'compat_overrides',
  {
    id: text('id').primaryKey(),
    /** La pieza a la que se refiere la excepción. */
    partId: text('part_id')
      .notNull()
      .references(() => parts.id),
    /** Sujeto contra el que se evalúa: exactamente uno de los tres. */
    targetPlatformId: text('target_platform_id').references(() => platforms.id),
    targetReplicaId: text('target_replica_id').references(() => replicas.id),
    targetPartId: text('target_part_id').references(() => parts.id),
    /** Ranura concreta afectada; NULL = cualquiera. */
    slotKey: text('slot_key'),
    verdict: text('verdict', { enum: OVERRIDE_VERDICTS }).notNull(),
    reason: text('reason').notNull(),
    ...reglaColumnas(),
  },
  (t) => [
    index('compat_overrides_part_idx').on(t.partId),
    index('compat_overrides_platform_idx').on(t.targetPlatformId),
    index('compat_overrides_replica_idx').on(t.targetReplicaId),
    index('compat_overrides_target_part_idx').on(t.targetPartId),
    check(
      'compat_overrides_one_target_ck',
      sql`(${t.targetPlatformId} IS NOT NULL) + (${t.targetReplicaId} IS NOT NULL) + (${t.targetPartId} IS NOT NULL) = 1`,
    ),
    check('compat_overrides_verdict_ck', sql`${t.verdict} IN (${list(OVERRIDE_VERDICTS)})`),
    check('compat_overrides_reason_ck', sql`length(trim(${t.reason})) BETWEEN 1 AND 500`),
    check(
      'compat_overrides_slot_key_ck',
      sql`${t.slotKey} IS NULL OR (length(${t.slotKey}) BETWEEN 1 AND 64 AND ${t.slotKey} NOT GLOB '*[^a-z0-9._]*')`,
    ),
    ...reglaChecks('compat_overrides', t),
  ],
);

// ── Trastienda (T1): personal, sesiones y auditoría ─────────────────────────────────────────────────────────
// Sin registro abierto: las cuentas las crea el script `pnpm trastienda:crear-admin`. Las fechas son ISO 8601 en UTC.
// Los disparadores de `audit_log` (solo añadir) van en la migración 0006 y NO están en este esquema ni en el snapshot de
// drizzle-kit (como los de 0005): `test/trastienda.test.ts` comprueba en `sqlite_master` que siguen en la base.
export const STAFF_ROLES = ['staff', 'admin'] as const;

export const staffUsers = sqliteTable(
  'staff_users',
  {
    id: text('id').primaryKey(),
    /** Siempre en minúsculas y sin espacios (lo garantiza el CHECK): una cuenta por correo. */
    email: text('email').notNull().unique(),
    role: text('role', { enum: STAFF_ROLES }).notNull(),
    /** `scrypt$N$r$p$sal$hash` (packages/auth). Nunca se devuelve ni se registra. */
    passwordHash: text('password_hash').notNull(),
    createdAt: text('created_at').notNull(),
    passwordChangedAt: text('password_changed_at').notNull(),
    /** Fallos seguidos desde el último acierto: base del bloqueo progresivo. */
    failedLogins: integer('failed_logins').notNull().default(0),
    /** Instante ISO hasta el que la cuenta rechaza inicios de sesión; NULL = sin bloqueo. */
    lockedUntil: text('locked_until'),
  },
  (t) => [
    check('staff_users_role_ck', sql`${t.role} IN (${list(STAFF_ROLES)})`),
    check('staff_users_email_ck', sql`${t.email} = lower(trim(${t.email})) AND instr(${t.email}, '@') > 1`),
    check('staff_users_failed_ck', sql`${t.failedLogins} >= 0`),
  ],
);

export const staffSessions = sqliteTable(
  'staff_sessions',
  {
    /** SHA-256 (hex) del token de la cookie: un volcado de la base no da sesiones válidas. */
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => staffUsers.id),
    createdAt: text('created_at').notNull(),
    lastSeenAt: text('last_seen_at').notNull(),
    /** Caducidad absoluta. */
    expiresAt: text('expires_at').notNull(),
  },
  (t) => [index('staff_sessions_user_idx').on(t.userId), index('staff_sessions_expires_idx').on(t.expiresAt)],
);

/** Registro de auditoría de solo añadir (disparadores en 0006). Sin IP en claro ni contraseñas. */
export const auditLog = sqliteTable(
  'audit_log',
  {
    /** ULID: ordenable por tiempo. */
    id: text('id').primaryKey(),
    /** NULL en lo que no tiene actor (un inicio de sesión fallido). Sin clave foránea: la auditoría sobrevive a todo. */
    actorId: text('actor_id'),
    accion: text('accion').notNull(),
    entidad: text('entidad').notNull(),
    entidadId: text('entidad_id'),
    antesJson: text('antes_json'),
    despuesJson: text('despues_json'),
    /** ISO 8601 UTC. */
    cuando: text('cuando').notNull(),
    /** HMAC-SHA-256(secreto, día UTC | IP agrupada), truncado: no se puede enlazar entre días (RGPD). */
    ipHash: text('ip_hash'),
    requestId: text('request_id'),
  },
  (t) => [
    index('audit_log_cuando_idx').on(t.cuando),
    index('audit_log_actor_idx').on(t.actorId),
    index('audit_log_entidad_idx').on(t.entidad, t.entidadId),
  ],
);

/**
 * Reindexados de la búsqueda pendientes (0007). El índice FTS5 vive en otra base (`busqueda`), así que no puede ir en la misma
 * transacción que el cambio: la escritura deja aquí una marca (en SU transacción) y el reindexado la borra al terminar. Si falla,
 * la marca sobrevive y se reintenta en la siguiente escritura o con el reindexado total (T5). Una fila por registro.
 */
export const reindexPending = sqliteTable(
  'reindex_pending',
  {
    kind: text('kind').notNull(),
    entityId: text('entity_id').notNull(),
    /** Instante ISO en que se pidió. */
    requestedAt: text('requested_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.entityId] })],
);
