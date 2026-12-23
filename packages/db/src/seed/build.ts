// Construye las semillas de `core` y `busqueda` a partir del catálogo JSON (`catalogo/`). Lógica pura:
// recibe el JSON ya leído y devuelve sentencias SQL, sin tocar disco ni red. Todo lo sembrado lleva
// `is_demo = 1` (principio 2): es catálogo de ejemplo hasta que haya fuente por réplica.
//
// Reglas de honestidad que aplica al importar (ADR-0011, ADR-0012):
//   - una cota solo entra con valor si trae URL https de fuente; si no, no se siembra (se cuenta en el informe);
//   - lo desconocido se siembra como cota `pending` (todo NULL), nunca como un número supuesto;
//   - cada cota pasa por `DimensionSchema` de `@taller6mm/domain` antes de convertirse en SQL.
import {
  type Confidence,
  type Dimension,
  DimensionSchema,
  type FidelityLevel,
  type IsoDateSchema,
  MARCA_DESCONOCIDA,
  ReplicaWebAssetsManifestSchema,
} from '@taller6mm/domain';
import { getTableColumns, getTableName } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { z } from 'zod';
import { SEARCH_TABLE } from '../busqueda.ts';
import * as core from '../core.ts';
import {
  CotasFileSchema,
  FamiliasFileSchema,
  InterfacesFileSchema,
  NombresPiezasFileSchema,
  PiezasFileSchema,
  PlataformasFileSchema,
  type RawCatalog,
  SemillaAkTanda1Schema,
  SemillaBancoSchema,
  SemillaM4Tanda1Schema,
  SemillaM4Tanda2Schema,
} from './sources.ts';
import { SemillaTanda3Schema } from './tanda3.ts';
import { SemillaPistolasTanda4Schema } from './tanda4.ts';

type Insert<T extends SQLiteTable> = T['$inferInsert'];
type IsoDate = typeof IsoDateSchema._output;

export interface SeedReport {
  rows: Record<string, number>;
  /** Cotas de piezas que no se siembran como valor por no tener URL de fuente. */
  droppedUnsourcedPartDimensions: number;
  /** Cotas de réplica sin réplica sembrada a la que colgarlas. */
  skippedReplicaDimensions: number;
  /** Interfaces citadas por piezas que no tienen ficha en el catálogo (se crean `proposed`). */
  proposedInterfaces: string[];
}

export interface Seed {
  statements: string[];
  report: SeedReport;
}

// --- SQL ------------------------------------------------------------------------------------------

export function sqlLiteral(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new RangeError(`Número no finito en la semilla: ${value}`);
    return String(value);
  }
  if (value.includes('\0')) throw new RangeError('Cadena con NUL en la semilla');
  return `'${value.replaceAll("'", "''")}'`;
}

