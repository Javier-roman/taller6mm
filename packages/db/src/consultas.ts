// Consultas de lectura del catálogo para las fichas y la búsqueda (Fase 2, C3). Reciben las bases D1 por
// parámetro (sin globals), usan siempre parámetros enlazados y devuelven modelos ya listos para pintar.
// No hay JOIN entre bases (docs/07): el índice FTS5 de `busqueda` da los ids y `core` los completa.
// Honestidad (principios 1-3): lo desconocido es `null`; las cotas pasan por `cotaDesdeFila` (sin fuente no
// hay número); los resultados sin ficha real no se enlazan.
import {
  type CotaFila,
  type CotaVista,
  cotaDesdeFila,
  type FidelityLevel,
  isSlug,
  nombrePieza,
  SLUG_RE,
} from '@taller6mm/domain';
import { z } from 'zod';

/** Lo mínimo de D1 que se usa aquí (facilita los tests con dobles; `D1Database` lo cumple). */
export interface Db {
  prepare(query: string): {
    bind(...values: unknown[]): {
      all<T = unknown>(): Promise<{ results: T[] }>;
      first<T = unknown>(): Promise<T | null>;
    };
  };
}
export interface Bases {
  core: Db;
  busqueda: Db;
}

const rows = async <T>(db: Db, sql: string, ...values: unknown[]): Promise<T[]> =>
  (
    await db
      .prepare(sql)
      .bind(...values)
      .all<T>()
  ).results;
const one = async <T>(db: Db, sql: string, ...values: unknown[]): Promise<T | null> =>
  db
    .prepare(sql)
    .bind(...values)
    .first<T>();
const marks = (n: number) => Array.from({ length: n }, () => '?').join(',');
const parseList = (raw: string): string[] => {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
};

// --- Búsqueda -------------------------------------------------------------------------------------

export const TIPOS_BUSQUEDA = ['platform', 'replica', 'part'] as const;
export type TipoBusqueda = (typeof TIPOS_BUSQUEDA)[number];
export const TAMANO_PAGINA = 20;
/** Tope de candidatos que recorre una consulta: acota el trabajo y la respuesta (el catálogo actual tiene ~460 filas). */
export const MAX_CANDIDATOS = 500;
export const MAX_PAGINAS = Math.ceil(MAX_CANDIDATOS / TAMANO_PAGINA);

/**
 * Convierte texto libre en una expresión FTS5 segura: solo palabras Unicode, cada una entre comillas y
 * la última como prefijo. Los operadores (`"`, `-`, `*`, `NEAR`, `OR`, columnas) nunca llegan a FTS5 como
 * sintaxis, así que ninguna entrada produce un error de sintaxis. `null` si no queda ninguna palabra.
 */
export function expresionFts(text: string): string | null {
  const words = (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8).map((w) => w.slice(0, 40));
  if (words.length === 0) return null;
  return words
    .map((w, i) => {
      const prefijo = i === words.length - 1 ? '*' : '';
      // «ak74» también debe encontrar «AK-74» (el índice parte en `ak` y `74`): letras+cifras = alternativa partida.
      const partida = /^(\p{L}+)(\d+)$/u.exec(w);
      return partida ? `("${w}"${prefijo} OR ("${partida[1]}" "${partida[2]}"${prefijo}))` : `"${w}"${prefijo}`;
    })
    .join(' AND ');
}

/** Frase exacta para filtrar por la columna `brand` («specna arms»). */
function frase(text: string): string | null {
  const words = (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 6);
  return words.length ? `"${words.join(' ')}"` : null;
}

const SlugOpcional = z.string().regex(SLUG_RE).optional().catch(undefined);

export const BusquedaSchema = z.object({
  q: z.string().trim().max(80).default(''),
  tipo: z.enum(TIPOS_BUSQUEDA).optional(),
  marca: SlugOpcional,
  plataforma: SlugOpcional,
  pagina: z.coerce.number().int().min(1).max(MAX_PAGINAS).default(1),
});
export type ParametrosBusqueda = z.infer<typeof BusquedaSchema>;