/** INSERT por lotes (D1 limita las variables, no los literales; 50 filas por sentencia es holgado). */
export function insertStatements<T extends SQLiteTable>(table: T, rows: Insert<T>[], batch = 50): string[] {
  const name = getTableName(table);
  const todas = Object.entries(getTableColumns(table)) as [string, { name: string; hasDefault: boolean }][];
  const out: string[] = [];
  for (let i = 0; i < rows.length; i += batch) {
    const lote = rows.slice(i, i + batch) as Record<string, string | number | boolean | null | undefined>[];
    // Una columna con valor por defecto que ninguna fila del lote rellena se omite: así manda el defecto de la base
    // (p. ej. `version` de la 0007) y no un NULL explícito que rompería su NOT NULL.
    const columns = todas.filter(([key, c]) => !(c.hasDefault && lote.every((r) => r[key] === undefined)));
    const values = lote.map((record) => `(${columns.map(([key]) => sqlLiteral(record[key])).join(', ')})`);
    out.push(
      `INSERT INTO \`${name}\` (${columns.map(([, c]) => `\`${c.name}\``).join(', ')}) VALUES\n${values.join(',\n')}`,
    );
  }
  return out;
}

// --- Normalización --------------------------------------------------------------------------------

const CONFIDENCE_MAP = { alta: 'high', media: 'medium', baja: 'low' } as const satisfies Record<string, Confidence>;
const confidence = (c: keyof typeof CONFIDENCE_MAP | null | undefined): Confidence | null =>
  c ? CONFIDENCE_MAP[c] : null;

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replaceAll('&', ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Los `fabricantes` del catálogo traen notas entre paréntesis y, por haberse separado por comas,
 * fragmentos como «NGRS)». Devuelve nombres de marca limpios: sin paréntesis, sin fragmentos sueltos
 * y con «A/B» separado en dos marcas. «aftermarket» no es una marca.
 */
export function cleanBrands(raw: readonly string[]): string[] {
  const out: string[] = [];
  for (const entry of raw) {
    if (entry.includes(')') && !entry.includes('(')) continue; // fragmento «NGRS)»
    const base = entry.replace(/\s*\(.*$/, '').trim();
    for (const name of base.split('/')) {
      const brand = name.trim();
      if (brand && brand.toLowerCase() !== 'aftermarket') out.push(MARCAS_ALIAS[brand] ?? brand);
    }
  }
  return [...new Set(out)];
}

/** Una misma marca escrita de dos formas en el catálogo (revisión de diseño de C3, I9): se unifica al nombre habitual. */
const MARCAS_ALIAS: Readonly<Record<string, string>> = {
  KJW: 'KJ Works',
  'Wolverine Airsoft': 'Wolverine',
  'Jing Gong': 'JG',
};

/** Fuentes secundarias (enciclopedias): sirven para citar, no para dar por verificado. */
const esFuenteSecundaria = (url: string | null | undefined): boolean => /(^|\.)wikipedia\.org\b/.test(url ?? '');

const dim = (d: Dimension & { isDemo?: boolean }): Insert<typeof core.dimensions> => {
  const parsed = DimensionSchema.parse(d);
  return {
    subjectType: parsed.subjectType,
    subjectId: parsed.subjectId,
    key: parsed.key,
    value: parsed.value,
    valueMin: parsed.min,
    valueMax: parsed.max,
    unit: parsed.unit,
    status: parsed.status,
    sources: JSON.stringify(parsed.sources),
    confidence: parsed.confidence,
    checkedOn: parsed.checkedOn,
    note: parsed.note,
    isDemo: true,
  };
};

const pending = (subjectType: Dimension['subjectType'], subjectId: string, key: string, note: string | null) =>
  dim({
    subjectType,
    subjectId,
    key,
    value: null,
    min: null,
    max: null,
    unit: 'mm',
    status: 'pending',
    sources: [],
    confidence: null,
    checkedOn: null,
    note,
  });

/** Cota de la semilla de fichas citadas → fila. Pulgadas a mm conservando la cifra publicada en la nota. */
type CotaSemilla = Omit<z.infer<typeof SemillaM4Tanda1Schema>['replicas'][number]['cotas'][number], 'estado'> & {
  /** `verified` solo si la fuente es el dominio oficial de la marca; cualquier otro caso con valor entra como citada. */
  estado?: 'verified' | 'cited' | 'pending' | null | undefined;
};
export function cotaSemilla(subjectType: 'replica' | 'part', subjectId: string, c: CotaSemilla) {
  const unit = c.unidad === 'count' ? 'count' : 'mm';
  if (c.valor === null) return { ...pending(subjectType, subjectId, c.clave, c.nota), unit } as const;
  const inches = c.unidad === 'in';
  return dim({
    subjectType,
    subjectId,
    key: c.clave,
    value: inches ? Number((c.valor * 25.4).toFixed(2)) : c.valor,
    min: null,
    max: null,
    unit,
    status: c.estado === 'verified' ? 'verified' : 'cited',
    sources: [c.fuente ?? ''],
    confidence: confidence(c.confianza),
    checkedOn: c.fecha_consulta as IsoDate,
    note: [inches ? `Publicado como ${c.valor} in.` : null, c.nota].filter(Boolean).join(' ') || null,
  });
}

// --- Construcción ---------------------------------------------------------------------------------

const DEMO_CLEANUP = [
  // Las reglas del Banco apuntan a piezas, réplicas e interfaces: se borran antes que ellas.
  'DELETE FROM `compat_overrides` WHERE `is_demo` = 1',
  'DELETE FROM `interface_exclusions` WHERE `is_demo` = 1',
  'DELETE FROM `adapters` WHERE `is_demo` = 1',
  'DELETE FROM `mounts` WHERE `is_demo` = 1',
  'DELETE FROM `slots` WHERE `is_demo` = 1',
  'DELETE FROM `replica_slots` WHERE `is_demo` = 1',
  'DELETE FROM `assets` WHERE `is_demo` = 1',
  'DELETE FROM `dimensions` WHERE `is_demo` = 1',
  'DELETE FROM `part_interfaces` WHERE `part_id` IN (SELECT `id` FROM `parts` WHERE `is_demo` = 1)',
  'DELETE FROM `parts` WHERE `is_demo` = 1',
  'DELETE FROM `part_family_interfaces` WHERE `part_family_id` IN (SELECT `id` FROM `part_families` WHERE `is_demo` = 1)',
  'DELETE FROM `part_family_platform_families` WHERE `part_family_id` IN (SELECT `id` FROM `part_families` WHERE `is_demo` = 1)',
  'DELETE FROM `part_families` WHERE `is_demo` = 1',
  'DELETE FROM `categories` WHERE `is_demo` = 1 AND `parent_id` IS NOT NULL',
  'DELETE FROM `categories` WHERE `is_demo` = 1',
  'DELETE FROM `replicas` WHERE `is_demo` = 1',
  'DELETE FROM `platform_brands` WHERE `platform_id` IN (SELECT `id` FROM `platforms` WHERE `is_demo` = 1)',
  'DELETE FROM `platform_interfaces` WHERE `platform_id` IN (SELECT `id` FROM `platforms` WHERE `is_demo` = 1)',
  'DELETE FROM `platforms` WHERE `is_demo` = 1',
  'DELETE FROM `interfaces` WHERE `is_demo` = 1',
  'DELETE FROM `platform_families` WHERE `is_demo` = 1',
  'DELETE FROM `brands` WHERE `is_demo` = 1',
];

/**
 * Todas las tandas de fichas citadas como una sola: réplicas y accesorios concatenados y marcas sin repetir. Solo la M4
 * tanda 1 es obligatoria; las demás son opcionales para que un catálogo antiguo siga sembrándose.
 */
function parseSemillas(raw: RawCatalog) {
  const m4 = SemillaM4Tanda1Schema.parse(raw.semillaM4Tanda1);
  const ak = raw.semillaAkTanda1 === undefined ? null : SemillaAkTanda1Schema.parse(raw.semillaAkTanda1);
  const m4t2 = raw.semillaM4Tanda2 === undefined ? null : SemillaM4Tanda2Schema.parse(raw.semillaM4Tanda2);
  const t3 = raw.semillaTanda3 === undefined ? null : SemillaTanda3Schema.parse(raw.semillaTanda3);
  const t4 =
    raw.semillaPistolasTanda4 === undefined ? null : SemillaPistolasTanda4Schema.parse(raw.semillaPistolasTanda4);
  const bancos = (raw.semillasBanco ?? []).map((b) => SemillaBancoSchema.parse(b));
  return {
    semilla: {
      ...m4,
      marcas: [
        ...new Set([
          ...m4.marcas,
          ...(ak?.marcas ?? []),
          ...(m4t2?.marcas ?? []),
          ...(t3?.marcas ?? []),
          ...(t4?.marcas ?? []),
        ]),
      ],
      replicas: [...m4.replicas, ...(ak?.replicas ?? []), ...(t3?.replicas ?? []), ...(t4?.replicas ?? [])],
      accesorios: [
        ...m4.accesorios,
        ...(ak?.accesorios ?? []),
        ...(m4t2?.accesorios ?? []),
        ...(t3?.accesorios ?? []),
        ...(t4?.accesorios ?? []),
        ...bancos.flatMap((b) => b.accesorios),
      ],
    },
    interfacesNuevas: [...(ak?.interfaces_nuevas ?? []), ...(t4?.interfaces_nuevas ?? [])],
    interfacesPropuestas: [
      ...(m4t2?.interfaces_propuestas ?? []),
      ...(t3?.interfaces_propuestas ?? []),
      ...bancos.flatMap((b) => b.interfaces_propuestas),
    ],
    bancos,
    familiasNuevas: [...(ak?.familias_nuevas ?? []), ...(t3?.familias_nuevas ?? []), ...(t4?.familias_nuevas ?? [])],
  };
}

function parseAll(raw: RawCatalog) {
  const { semilla, interfacesNuevas, interfacesPropuestas, familiasNuevas, bancos } = parseSemillas(raw);
  return {
    interfaces: [...InterfacesFileSchema.parse(raw.interfaces).interfaces, ...interfacesNuevas],
    plataformas: PlataformasFileSchema.parse(raw.plataformas),
    familias: [...FamiliasFileSchema.parse(raw.familias).familias, ...familiasNuevas],
    cotas: CotasFileSchema.parse(raw.cotas).cotas,
    nombres: NombresPiezasFileSchema.parse(raw.nombresPiezas).piezas,
    replicasWeb: ReplicaWebAssetsManifestSchema.parse(raw.replicasWeb).replicas,
    semilla,
    interfacesPropuestas,
    bancos,
    piezas: Object.entries(raw.piezas).map(([set, data]) => [set, PiezasFileSchema.parse(data)] as const),
  };
}

export function buildCoreSeed(raw: RawCatalog): Seed {
  const src = parseAll(raw);
  const report: SeedReport = {
    rows: {},
    droppedUnsourcedPartDimensions: 0,
    skippedReplicaDimensions: 0,
    proposedInterfaces: [],
  };
  const statements: string[] = [...DEMO_CLEANUP];
  const add = <T extends SQLiteTable>(table: T, rows: Insert<T>[]) => {
    report.rows[getTableName(table)] = rows.length;
    statements.push(...insertStatements(table, rows));
  };

  // Marcas (de fabricantes de plataformas y marcas de ejemplo de familias de piezas).
  const brandNames = new Map<string, string>();
  const noteBrand = (name: string) => {
    const id = slugify(name);
    if (id && !brandNames.has(id)) brandNames.set(id, name);
    return id;
  };
  const platformBrandPairs = new Set<string>();
  for (const p of src.plataformas.plataformas)
    for (const b of cleanBrands(p.fabricantes)) platformBrandPairs.add(`${p.id}\t${noteBrand(b)}`);
  for (const f of src.familias) for (const b of cleanBrands(f.marcas_ejemplo)) noteBrand(b);
  for (const b of src.semilla.marcas) noteBrand(b);
  /** La marca de una réplica o accesorio de la semilla debe estar declarada en `marcas` (no se crean al vuelo). */
  const declaredBrand = (name: string) => {
    const id = slugify(name);
    if (!brandNames.has(id)) throw new Error(`La marca «${name}» no está declarada en la semilla`);
    return id;
  };
  // Las réplicas con modelo 3D web no tienen fabricante conocido: se asocian a la marca «desconocida».
  if (src.replicasWeb.length) brandNames.set(MARCA_DESCONOCIDA.id, MARCA_DESCONOCIDA.nombre);
  add(
    core.brands,
    [...brandNames].map(([id, name]) => ({ id, name, isDemo: true })),
  );

  add(
    core.platformFamilies,
    src.plataformas.familias.map((f) => ({ id: f.id, name: f.nombre, isDemo: true })),
  );

  // Interfaces: las del catálogo, las propuestas por las piezas y las citadas sin ficha.
  const interfaceRows = new Map<string, Insert<typeof core.interfaces>>();
  for (const i of src.interfaces) {
    interfaceRows.set(i.id, {
      id: i.id,
      name: i.nombre,
      kind: i.tipo,
      description: i.descripcion,
      // `verified` solo con fuente primaria: una norma que solo cita Wikipedia queda pendiente de fuente primaria.
      status: i.estado === 'verificado' && !esFuenteSecundaria(i.fuente?.url) ? 'verified' : 'pending',
      sourceUrl: i.fuente?.url ?? null,
      sourceCheckedOn: i.fuente?.fecha_consulta ?? null,
      confidence: confidence(i.confianza),
      notes: i.notas,
      isDemo: true,
    });
  }
  for (const [, file] of src.piezas)
    for (const n of file.interfaces_nuevas)
      if (!interfaceRows.has(n.id))
        interfaceRows.set(n.id, {
          id: n.id,
          name: n.id,
          kind: null,
          description: n.descripcion,
          status: 'proposed',
          sourceUrl: null,
          sourceCheckedOn: null,
          confidence: null,
          notes: 'Propuesta por una tanda de piezas; sin ficha ni cotas en el catálogo.',
          isDemo: true,
        });
  for (const [, file] of src.piezas)
    for (const piece of file.piezas)
      for (const id of [...piece.requiere, ...piece.ofrece])
        if (!interfaceRows.has(id)) {
          report.proposedInterfaces.push(id);
          interfaceRows.set(id, {
            id,
            name: id,
            kind: null,
            description: null,
            status: 'proposed',
            sourceUrl: null,
            sourceCheckedOn: null,
            confidence: null,
            notes: 'Citada por piezas generadas; sin ficha ni cotas en el catálogo.',
            isDemo: true,
          });
        }
  // Interfaces que proponen las tandas (sin norma en el catálogo): `pending`, con su fuente y su confianza.
  for (const n of src.interfacesPropuestas)
    if (!interfaceRows.has(n.id))
      interfaceRows.set(n.id, {
        id: n.id,
        name: n.nombre,
        kind: n.tipo,
        description: n.descripcion,
        // `pending`, no `proposed`: tiene fuente y confianza, pero ninguna norma primaria que la verifique.
        status: 'pending',
        sourceUrl: n.fuente.url,
        sourceCheckedOn: n.fuente.fecha_consulta,
        confidence: confidence(n.confianza),
        notes: n.notas,
        isDemo: true,
      });
  report.proposedInterfaces = [...new Set(report.proposedInterfaces)].sort();
  add(core.interfaces, [...interfaceRows.values()]);

  // Plataformas y sus relaciones.
  add(
    core.platforms,
    src.plataformas.plataformas.map((p) => ({
      id: p.id,
      name: p.nombre,
      familyId: p.familia,
      mechanisms: JSON.stringify(p.mecanismos),
      variants: JSON.stringify(p.variantes),
      magazineWellInterfaceId: p.pozo_cargador,
      status: p.estado === 'verificado' ? ('verified' as const) : ('pending' as const),
      sourceUrl: p.fuente?.url ?? null,
      sourceCheckedOn: p.fuente?.fecha_consulta ?? null,
      confidence: confidence(p.confianza),
      notes: p.notas,
      isDemo: true,
    })),
  );
  add(
    core.platformInterfaces,
    src.plataformas.plataformas.flatMap((p) =>
      p.interfaces.map((interfaceId) => ({
        platformId: p.id,
        interfaceId,
        note: p.interfaces_notas?.[interfaceId] ?? null,
      })),
    ),
  );
  add(
    core.platformBrands,
    [...platformBrandPairs].map((pair) => {
      const [platformId = '', brandId = ''] = pair.split('\t');
      return { platformId, brandId };
    }),
  );

  // Categorías (los «grupos» del catálogo) y familias de piezas.
  const groups = [...new Set(src.familias.map((f) => f.grupo))];
  add(
    core.categories,
    groups.map((g) => ({ id: g, name: g, parentId: null, isDemo: true })),
  );
  add(
    core.partFamilies,
    src.familias.map((f) => ({
      id: f.id,
      name: f.nombre,
      categoryId: f.grupo,
      expectedLevel: f.nivel_esperado,
      appliesToAll: f.aplica_a.includes('*'),
      parameters: JSON.stringify(f.parametros),
      exampleBrands: JSON.stringify(cleanBrands(f.marcas_ejemplo)),
      status: f.estado === 'verificado' ? ('verified' as const) : ('pending' as const),
      sourceUrl: f.fuente?.url ?? null,
      sourceCheckedOn: f.fuente?.fecha_consulta ?? null,
      confidence: confidence(f.confianza),
      notes: f.notas,
      isDemo: true,
    })),
  );
  add(
    core.partFamilyPlatformFamilies,
    src.familias.flatMap((f) =>
      f.aplica_a.filter((a) => a !== '*').map((platformFamilyId) => ({ partFamilyId: f.id, platformFamilyId })),
    ),
  );
  add(
    core.partFamilyInterfaces,
    src.familias.flatMap((f) =>
      f.interfaces.map((interfaceId) => ({ partFamilyId: f.id, interfaceId, role: 'unspecified' as const })),
    ),
  );

  // Réplicas ilustrativas con modelo 3D web (T0, solo preview): fabricante y mecanismo desconocidos, sin cotas.
  const platformIds = new Set(src.plataformas.plataformas.map((p) => p.id));
  const replicaRows: Insert<typeof core.replicas>[] = [];
  const replicaAssetRows: Insert<typeof core.assets>[] = [];
  for (const r of src.replicasWeb) {
    if (!platformIds.has(r.plataforma)) throw new Error(`La réplica «${r.slug}» cuelga de una plataforma inexistente`);
    // Las semillas son de demostración (is_demo = 1) y la base impide que lo demo sea `publico`: eso llega con datos reales.
    if (r.estado_publicacion === 'publico')
      throw new Error(`«${r.slug}»: una semilla de demostración no puede estar en estado «publico»`);
    replicaRows.push({
      id: r.slug,
      platformId: r.plataforma,
      brandId: MARCA_DESCONOCIDA.id,
      model: r.nombre_corto,
      mechanism: null,
      level: r.nivel,
      sourceUrl: null,
      sourceCheckedOn: null,
      // La entradilla de la ficha (una línea). El aviso de «modelo ilustrativo» lo escribe la propia ficha.
      notes: r.descripcion,
      isDemo: true,
    });
    replicaAssetRows.push({
      id: `${r.slug}--3d`,
      partId: null,
      replicaId: r.slug,
      view: '3d',
      level: r.nivel,
      licenseStatus: r.license_status,
      licenseText: r.origen.licencia,
      sourceUrl: r.origen.url_ficha,
      r2Key: null,
      sha256: r.web.lod0.sha256,
      publishable: false,
      publicationState: r.estado_publicacion,
      attribution: r.atribucion,
      derivation: r.derivada,
      provenanceReviewedBy: r.revision_humana?.revisor ?? null,
      provenanceReviewedOn: r.revision_humana?.fecha ?? null,
      isDemo: true,
    });
  }
  // Réplicas de la semilla de fichas citadas: fuente de fabricante en cada una; T0 hasta que haya modelo; siempre demo.
  const dimensionRowsSemilla: Insert<typeof core.dimensions>[] = [];
  for (const r of src.semilla.replicas) {
    if (!platformIds.has(r.plataforma)) throw new Error(`La réplica «${r.id}» cuelga de una plataforma inexistente`);
    replicaRows.push({
      id: r.id,
      platformId: r.plataforma,
      brandId: declaredBrand(r.marca),
      model: r.modelo,
      mechanism: r.mecanismo,
      level: 'T0',
      sourceUrl: r.fuente.url,
      sourceCheckedOn: r.fuente.fecha_consulta,
      notes: r.notas,
      isDemo: true,
    });
    for (const c of r.cotas) dimensionRowsSemilla.push(cotaSemilla('replica', r.id, c));
  }
  add(core.replicas, replicaRows);

  // Piezas generadas, sus interfaces y sus activos (solo referencias).
  const counts = new Map<string, number>();
  for (const [, file] of src.piezas) for (const p of file.piezas) counts.set(p.id, (counts.get(p.id) ?? 0) + 1);
  const partRows: Insert<typeof core.parts>[] = [];
  const partInterfaceRows: Insert<typeof core.partInterfaces>[] = [];
  const assetRows: Insert<typeof core.assets>[] = [];
  const dimensionRows: Insert<typeof core.dimensions>[] = [];
  const familyIds = new Set(src.familias.map((f) => f.id));
  for (const [set, file] of src.piezas) {
    for (const p of file.piezas) {
      // Una misma id en dos archivos (culata plegable AK y AR) son piezas distintas: se desambigua.
      const id = (counts.get(p.id) ?? 0) > 1 ? `${p.id}--${set}` : p.id;
      const level: FidelityLevel = p.nivel_puerta ?? 'T0';
      const nombre = src.nombres[id];
      if (!nombre) throw new Error(`catalogo/nombres-piezas.json no tiene nombre para la pieza «${id}»`);
      if (nombre.pose_de && !src.nombres[nombre.pose_de])
        throw new Error(`La pose «${id}» apunta a una pieza que no existe: «${nombre.pose_de}»`);
      partRows.push({
        id,
        partFamilyId: familyIds.has(p.familia) ? p.familia : null,
        generatorFamily: p.familia,
        name: p.elemento ?? p.id,
        displayName: nombre.nombre,
        poseOf: nombre.pose_de ?? null,
        poseLabel: nombre.pose ?? null,
        kind: 'part',
        brandId: null,
        level,
        parameters: JSON.stringify(p.parametros),
        notes: p.nivel_nota ?? null,
        isDemo: true,
      });
      for (const interfaceId of new Set(p.requiere))
        partInterfaceRows.push({ partId: id, interfaceId, role: 'requires' });
      for (const interfaceId of new Set(p.ofrece)) partInterfaceRows.push({ partId: id, interfaceId, role: 'offers' });
      const ownLicense = p.license_status === 'propio';
      assetRows.push({
        id: `${id}--3d`,
        partId: id,
        replicaId: null,
        view: '3d',
        level,
        licenseStatus: ownLicense ? 'own' : 'third-party-reference',
        licenseText: p.licencia_texto ?? null,
        sourceUrl: null,
        r2Key: null,
        sha256: p.sha256_glb,
        publishable: false, // todo es es_demo: nunca publicable (principio 5)
        publicationState: 'interno',
        attribution: null,
        derivation: null,
        provenanceReviewedBy: null,
        provenanceReviewedOn: null,
        isDemo: true,
      });
      for (const c of p.cotas) {
        const url = /^(https:\/\/\S+)/.exec(c.fuente)?.[1];
        // Lo que sigue a la URL en `fuente` es contexto de honestidad («largo total del arma, no del armazón»): se conserva.
        const contexto = url
          ? c.fuente
              .slice(url.length)
              .replace(/^[\s;:,]+/, '')
              .trim()
          : '';
        if (c.desconocido || c.valor_mm === null) {
          dimensionRows.push(pending('part', id, c.clave, contexto || 'Desconocida en el catálogo de piezas.'));
        } else if (url) {
          const checkedOn: IsoDate = c.fecha ?? file.generado;
          dimensionRows.push(
            dim({
              subjectType: 'part',
              subjectId: id,
              key: c.clave,
              value: c.valor_mm,
              min: null,
              max: null,
              unit: 'mm',
              status: 'cited',
              sources: [url],
              confidence: confidence(c.confianza),
              checkedOn,
              note:
                [
                  c.fecha ? null : 'Fecha = generación del catálogo de piezas, no de la consulta de la fuente.',
                  contexto,
                ]
                  .filter(Boolean)
                  .join(' ') || null,
            }),
          );
        } else {
          // Parámetro de barrido o estimación «a ojo»: no es una cota con fuente (principio 2).
          report.droppedUnsourcedPartDimensions++;
        }
      }
      for (const pend of p.pendientes) {
        const key = typeof pend === 'string' ? pend : null;
        const alreadyListed = p.cotas.some((c) => c.clave === key);
        if (key && !alreadyListed)
          dimensionRows.push(pending('part', id, key, 'Pendiente según el catálogo de piezas.'));
      }
    }
  }
  // Accesorios de la semilla de fichas citadas.
  for (const a of src.semilla.accesorios) {
    if (!familyIds.has(a.familia)) throw new Error(`El accesorio «${a.id}» cuelga de una familia inexistente`);
    partRows.push({
      id: a.id,
      partFamilyId: a.familia,
      generatorFamily: null,
      name: a.nombre,
      displayName: a.nombre,
      poseOf: null,
      poseLabel: null,
      kind: a.tipo === 'part' ? 'part' : a.tipo,
      brandId: declaredBrand(a.marca),
      level: 'T0',
      parameters: null,
      notes: a.notas,
      isDemo: true,
    });
    for (const interfaceId of new Set(a.requiere))
      partInterfaceRows.push({ partId: a.id, interfaceId, role: 'requires' });
    for (const interfaceId of new Set(a.ofrece)) partInterfaceRows.push({ partId: a.id, interfaceId, role: 'offers' });
    for (const c of a.cotas) dimensionRows.push(cotaSemilla('part', a.id, c));
  }
  dimensionRows.push(...dimensionRowsSemilla);
  // Las poses referencian a su pieza: la pieza va antes (la FK se comprueba al final de cada INSERT por lotes).
  add(
    core.parts,
    partRows.sort((a, b) => Number(a.poseOf !== null) - Number(b.poseOf !== null)),
  );
  add(core.partInterfaces, partInterfaceRows);
  add(core.assets, [...assetRows, ...replicaAssetRows]);

  // Banco: ranuras de cada réplica, monturas, adaptadores y exclusiones. La base rechaza una referencia que no exista (FK).
  if (src.bancos.length > 0) {
    const bs = src.bancos;
    const regla = (r: { fuentes: string[]; fecha_consulta: string; confianza: 'alta' | 'media' | 'baja' }) => ({
      sourceKind: 'fabricante' as const,
      sourceUrls: JSON.stringify(r.fuentes),
      sourceCheckedOn: r.fecha_consulta,
      confidence: CONFIDENCE_MAP[r.confianza],
      isDemo: true,
    });
    const ranura = (r: (typeof bs)[number]['ranuras'][number]) => ({
      slotKey: r.clave,
      acceptsInterfaceId: r.interfaz,
      cardinality: r.cardinalidad,
      required: r.obligatoria,
      ...regla(r),
    });
    add(
      core.replicaSlots,
      bs.flatMap((b) => b.ranuras.map((r) => ({ id: `${b.replica}--${r.clave}`, replicaId: b.replica, ...ranura(r) }))),
    );
    add(
      core.slots,
      bs.flatMap((b) => b.ranuras_pieza).map((r) => ({ id: `${r.pieza}--${r.clave}`, partId: r.pieza, ...ranura(r) })),
    );
    add(
      core.mounts,
      bs
        .flatMap((b) => b.monturas)
        .map((m) => ({
          id: `${m.pieza}--${m.clase}--${m.interfaz}`,
          partId: m.pieza,
          slotClass: m.clase,
          requiredInterfaceId: m.interfaz,
          railFootprintSlots: m.huella_ranuras,
          footprintStatus: m.huella_ranuras === null ? ('pending' as const) : ('cited' as const),
          ...regla(m),
        })),
    );
    add(
      core.adapters,
      bs
        .flatMap((b) => b.adaptadores)
        .map((a) => ({
          id: `${a.pieza}--${a.desde}--${a.hacia}`,
          partId: a.pieza,
          fromInterfaceId: a.desde,
          toInterfaceId: a.hacia,
          ...regla(a),
        })),
    );
    add(
      core.interfaceExclusions,
      bs
        .flatMap((b) => b.exclusiones)
        .map((x) => ({
          id: `${x.ranura}--${x.pieza}`,
          slotInterfaceId: x.ranura,
          partInterfaceId: x.pieza,
          ...regla(x),
        })),
    );
  }

  // Cotas de interfaces estándar (de pulgadas a mm sin perder la cifra original en la nota).
  for (const i of src.interfaces)
    for (const c of i.cotas) {
      const inches = c.unidad === 'in';
      dimensionRows.push(
        dim({
          subjectType: 'interface',
          subjectId: i.id,
          key: c.nombre,
          value: inches ? Number((c.valor * 25.4).toFixed(2)) : c.valor,
          min: null,
          max: null,
          unit: 'mm',
          // Una cota con solo una fuente secundaria (Wikipedia) es «citada», no verificada (N4 de la revisión de fidelidad).
          status: i.estado === 'verificado' && !esFuenteSecundaria(c.fuente) ? 'verified' : 'cited',
          sources: [c.fuente],
          confidence: confidence(c.confianza),
          checkedOn: c.fecha_consulta,
          note:
            [
              inches ? `Publicado como ${c.valor} in.` : null,
              c.nota,
              i.id === 'picatinny-mil-std-1913' ? 'Pendiente de fuente primaria MIL-STD-1913.' : null,
            ]
              .filter(Boolean)
              .join(' ') || null,
        }),
      );
    }

  // Cotas de airsoft: las de piezas cuelgan de su familia; las de réplicas esperan a que exista la réplica.
  for (const c of src.cotas) {
    if (c.ambito === 'replica' || c.familia === null) {
      report.skippedReplicaDimensions++;
      continue;
    }
    const unit = c.unidad.startsWith('mm') ? 'mm' : 'count';
    const key = `${c.parametro} · ${c.producto}`;
    const note =
      [c.unidad === 'mm (CCW)' ? 'Rosca a izquierdas (CCW).' : null, c.nota].filter(Boolean).join(' ') || null;
    if (c.estado === 'pendiente') {
      dimensionRows.push({ ...pending('part_family', c.familia, key, note), unit });
    } else {
      dimensionRows.push(
        dim({
          subjectType: 'part_family',
          subjectId: c.familia,
          key,
          value: c.valor,
          min: c.valor_min,
          max: c.valor_max,
          unit,
          status: c.estado === 'verificado' ? 'verified' : 'cited',
          sources: c.fuentes,
          confidence: confidence(c.confianza),
          checkedOn: c.fecha_consulta,
          note,
        }),
      );
    }
  }
  add(core.dimensions, dimensionRows);

  return { statements, report };
}

/** Índice FTS5 de `busqueda`: nombre, marca, modelo (variantes) y alias de lo sembrado en `core`. */
/**
 * Sinónimos de búsqueda de las plataformas más buscadas (revisión de diseño de C3, B3): lo que un jugador teclea
 * y el nombre del catálogo no dice tal cual. Son términos de búsqueda, no datos del producto.
 */
export const ALIAS_BUSQUEDA: Readonly<Record<string, readonly string[]>> = {
  m4a1: ['M4', 'M4A1', 'carabina M4'],
  akm: ['AK47', 'AK-47', 'Kalashnikov'],
  ak74: ['AK74', 'AK-74'],
  'glock-17': ['Glock', 'Glock17'],
  'hi-capa': ['Hicapa', 'Hi Capa'],
};

/** «Hi-Capa» también se busca como «hicapa»: las palabras con guion, unidas, van como alias del índice. */
export function palabrasUnidas(name: string): string[] {
  return (name.match(/\p{L}+(?:-\p{L}+)+/gu) ?? []).map((w) => w.replaceAll('-', ''));
}

export function buildSearchSeed(raw: RawCatalog): Seed {
  const src = parseAll(raw);
  const rows: string[][] = [];
  const row = (kind: string, id: string, name: string, brand: string, model: string, aliases: string) =>
    rows.push([kind, id, '1', name, brand, model, aliases].map((v) => sqlLiteral(v)));

  const brands = new Map<string, string>();
  for (const p of src.plataformas.plataformas) {
    const names = cleanBrands(p.fabricantes);
    for (const b of names) brands.set(slugify(b), b);
    row(
      'platform',
      p.id,
      p.nombre,
      names.join(' '),
      p.variantes.join(' '),
      [...p.mecanismos, ...palabrasUnidas(p.nombre), ...(ALIAS_BUSQUEDA[p.id] ?? [])].join(' '),
    );
  }
  for (const f of src.familias) for (const b of cleanBrands(f.marcas_ejemplo)) brands.set(slugify(b), b);
  for (const [id, name] of brands) row('brand', id, name, name, '', '');
  // Réplicas con modelo 3D web: sin marca conocida; se buscan por su descripción y por el nombre de su plataforma.
  for (const r of src.replicasWeb) {
    const plataforma = src.plataformas.plataformas.find((p) => p.id === r.plataforma);
    if (!plataforma) throw new Error(`La réplica «${r.slug}» cuelga de una plataforma inexistente`);
    row(
      'replica',
      r.slug,
      r.nombre_corto,
      '',
      r.nombre_corto,
      [r.descripcion, plataforma.nombre, ...(ALIAS_BUSQUEDA[plataforma.id] ?? [])].join(' '),
    );
  }
  // Réplicas y accesorios de la semilla de fichas citadas.
  for (const r of src.semilla.replicas) {
    const plataforma = src.plataformas.plataformas.find((p) => p.id === r.plataforma);
    row(
      'replica',
      r.id,
      `${r.marca} ${r.modelo}`,
      r.marca,
      r.modelo,
      [plataforma?.nombre ?? '', r.mecanismo ?? ''].join(' '),
    );
  }
  for (const a of src.semilla.accesorios) row('part', a.id, a.nombre, a.marca, a.modelo, a.familia);
  for (const i of src.interfaces) row('interface', i.id, i.nombre, '', '', i.tipo);
  const counts = new Map<string, number>();
  for (const [, file] of src.piezas) for (const p of file.piezas) counts.set(p.id, (counts.get(p.id) ?? 0) + 1);
  for (const [set, file] of src.piezas)
    for (const p of file.piezas) {
      const id = (counts.get(p.id) ?? 0) > 1 ? `${p.id}--${set}` : p.id;
      const nombre = src.nombres[id];
      if (!nombre) throw new Error(`catalogo/nombres-piezas.json no tiene nombre para la pieza «${id}»`);
      // Una sola entrada por pieza: las poses (plegado, abierta…) no se listan, viven en la ficha de su pieza.
      if (nombre.pose_de) continue;
      row('part', id, nombre.nombre, '', '', p.familia);
    }

  const statements = [`DELETE FROM \`${SEARCH_TABLE}\` WHERE \`is_demo\` = '1'`];
  for (let i = 0; i < rows.length; i += 50)
    statements.push(
      `INSERT INTO \`${SEARCH_TABLE}\` (\`kind\`, \`entity_id\`, \`is_demo\`, \`name\`, \`brand\`, \`model\`, \`aliases\`) VALUES\n${rows
        .slice(i, i + 50)
        .map((r) => `(${r.join(', ')})`)
        .join(',\n')}`,
    );
  return {
    statements,
    report: {
      rows: { [SEARCH_TABLE]: rows.length },
      droppedUnsourcedPartDimensions: 0,
      skippedReplicaDimensions: 0,
      proposedInterfaces: [],
    },
  };
}