/** Lee los parámetros de una URL. Un valor inválido no se arregla en silencio: devuelve los errores. */
export function leerParametros(search: URLSearchParams) {
  const raw: Record<string, string> = {};
  for (const key of ['q', 'tipo', 'marca', 'plataforma', 'pagina']) {
    const v = search.get(key);
    if (v !== null && v !== '') raw[key] = v;
  }
  return BusquedaSchema.safeParse(raw);
}

export interface Resultado {
  tipo: TipoBusqueda;
  id: string;
  titulo: string;
  subtitulo: string | null;
  href: string;
  nivel: FidelityLevel | null;
  isDemo: boolean;
}

export interface RespuestaBusqueda {
  resultados: Resultado[];
  total: number;
  pagina: number;
  paginas: number;
  /** Había más candidatos que `MAX_CANDIDATOS`: afinar la consulta. */
  truncada: boolean;
}

interface FilaIndice {
  kind: string;
  entity_id: string;
  is_demo: string;
}

const rutaDe = (tipo: TipoBusqueda, id: string) =>
  `/${tipo === 'platform' ? 'plataformas' : tipo === 'replica' ? 'replicas' : 'accesorios'}/${id}`;

/** Ids de cada tipo que pertenecen a una familia de plataformas (los que la base sabe asignar). */
async function idsDeFamilia(core: Db, familia: string): Promise<Record<TipoBusqueda, Set<string>>> {
  const [platforms, replicas, parts] = await Promise.all([
    rows<{ id: string }>(core, 'SELECT id FROM platforms WHERE family_id = ?', familia),
    rows<{ id: string }>(
      core,
      'SELECT r.id AS id FROM replicas r JOIN platforms p ON p.id = r.platform_id WHERE p.family_id = ?',
      familia,
    ),
    rows<{ id: string }>(
      core,
      `SELECT p.id AS id FROM parts p JOIN part_families f ON f.id = p.part_family_id
       WHERE f.applies_to_all = 1
          OR f.id IN (SELECT part_family_id FROM part_family_platform_families WHERE platform_family_id = ?)`,
      familia,
    ),
  ]);
  return {
    platform: new Set(platforms.map((r) => r.id)),
    replica: new Set(replicas.map((r) => r.id)),
    part: new Set(parts.map((r) => r.id)),
  };
}

async function hidratar(core: Db, tipo: TipoBusqueda, ids: string[], demo: Map<string, boolean>): Promise<Resultado[]> {
  if (ids.length === 0) return [];
  const en = marks(ids.length);
  const base = (id: string) => ({ tipo, id, href: rutaDe(tipo, id), isDemo: demo.get(`${tipo}:${id}`) ?? true });
  if (tipo === 'platform') {
    const filas = await rows<{ id: string; name: string; familia: string; mechanisms: string }>(
      core,
      `SELECT p.id, p.name, f.name AS familia, p.mechanisms FROM platforms p
       JOIN platform_families f ON f.id = p.family_id WHERE p.id IN (${en})`,
      ...ids,
    );
    return filas.map((f) => ({
      ...base(f.id),
      titulo: f.name,
      subtitulo: [f.familia, parseList(f.mechanisms).join(' · ')].filter(Boolean).join(' · '),
      nivel: null,
    }));
  }
  if (tipo === 'replica') {
    const filas = await rows<{ id: string; model: string; marca: string; plataforma: string; level: FidelityLevel }>(
      core,
      `SELECT r.id, r.model, b.name AS marca, p.name AS plataforma, r.level FROM replicas r
       JOIN brands b ON b.id = r.brand_id JOIN platforms p ON p.id = r.platform_id WHERE r.id IN (${en})`,
      ...ids,
    );
    return filas.map((f) => ({
      ...base(f.id),
      titulo: `${f.marca} ${f.model}`,
      subtitulo: f.plataforma,
      nivel: f.level,
    }));
  }
  const filas = await rows<{ id: string; name: string; level: FidelityLevel; familia: string | null }>(
    core,
    `SELECT p.id, p.name, p.level, f.name AS familia FROM parts p
     LEFT JOIN part_families f ON f.id = p.part_family_id WHERE p.id IN (${en})`,
    ...ids,
  );
  return filas.map((f) => ({
    ...base(f.id),
    titulo: nombrePieza(f.name),
    subtitulo: f.familia,
    nivel: f.level,
  }));
}

export async function buscar(bases: Bases, params: ParametrosBusqueda): Promise<RespuestaBusqueda> {
  const vacia: RespuestaBusqueda = { resultados: [], total: 0, pagina: params.pagina, paginas: 0, truncada: false };
  const tipos = params.tipo ? [params.tipo] : [...TIPOS_BUSQUEDA];

  const partes: string[] = [];
  const texto = expresionFts(params.q);
  if (texto) partes.push(texto);
  if (params.marca) {
    const marca = await one<{ name: string }>(bases.core, 'SELECT name FROM brands WHERE id = ?', params.marca);
    const f = marca ? frase(marca.name) : null;
    if (!f) return vacia;
    partes.push(`brand : ${f}`);
  }
  const match = partes.length ? partes.join(' AND ') : null;

  const sql = `SELECT kind, entity_id, is_demo FROM search_catalog
    WHERE kind IN (${marks(tipos.length)})${match ? ' AND search_catalog MATCH ?' : ''}
    ORDER BY ${match ? 'rank' : 'name'} LIMIT ${MAX_CANDIDATOS}`;
  let candidatos = await rows<FilaIndice>(bases.busqueda, sql, ...tipos, ...(match ? [match] : []));
  const truncada = candidatos.length >= MAX_CANDIDATOS;

  if (params.plataforma) {
    const permitidos = await idsDeFamilia(bases.core, params.plataforma);
    candidatos = candidatos.filter((c) => permitidos[c.kind as TipoBusqueda]?.has(c.entity_id));
  }

  const total = candidatos.length;
  const paginas = Math.ceil(total / TAMANO_PAGINA);
  const pagina = candidatos.slice((params.pagina - 1) * TAMANO_PAGINA, params.pagina * TAMANO_PAGINA);
  const demo = new Map(pagina.map((c) => [`${c.kind}:${c.entity_id}`, c.is_demo === '1']));
  const hidratados = await Promise.all(
    tipos.map((t) =>
      hidratar(
        bases.core,
        t,
        pagina.filter((c) => c.kind === t).map((c) => c.entity_id),
        demo,
      ),
    ),
  );
  // Se conserva el orden del índice; lo que el índice conoce y `core` no (índice atrasado) se omite: sin enlaces rotos.
  const porClave = new Map(hidratados.flat().map((r) => [`${r.tipo}:${r.id}`, r]));
  const resultados = pagina.flatMap((c) => porClave.get(`${c.kind}:${c.entity_id}`) ?? []);
  return { resultados, total, pagina: params.pagina, paginas, truncada };
}

export interface OpcionFiltro {
  valor: string;
  texto: string;
}

/** Valores que ofrecen los filtros: solo marcas que fabrican algo catalogado y familias con plataformas. */
export async function opcionesFiltros(core: Db): Promise<{ marcas: OpcionFiltro[]; plataformas: OpcionFiltro[] }> {
  const [marcas, plataformas] = await Promise.all([
    rows<{ id: string; name: string }>(
      core,
      'SELECT DISTINCT b.id, b.name FROM brands b JOIN platform_brands pb ON pb.brand_id = b.id ORDER BY b.name COLLATE NOCASE',
    ),
    rows<{ id: string; name: string }>(
      core,
      'SELECT DISTINCT f.id, f.name FROM platform_families f JOIN platforms p ON p.family_id = f.id ORDER BY f.name COLLATE NOCASE',
    ),
  ]);
  return {
    marcas: marcas.map((m) => ({ valor: m.id, texto: m.name })),
    plataformas: plataformas.map((p) => ({ valor: p.id, texto: p.name })),
  };
}

// --- Fichas ---------------------------------------------------------------------------------------

export interface ActivoVista {
  vista: '2d' | '3d';
  nivel: FidelityLevel;
  licencia: string;
  textoLicencia: string | null;
  publicable: boolean;
  /** Hay archivo en R2. */
  subido: boolean;
}

export interface InterfazVista {
  id: string;
  nombre: string;
  /** `offers` | `requires` | `unspecified` (plataformas: la que expone). */
  rol: string;
  estado: 'verified' | 'pending' | 'proposed';
}

interface FichaComun {
  id: string;
  nombre: string;
  isDemo: boolean;
  notas: string | null;
  cotas: CotaVista[];
}

export interface FichaPieza extends FichaComun {
  tipo: 'part';
  nivel: FidelityLevel;
  marca: string | null;
  familia: string | null;
  interfaces: InterfazVista[];
  activo: ActivoVista | null;
}

export interface FichaPlataforma extends FichaComun {
  tipo: 'platform';
  familia: string;
  mecanismos: string[];
  variantes: string[];
  marcas: string[];
  interfaces: InterfazVista[];
  replicas: { id: string; titulo: string }[];
  estado: 'verified' | 'pending';
  fuente: { url: string; consultadaEl: string | null } | null;
}

export interface FichaReplica extends FichaComun {
  tipo: 'replica';
  nivel: FidelityLevel;
  marca: string;
  modelo: string;
  plataforma: { id: string; nombre: string };
  mecanismo: string | null;
  fuente: { url: string; consultadaEl: string | null } | null;
  activo: ActivoVista | null;
}

const cotasDe = async (core: Db, subject: string, id: string): Promise<CotaVista[]> =>
  (
    await rows<CotaFila>(
      core,
      `SELECT subject_type, subject_id, key, value, value_min, value_max, unit, status, sources, confidence, checked_on, note
       FROM dimensions WHERE subject_type = ? AND subject_id = ? ORDER BY id`,
      subject,
      id,
    )
  ).map(cotaDesdeFila);

async function activoDe(core: Db, columna: 'part_id' | 'replica_id', id: string): Promise<ActivoVista | null> {
  const a = await one<{
    view: '2d' | '3d';
    level: FidelityLevel;
    license_status: string;
    license_text: string | null;
    publishable: number;
    r2_key: string | null;
  }>(
    core,
    `SELECT view, level, license_status, license_text, publishable, r2_key FROM assets
     WHERE ${columna} = ? ORDER BY level DESC LIMIT 1`,
    id,
  );
  return a
    ? {
        vista: a.view,
        nivel: a.level,
        licencia: a.license_status,
        textoLicencia: a.license_text,
        publicable: a.publishable === 1,
        subido: a.r2_key !== null,
      }
    : null;
}

export async function cargarPieza(core: Db, slug: string): Promise<FichaPieza | null> {
  if (!isSlug(slug)) return null;
  const p = await one<{
    id: string;
    name: string;
    level: FidelityLevel;
    notes: string | null;
    is_demo: number;
    marca: string | null;
    familia: string | null;
  }>(
    core,
    `SELECT p.id, p.name, p.level, p.notes, p.is_demo, b.name AS marca, f.name AS familia FROM parts p
     LEFT JOIN brands b ON b.id = p.brand_id LEFT JOIN part_families f ON f.id = p.part_family_id WHERE p.id = ?`,
    slug,
  );
  if (!p) return null;
  const [cotas, interfaces, activo] = await Promise.all([
    cotasDe(core, 'part', p.id),
    rows<{ id: string; name: string; role: string; status: InterfazVista['estado'] }>(
      core,
      `SELECT i.id, i.name, pi.role, i.status FROM part_interfaces pi JOIN interfaces i ON i.id = pi.interface_id
       WHERE pi.part_id = ? ORDER BY pi.role, i.name`,
      p.id,
    ),
    activoDe(core, 'part_id', p.id),
  ]);
  return {
    tipo: 'part',
    id: p.id,
    nombre: nombrePieza(p.name),
    nivel: p.level,
    marca: p.marca,
    familia: p.familia,
    notas: p.notes,
    isDemo: p.is_demo === 1,
    cotas,
    interfaces: interfaces.map((i) => ({ id: i.id, nombre: i.name, rol: i.role, estado: i.status })),
    activo,
  };
}

export async function cargarPlataforma(core: Db, slug: string): Promise<FichaPlataforma | null> {
  if (!isSlug(slug)) return null;
  const p = await one<{
    id: string;
    name: string;
    familia: string;
    mechanisms: string;
    variants: string;
    status: 'verified' | 'pending';
    source_url: string | null;
    source_checked_on: string | null;
    notes: string | null;
    is_demo: number;
  }>(
    core,
    `SELECT p.id, p.name, f.name AS familia, p.mechanisms, p.variants, p.status, p.source_url, p.source_checked_on,
            p.notes, p.is_demo FROM platforms p JOIN platform_families f ON f.id = p.family_id WHERE p.id = ?`,
    slug,
  );
  if (!p) return null;
  const [cotas, marcas, interfaces, replicas] = await Promise.all([
    cotasDe(core, 'platform', p.id),
    rows<{ name: string }>(
      core,
      'SELECT b.name FROM platform_brands pb JOIN brands b ON b.id = pb.brand_id WHERE pb.platform_id = ? ORDER BY b.name COLLATE NOCASE',
      p.id,
    ),
    rows<{ id: string; name: string; status: InterfazVista['estado'] }>(
      core,
      `SELECT i.id, i.name, i.status FROM platform_interfaces x JOIN interfaces i ON i.id = x.interface_id
       WHERE x.platform_id = ? ORDER BY i.name`,
      p.id,
    ),
    rows<{ id: string; model: string; marca: string }>(
      core,
      'SELECT r.id, r.model, b.name AS marca FROM replicas r JOIN brands b ON b.id = r.brand_id WHERE r.platform_id = ? ORDER BY b.name, r.model',
      p.id,
    ),
  ]);
  return {
    tipo: 'platform',
    id: p.id,
    nombre: p.name,
    familia: p.familia,
    mecanismos: parseList(p.mechanisms),
    variantes: parseList(p.variants),
    marcas: marcas.map((m) => m.name),
    interfaces: interfaces.map((i) => ({ id: i.id, nombre: i.name, rol: 'unspecified', estado: i.status })),
    replicas: replicas.map((r) => ({ id: r.id, titulo: `${r.marca} ${r.model}` })),
    estado: p.status,
    fuente: p.source_url ? { url: p.source_url, consultadaEl: p.source_checked_on } : null,
    notas: p.notes,
    isDemo: p.is_demo === 1,
    cotas,
  };
}

export async function cargarReplica(core: Db, slug: string): Promise<FichaReplica | null> {
  if (!isSlug(slug)) return null;
  const r = await one<{
    id: string;
    model: string;
    mechanism: string | null;
    level: FidelityLevel;
    source_url: string | null;
    source_checked_on: string | null;
    notes: string | null;
    is_demo: number;
    marca: string;
    platform_id: string;
    plataforma: string;
  }>(
    core,
    `SELECT r.id, r.model, r.mechanism, r.level, r.source_url, r.source_checked_on, r.notes, r.is_demo,
            b.name AS marca, p.id AS platform_id, p.name AS plataforma
     FROM replicas r JOIN brands b ON b.id = r.brand_id JOIN platforms p ON p.id = r.platform_id WHERE r.id = ?`,
    slug,
  );
  if (!r) return null;
  const [cotas, activo] = await Promise.all([cotasDe(core, 'replica', r.id), activoDe(core, 'replica_id', r.id)]);
  return {
    tipo: 'replica',
    id: r.id,
    nombre: `${r.marca} ${r.model}`,
    modelo: r.model,
    marca: r.marca,
    nivel: r.level,
    plataforma: { id: r.platform_id, nombre: r.plataforma },
    mecanismo: r.mechanism,
    fuente: r.source_url ? { url: r.source_url, consultadaEl: r.source_checked_on } : null,
    notas: r.notes,
    isDemo: r.is_demo === 1,
    cotas,
    activo,
  };
}

/** Todas las fichas publicables, para el sitemap. */
export async function rutasDeFichas(core: Db): Promise<string[]> {
  const [platforms, replicas, parts] = await Promise.all([
    rows<{ id: string }>(core, 'SELECT id FROM platforms ORDER BY id'),
    rows<{ id: string }>(core, 'SELECT id FROM replicas ORDER BY id'),
    rows<{ id: string }>(core, 'SELECT id FROM parts ORDER BY id'),
  ]);
  return [
    ...platforms.map((r) => rutaDe('platform', r.id)),
    ...replicas.map((r) => rutaDe('replica', r.id)),
    ...parts.map((r) => rutaDe('part', r.id)),
  ];
}
