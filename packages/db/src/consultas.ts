// Consultas de lectura del catálogo para las fichas y la búsqueda (Fase 2, C3). Reciben las bases D1 por
// parámetro (sin globals), usan siempre parámetros enlazados y devuelven modelos ya listos para pintar.
// No hay JOIN entre bases (docs/07): el índice FTS5 de `busqueda` da los ids y `core` los completa.
// Honestidad (principios 1-3): lo desconocido es `null`; las cotas pasan por `cotaDesdeFila` (sin fuente no
// hay número); los resultados sin ficha real no se enlazan.
import {
  type CotaFila,
  type CotaVista,
  conCotasEsperadas,
  cotaDesdeFila,
  type FidelityLevel,
  HttpsUrlSchema,
  isSlug,
  MARCA_DESCONOCIDA,
  nombrePieza,
  type PublicationState,
  SLUG_RE,
} from '@taller6mm/domain';
import type { LectorDatos } from '@taller6mm/platform';
import { z } from 'zod';

/** Lo mínimo de la base que se usa aquí: la capa de plataforma (`LectorDatos`), que D1 y SQLite de Node cumplen. */
export type Db = LectorDatos;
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
/**
 * Entorno de la petición (`ENVIRONMENT`). Falla cerrado: solo `local` y `preview` ven lo que está en estado `preview`;
 * cualquier otro valor (también uno desconocido o vacío) se trata como producción y solo ve lo `publico` (docs/05 §5).
 */
export type Entorno = 'local' | 'preview' | 'production' | (string & {});
export const soloPublico = (entorno: Entorno | undefined): boolean => entorno !== 'local' && entorno !== 'preview';

/** Réplica con un modelo publicado (estado `publico`, `publishable`): lo único que se ve en producción. */
const REPLICA_PUBLICA = `EXISTS (SELECT 1 FROM assets a WHERE a.replica_id = r.id AND a.publication_state = 'publico' AND a.publishable = 1)`;
/**
 * Fuera de producción: también las de modelo `preview` y las que no tienen ningún modelo pero sí ficha del fabricante citada
 * (`source_url`): sus datos son los más fiables del catálogo y la ficha dice que aún no hay imagen. Una réplica con modelo
 * solo `interno` no se lista nunca (se retiró a propósito), ni una sin modelo ni fuente.
 */
const REPLICA_VISIBLE_PREVIEW = `(EXISTS (SELECT 1 FROM assets a WHERE a.replica_id = r.id AND a.license_status <> 'third-party-reference' AND (a.publication_state = 'preview' OR (a.publication_state = 'publico' AND a.publishable = 1))) OR (r.source_url LIKE 'https://%' AND NOT EXISTS (SELECT 1 FROM assets a WHERE a.replica_id = r.id)))`;
const replicaVisible = (entorno: Entorno | undefined) =>
  soloPublico(entorno) ? REPLICA_PUBLICA : REPLICA_VISIBLE_PREVIEW;
const filtroReplicas = (entorno: Entorno | undefined) => ` AND ${replicaVisible(entorno)}`;

/** Nombre visible: «Marca Modelo»; sin marca conocida, solo el modelo (nunca el texto de la marca centinela). */
const nombreReplica = (marcaId: string, marca: string, modelo: string): string =>
  marcaId === MARCA_DESCONOCIDA.id ? modelo : `${marca} ${modelo}`;

const JAPONES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
/**
 * Título legible en español: de cada paréntesis quita las partes en japonés, «(Standard Type, スタンダードタイプ)» →
 * «(Standard Type)». El nombre tal como lo publica el fabricante no se pierde: viaja en `nombreOriginal`.
 */
export const tituloLegible = (nombre: string): string =>
  nombre
    .replace(/\s*\(([^()]*)\)/g, (_todo, dentro: string) => {
      const partes = dentro.split(', ').filter((p) => !JAPONES.test(p));
      return partes.length ? ` (${partes.join(', ')})` : '';
    })
    .trim();
const nombres = (nombre: string) => {
  const legible = tituloLegible(nombre);
  return { nombre: legible, nombreOriginal: legible === nombre ? null : nombre };
};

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
export function expresionFts(text: string, modo: 'todas' | 'alguna' = 'todas'): string | null {
  const words = (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    // «Alguna»: sin palabras de una o dos letras («de», «m4»), que casarían con medio catálogo.
    .filter((w) => modo === 'todas' || w.length > 2)
    .slice(0, 8)
    .map((w) => w.slice(0, 40));
  if (words.length === 0) return null;
  return words
    .map((w, i) => {
      const ultima = i === words.length - 1;
      // La palabra exacta y, en la última, también su prefijo: bm25 puntúa más a quien acierta las dos
      // («m4» antes que «M40A3»). «ak74» además debe encontrar «AK-74» (el índice parte en `ak` y `74`).
      const alternativas = [`"${w}"`];
      if (ultima) alternativas.push(`"${w}"*`);
      const partida = /^(\p{L}{2,})(\d+)$/u.exec(w);
      if (partida) {
        alternativas.push(`("${partida[1]}" "${partida[2]}")`);
        if (ultima) alternativas.push(`("${partida[1]}" "${partida[2]}"*)`);
      }
      return alternativas.length > 1 ? `(${alternativas.join(' OR ')})` : (alternativas[0] ?? '');
    })
    .join(modo === 'todas' ? ' AND ' : ' OR ');
}

/** Frase exacta para filtrar por la columna `brand` («specna arms»). */
function frase(text: string): string | null {
  const words = (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 6);
  return words.length ? `"${words.join(' ')}"` : null;
}

const SlugOpcional = z.string().regex(SLUG_RE).optional();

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
  /** Medidas propias con valor y fuente (sin contar las de la norma de su interfaz). */
  medidas: number;
}

export interface RespuestaBusqueda {
  resultados: Resultado[];
  total: number;
  pagina: number;
  paginas: number;
  /** Había más candidatos que `MAX_CANDIDATOS`: afinar la consulta. */
  truncada: boolean;
  /** Ningún resultado tenía todas las palabras: estos tienen alguna. La página lo dice. */
  aproximada?: true;
}

interface FilaIndice {
  kind: string;
  entity_id: string;
  is_demo: string;
}

const rutaDe = (tipo: TipoBusqueda, id: string) =>
  `/${tipo === 'platform' ? 'plataformas' : tipo === 'replica' ? 'replicas' : 'accesorios'}/${id}`;

/** Cuántos ids de una familia se pasan como parámetros enlazados (D1 admite 100 por consulta, con margen para el resto). */
const MAX_IDS_FILTRO = 70;

/** Ids de cada tipo que pertenecen a una familia de plataformas (los que la base sabe asignar), acotados. */
async function idsDeFamilia(core: Db, familia: string, entorno: Entorno): Promise<Record<TipoBusqueda, string[]>> {
  const [platforms, replicas, parts] = await Promise.all([
    rows<{ id: string }>(core, 'SELECT id FROM platforms WHERE family_id = ? ORDER BY id LIMIT 70', familia),
    rows<{ id: string }>(
      core,
      `SELECT r.id AS id FROM replicas r JOIN platforms p ON p.id = r.platform_id WHERE p.family_id = ?${filtroReplicas(entorno)} ORDER BY r.id LIMIT 70`,
      familia,
    ),
    rows<{ id: string }>(
      core,
      `SELECT p.id AS id FROM parts p JOIN part_families f ON f.id = p.part_family_id
       WHERE f.applies_to_all = 1
          OR f.id IN (SELECT part_family_id FROM part_family_platform_families WHERE platform_family_id = ?)
       ORDER BY p.id LIMIT 70`,
      familia,
    ),
  ]);
  const out: Record<TipoBusqueda, string[]> = { platform: [], replica: [], part: [] };
  let cupo = MAX_IDS_FILTRO;
  for (const [tipo, lista] of [
    ['platform', platforms],
    ['replica', replicas],
    ['part', parts],
  ] as const) {
    out[tipo] = lista.slice(0, cupo).map((r) => r.id);
    cupo -= out[tipo].length;
  }
  return out;
}

/** Cuántas medidas propias, con valor y fuente, tiene cada fila (`alias.id`). Las claves de norma no son de la pieza. */
const medidasDe = (tipo: TipoBusqueda, alias: string) =>
  `(SELECT count(*) FROM dimensions d WHERE d.subject_type = '${tipo}' AND d.subject_id = ${alias}.id AND d.status <> 'pending'
     AND d.sources <> '[]' AND d.key NOT LIKE 'picatinny.%' AND d.key NOT LIKE 'rosca\\_boca.%' ESCAPE '\\' AND d.key NOT LIKE 'mlok.%') AS medidas`;

async function hidratar(
  core: Db,
  tipo: TipoBusqueda,
  ids: string[],
  demo: Map<string, boolean>,
  entorno: Entorno,
): Promise<Resultado[]> {
  if (ids.length === 0) return [];
  const en = marks(ids.length);
  const base = (id: string) => ({ tipo, id, href: rutaDe(tipo, id), isDemo: demo.get(`${tipo}:${id}`) ?? true });
  if (tipo === 'platform') {
    const filas = await rows<{ id: string; name: string; familia: string; mechanisms: string; medidas: number }>(
      core,
      `SELECT p.id, p.name, f.name AS familia, p.mechanisms, ${medidasDe('platform', 'p')} FROM platforms p
       JOIN platform_families f ON f.id = p.family_id WHERE p.id IN (${en})`,
      ...ids,
    );
    return filas.map((f) => ({
      ...base(f.id),
      titulo: f.name,
      subtitulo: [f.familia, parseList(f.mechanisms).join(' · ')].filter(Boolean).join(' · '),
      nivel: null,
      medidas: f.medidas,
    }));
  }
  if (tipo === 'replica') {
    const filas = await rows<{
      id: string;
      model: string;
      marca_id: string;
      marca: string;
      plataforma: string;
      mechanism: string | null;
      level: FidelityLevel;
      medidas: number;
    }>(
      core,
      `SELECT r.id, r.model, r.mechanism, b.id AS marca_id, b.name AS marca, p.name AS plataforma, r.level, ${medidasDe('replica', 'r')} FROM replicas r
       JOIN brands b ON b.id = r.brand_id JOIN platforms p ON p.id = r.platform_id WHERE r.id IN (${en})${filtroReplicas(entorno)}`,
      ...ids,
    );
    return filas.map((f) => ({
      ...base(f.id),
      titulo: tituloLegible(nombreReplica(f.marca_id, f.marca, f.model)),
      subtitulo: [f.plataforma, f.mechanism].filter(Boolean).join(' · '),
      nivel: f.level,
      medidas: f.medidas,
    }));
  }
  const filas = await rows<{
    id: string;
    name: string;
    display_name: string | null;
    level: FidelityLevel;
    familia: string | null;
    medidas: number;
  }>(
    core,
    `SELECT p.id, p.name, p.display_name, p.level, f.name AS familia, ${medidasDe('part', 'p')} FROM parts p
     LEFT JOIN part_families f ON f.id = p.part_family_id WHERE p.id IN (${en})`,
    ...ids,
  );
  return filas.map((f) => ({
    ...base(f.id),
    titulo: tituloLegible(f.display_name ?? nombrePieza(f.name)),
    subtitulo: f.familia,
    nivel: f.level,
    medidas: f.medidas,
  }));
}

// --- Cachés en memoria del isolate (A1: cada petición cuesta lecturas de D1 y el plan gratuito es de 5 M al día) ----

interface Entrada<T> {
  at: number;
  valor: T;
}

/** Caché LRU con TTL, una por base (WeakMap): los tests con otra instancia no comparten entradas. */
class CacheTtl<T> {
  readonly #porBase = new WeakMap<object, Map<string, Entrada<T>>>();
  constructor(
    private readonly ttlMs: number,
    private readonly max: number,
  ) {}

  async obtener(base: object, clave: string, ahora: number, calcular: () => Promise<T>): Promise<T> {
    let mapa = this.#porBase.get(base);
    if (!mapa) {
      mapa = new Map();
      this.#porBase.set(base, mapa);
    }
    const hit = mapa.get(clave);
    if (hit && ahora - hit.at < this.ttlMs) {
      mapa.delete(clave);
      mapa.set(clave, hit); // la más reciente al final
      return hit.valor;
    }
    const valor = await calcular();
    mapa.set(clave, { at: ahora, valor });
    while (mapa.size > this.max) {
      const vieja = mapa.keys().next().value;
      if (vieja === undefined) break;
      mapa.delete(vieja);
    }
    return valor;
  }
}

const cacheBusqueda = new CacheTtl<RespuestaBusqueda>(60_000, 200);
const cacheFiltros = new CacheTtl<{ marcas: OpcionFiltro[]; plataformas: OpcionFiltro[] }>(600_000, 4);
const cacheRutas = new CacheTtl<string[]>(600_000, 2);

/** Peso de cada columna del índice en bm25: `kind`, `entity_id`, `is_demo` (sin texto), `name` 10, `brand` 1, `model` 1, `aliases` 20 (sinónimos curados y mecanismos). */
const PESOS_BM25 = '0, 0, 0, 10, 1, 1, 20';

export async function buscar(
  bases: Bases,
  params: ParametrosBusqueda,
  entorno: Entorno,
  ahora = Date.now(),
): Promise<RespuestaBusqueda> {
  const clave = JSON.stringify([
    params.q.toLowerCase(),
    params.tipo,
    params.marca,
    params.plataforma,
    params.pagina,
    soloPublico(entorno),
  ]);
  return cacheBusqueda.obtener(bases.busqueda, clave, ahora, async () => {
    const exacta = await buscarSinCache(bases, params, entorno, 'todas');
    if (exacta.total > 0 || !/\s/.test(params.q)) return exacta;
    // «mira holográfica»: ninguna ficha lleva las dos palabras. Antes de un callejón sin salida, las que llevan alguna.
    const alguna = await buscarSinCache(bases, params, entorno, 'alguna');
    return alguna.total > 0 ? { ...alguna, aproximada: true as const } : exacta;
  });
}

async function buscarSinCache(
  bases: Bases,
  params: ParametrosBusqueda,
  entorno: Entorno,
  modo: 'todas' | 'alguna',
): Promise<RespuestaBusqueda> {
  const vacia: RespuestaBusqueda = { resultados: [], total: 0, pagina: params.pagina, paginas: 0, truncada: false };
  const tipos = params.tipo ? [params.tipo] : [...TIPOS_BUSQUEDA];

  const partes: string[] = [];
  const texto = expresionFts(params.q, modo);
  if (modo === 'alguna' && !texto) return vacia;
  if (texto) partes.push(`(${texto})`);
  if (params.marca) {
    const marca = await one<{ name: string }>(bases.core, 'SELECT name FROM brands WHERE id = ?', params.marca);
    const f = marca ? frase(marca.name) : null;
    if (!f) return vacia;
    partes.push(`brand : ${f}`);
  }
  const match = partes.length ? partes.join(' AND ') : null;

  // WHERE con solo marcadores: el tipo, el texto y, si se filtra por plataforma, los ids que la base le asigna.
  const condiciones = [`kind IN (${marks(tipos.length)})`];
  const valores: unknown[] = [...tipos];
  if (match) {
    condiciones.push('search_catalog MATCH ?');
    valores.push(match);
  }
  if (params.plataforma) {
    const permitidos = await idsDeFamilia(bases.core, params.plataforma, entorno);
    const grupos = tipos.filter((t) => permitidos[t].length > 0);
    if (grupos.length === 0) return vacia;
    condiciones.push(
      `(${grupos.map((t) => `(kind = ? AND entity_id IN (${marks(permitidos[t].length)}))`).join(' OR ')})`,
    );
    for (const t of grupos) valores.push(t, ...permitidos[t]);
  }
  // Solo las réplicas visibles en este entorno (producción: `publico`; fuera: también `preview`, nunca `interno`): el
  // índice las conoce todas, así que el total no debe contar las demás.
  if (tipos.includes('replica')) {
    const publicas = await rows<{ id: string }>(
      bases.core,
      `SELECT r.id AS id FROM replicas r WHERE ${replicaVisible(entorno)} ORDER BY r.id LIMIT ${MAX_RUTAS_POR_TABLA}`,
    );
    // Un solo parámetro JSON: la lista crece con el catálogo y D1 admite 100 parámetros por consulta.
    condiciones.push("(kind <> 'replica' OR entity_id IN (SELECT value FROM json_each(?)))");
    valores.push(JSON.stringify(publicas.map((r) => r.id)));
  }
  const donde = condiciones.join(' AND ');

  // Total acotado (nunca recorre más de MAX_CANDIDATOS + 1 filas) y página con LIMIT/OFFSET en SQL.
  const conteo = await one<{ n: number }>(
    bases.busqueda,
    `SELECT count(*) AS n FROM (SELECT 1 FROM search_catalog WHERE ${donde} LIMIT ${MAX_CANDIDATOS + 1})`,
    ...valores,
  );
  const n = conteo?.n ?? 0;
  const truncada = n > MAX_CANDIDATOS;
  const total = Math.min(n, MAX_CANDIDATOS);
  const paginas = Math.ceil(total / TAMANO_PAGINA);
  if (params.pagina > paginas) return { ...vacia, total, paginas, truncada };

  const orden = match
    ? `bm25(search_catalog, ${PESOS_BM25}), name COLLATE NOCASE`
    : // Sin texto: los accesorios de marca (con ficha del fabricante) antes que los genéricos; el resto, por nombre.
      "(kind = 'part' AND brand = ''), name COLLATE NOCASE, entity_id";
  const pagina = await rows<FilaIndice>(
    bases.busqueda,
    `SELECT kind, entity_id, is_demo FROM search_catalog WHERE ${donde} ORDER BY ${orden} LIMIT ${TAMANO_PAGINA} OFFSET ?`,
    ...valores,
    (params.pagina - 1) * TAMANO_PAGINA,
  );

  const demo = new Map(pagina.map((c) => [`${c.kind}:${c.entity_id}`, c.is_demo === '1']));
  const hidratados = await Promise.all(
    tipos.map((t) =>
      hidratar(
        bases.core,
        t,
        pagina.filter((c) => c.kind === t).map((c) => c.entity_id),
        demo,
        entorno,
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

/** Valores que ofrecen los filtros: solo marcas que fabrican algo catalogado (plataformas o accesorios) y familias con plataformas. En caché 10 min. */
export function opcionesFiltros(
  core: Db,
  ahora = Date.now(),
): Promise<{ marcas: OpcionFiltro[]; plataformas: OpcionFiltro[] }> {
  return cacheFiltros.obtener(core, 'filtros', ahora, async () => {
    const [marcas, plataformas] = await Promise.all([
      rows<{ id: string; name: string }>(
        core,
        'SELECT b.id, b.name FROM brands b WHERE b.id IN (SELECT brand_id FROM platform_brands UNION SELECT brand_id FROM parts WHERE brand_id IS NOT NULL) ORDER BY b.name COLLATE NOCASE',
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
  });
}

// --- Fichas ---------------------------------------------------------------------------------------

export interface ActivoVista {
  vista: '2d' | '3d';
  nivel: FidelityLevel;
  publicable: boolean;
  /** Hay archivo en R2. */
  subido: boolean;
  /** Estado de publicación (0004). */
  estado: PublicationState;
  /** El estado se puede enseñar en este entorno: `publico` siempre; `preview` solo fuera de producción. */
  visible: boolean;
  /** Licencia abierta del modelo de origen; solo con `visible`, nunca la de un activo interno. */
  licenciaModelo: 'own' | 'ceded' | 'cc0' | 'cc-by' | null;
  /** Atribución exacta y «derivada de…». Solo con `visible`: lo interno no llega a la respuesta. */
  atribucion: string | null;
  derivada: string | null;
}

export interface InterfazVista {
  id: string;
  nombre: string;
  /** `offers` | `requires` | `unspecified` (plataformas: la que expone). */
  rol: string;
  /** Estado de la NORMA (interfaz), no de la relación con la pieza o plataforma: esa relación no guarda fuente. */
  estado: 'verified' | 'pending' | 'proposed';
  /** `interfaces.kind` (raíl, rosca, tubo-culata…): sirve para agrupar. */
  tipo: string | null;
  /** Fuente https de la norma, si la tiene. */
  fuenteNorma: string | null;
  /** Matiz de la relación («según variante»); `null` si no lo hay. No es una fuente. */
  nota: string | null;
  /** Cotas de la norma (MIL-STD-1913…), con su fuente y la cifra original en `nota`. */
  cotas: CotaVista[];
}

interface FilaInterfaz {
  id: string;
  name: string;
  role?: string;
  status: InterfazVista['estado'];
  kind: string | null;
  source_url: string | null;
  note?: string | null;
}

/** Cotas de normas (interfaces) que algunas semillas atribuyen también a la pieza: pertenecen a la norma. */
const CLAVE_DE_NORMA = /^(?:picatinny|rosca_boca|mlok)\./;

const nombreLegible = (id: string): string => {
  const texto = id.replaceAll('-', ' ');
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};

/** B1/B2 (revisión de diseño): la relación con la interfaz no tiene fuente; las cotas de la norma van con la norma. */
async function interfacesVista(core: Db, filas: FilaInterfaz[]): Promise<InterfazVista[]> {
  const ids = [...new Set(filas.map((f) => f.id))];
  const cotas = ids.length
    ? await rows<CotaFila>(
        core,
        `SELECT subject_type, subject_id, key, value, value_min, value_max, unit, status, sources, confidence, checked_on, note
         FROM dimensions WHERE subject_type = 'interface' AND subject_id IN (${marks(ids.length)}) ORDER BY id`,
        ...ids,
      )
    : [];
  const porInterfaz = new Map<string, CotaVista[]>();
  for (const c of cotas) porInterfaz.set(c.subject_id, [...(porInterfaz.get(c.subject_id) ?? []), cotaDesdeFila(c)]);
  return filas.map((f) => ({
    id: f.id,
    // Una interfaz propuesta sin ficha tiene por nombre su id («tuerca-guardamanos-ar»): se muestra legible.
    nombre: f.status === 'proposed' && f.name === f.id ? nombreLegible(f.id) : f.name,
    rol: f.role ?? 'unspecified',
    estado: f.status,
    tipo: f.kind,
    fuenteNorma: HttpsUrlSchema.safeParse(f.source_url).data ?? null,
    nota: f.note ?? null,
    cotas: porInterfaz.get(f.id) ?? [],
  }));
}

interface FichaComun {
  id: string;
  nombre: string;
  /** Nombre publicado por el fabricante, si el del título lo abrevia (partes en japonés). */
  nombreOriginal: string | null;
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
  /** Si esta pieza es una pose de otra (plegado, abierta…): id de la pieza. La página redirige a ella. */
  poseDe: string | null;
  /** Poses de esta pieza (una sola ficha por pieza). */
  poses: { id: string; etiqueta: string }[];
}

export interface FichaPlataforma extends FichaComun {
  tipo: 'platform';
  familia: string;
  familiaId: string;
  mecanismos: string[];
  variantes: string[];
  marcas: string[];
  interfaces: InterfazVista[];
  replicas: { id: string; titulo: string; descripcion: string | null; nivel: FidelityLevel }[];
  estado: 'verified' | 'pending';
  fuente: { url: string; consultadaEl: string | null } | null;
}

export interface FichaReplica extends FichaComun {
  tipo: 'replica';
  nivel: FidelityLevel;
  /** `null` = fabricante desconocido (la marca centinela de la base nunca sale). */
  marca: string | null;
  modelo: string;
  plataforma: { id: string; nombre: string };
  mecanismo: string | null;
  fuente: { url: string; consultadaEl: string | null } | null;
  activo: ActivoVista | null;
}

/** B1 (revisión de seguridad): la URL de una fuente solo llega a un enlace si es https; si no, la ficha no la muestra. */
function fuenteHttps(
  url: string | null,
  consultadaEl: string | null,
): { url: string; consultadaEl: string | null } | null {
  const ok = HttpsUrlSchema.safeParse(url);
  return ok.success ? { url: ok.data, consultadaEl } : null;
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

async function activoDe(
  core: Db,
  columna: 'part_id' | 'replica_id',
  id: string,
  entorno: Entorno,
): Promise<ActivoVista | null> {
  // M2 (revisión de seguridad): un asset de referencia de terceros (fotos de una tienda…) es interno y nunca se
  // consulta desde la ficha pública. De un asset interno no sale nada más que su existencia: la atribución, la
  // licencia y la derivación solo viajan si el estado se puede enseñar en este entorno (docs/05 §5).
  const a = await one<{
    view: '2d' | '3d';
    level: FidelityLevel;
    publishable: number;
    r2_key: string | null;
    publication_state: PublicationState;
    license_status: 'own' | 'ceded' | 'cc0' | 'cc-by';
    attribution: string | null;
    derivation: string | null;
  }>(
    core,
    `SELECT view, level, publishable, r2_key, publication_state, license_status, attribution, derivation FROM assets
     WHERE ${columna} = ? AND license_status <> 'third-party-reference'
     ORDER BY (${soloPublico(entorno) ? "publication_state = 'publico' AND publishable = 1" : "publication_state IN ('preview', 'publico')"}) DESC,
              level DESC, id LIMIT 1`,
    id,
  );
  if (!a) return null;
  const visible = a.publication_state === 'publico' || (a.publication_state === 'preview' && !soloPublico(entorno));
  return {
    vista: a.view,
    nivel: a.level,
    publicable: a.publishable === 1,
    subido: a.r2_key !== null,
    estado: a.publication_state,
    visible,
    licenciaModelo: visible ? a.license_status : null,
    atribucion: visible ? a.attribution : null,
    derivada: visible ? a.derivation : null,
  };
}

export async function cargarPieza(core: Db, slug: string, entorno: Entorno): Promise<FichaPieza | null> {
  if (!isSlug(slug)) return null;
  const p = await one<{
    id: string;
    name: string;
    display_name: string | null;
    pose_of: string | null;
    level: FidelityLevel;
    notes: string | null;
    is_demo: number;
    marca: string | null;
    familia: string | null;
  }>(
    core,
    `SELECT p.id, p.name, p.display_name, p.pose_of, p.level, p.notes, p.is_demo, b.name AS marca, f.name AS familia
     FROM parts p LEFT JOIN brands b ON b.id = p.brand_id LEFT JOIN part_families f ON f.id = p.part_family_id
     WHERE p.id = ?`,
    slug,
  );
  if (!p) return null;
  const [cotas, filasInterfaz, activo, poses] = await Promise.all([
    cotasDe(core, 'part', p.id),
    rows<FilaInterfaz>(
      core,
      `SELECT i.id, i.name, pi.role, i.status, i.kind, i.source_url FROM part_interfaces pi
       JOIN interfaces i ON i.id = pi.interface_id WHERE pi.part_id = ? AND i.deleted_at IS NULL ORDER BY pi.role, i.name`,
      p.id,
    ),
    activoDe(core, 'part_id', p.id, entorno),
    rows<{ id: string; pose_label: string | null }>(
      core,
      'SELECT id, pose_label FROM parts WHERE pose_of = ? ORDER BY id LIMIT 20',
      p.id,
    ),
  ]);
  return {
    tipo: 'part',
    id: p.id,
    ...nombres(p.display_name ?? nombrePieza(p.name)),
    nivel: p.level,
    marca: p.marca,
    familia: p.familia,
    notas: p.notes,
    isDemo: p.is_demo === 1,
    // Las cotas de la norma (Picatinny…) no son de la pieza: se enseñan dentro de su interfaz.
    cotas: conCotasEsperadas(
      cotas.filter((c) => !CLAVE_DE_NORMA.test(c.clave)),
      'part',
    ),
    interfaces: await interfacesVista(core, filasInterfaz),
    activo,
    poseDe: p.pose_of,
    poses: poses.map((x) => ({ id: x.id, etiqueta: x.pose_label ?? x.id })),
  };
}

export async function cargarPlataforma(core: Db, slug: string, entorno: Entorno): Promise<FichaPlataforma | null> {
  if (!isSlug(slug)) return null;
  const p = await one<{
    id: string;
    name: string;
    familia: string;
    family_id: string;
    mechanisms: string;
    variants: string;
    status: 'verified' | 'pending';
    source_url: string | null;
    source_checked_on: string | null;
    notes: string | null;
    is_demo: number;
  }>(
    core,
    `SELECT p.id, p.name, f.name AS familia, p.family_id, p.mechanisms, p.variants, p.status, p.source_url, p.source_checked_on,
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
    rows<FilaInterfaz>(
      core,
      `SELECT i.id, i.name, i.status, i.kind, i.source_url, x.note FROM platform_interfaces x
       JOIN interfaces i ON i.id = x.interface_id WHERE x.platform_id = ? AND i.deleted_at IS NULL ORDER BY i.name`,
      p.id,
    ),
    rows<{ id: string; model: string; notes: string | null; marca_id: string; marca: string; level: FidelityLevel }>(
      core,
      `SELECT r.id, r.model, b.id AS marca_id, b.name AS marca, r.level FROM replicas r JOIN brands b ON b.id = r.brand_id
       WHERE r.platform_id = ?${filtroReplicas(entorno)} ORDER BY b.name, r.model`,
      p.id,
    ),
  ]);
  return {
    tipo: 'platform',
    id: p.id,
    nombre: p.name,
    nombreOriginal: null,
    familia: p.familia,
    familiaId: p.family_id,
    mecanismos: parseList(p.mechanisms),
    variantes: parseList(p.variants),
    marcas: marcas.map((m) => m.name),
    interfaces: await interfacesVista(core, interfaces),
    replicas: replicas.map((r) => ({
      id: r.id,
      titulo: tituloLegible(nombreReplica(r.marca_id, r.marca, r.model)),
      descripcion: r.notes,
      nivel: r.level,
    })),
    estado: p.status,
    fuente: fuenteHttps(p.source_url, p.source_checked_on),
    notas: p.notes,
    isDemo: p.is_demo === 1,
    cotas: conCotasEsperadas(cotas, p.family_id),
  };
}

export async function cargarReplica(core: Db, slug: string, entorno: Entorno): Promise<FichaReplica | null> {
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
    marca_id: string;
    marca: string;
    platform_id: string;
    plataforma: string;
  }>(
    core,
    `SELECT r.id, r.model, r.mechanism, r.level, r.source_url, r.source_checked_on, r.notes, r.is_demo,
            b.id AS marca_id, b.name AS marca, p.id AS platform_id, p.name AS plataforma
     FROM replicas r JOIN brands b ON b.id = r.brand_id JOIN platforms p ON p.id = r.platform_id
     WHERE r.id = ?${filtroReplicas(entorno)}`,
    slug,
  );
  if (!r) return null;
  const [cotas, activo] = await Promise.all([
    cotasDe(core, 'replica', r.id),
    activoDe(core, 'replica_id', r.id, entorno),
  ]);
  return {
    tipo: 'replica',
    id: r.id,
    ...nombres(nombreReplica(r.marca_id, r.marca, r.model)),
    modelo: r.model,
    marca: r.marca_id === MARCA_DESCONOCIDA.id ? null : r.marca,
    nivel: r.level,
    plataforma: { id: r.platform_id, nombre: r.plataforma },
    mecanismo: r.mechanism,
    fuente: fuenteHttps(r.source_url, r.source_checked_on),
    notas: r.notes,
    isDemo: r.is_demo === 1,
    cotas,
    activo,
  };
}

const MAX_RUTAS_POR_TABLA = 5000;

/** Fichas publicables para el sitemap: acotadas por tabla y en caché 10 min (A1). */
export function rutasDeFichas(core: Db, entorno: Entorno, ahora = Date.now()): Promise<string[]> {
  const publico = soloPublico(entorno);
  return cacheRutas.obtener(core, publico ? 'rutas-publicas' : 'rutas', ahora, async () => {
    const [platforms, replicas, parts] = await Promise.all([
      rows<{ id: string }>(core, `SELECT id FROM platforms ORDER BY id LIMIT ${MAX_RUTAS_POR_TABLA}`),
      rows<{ id: string }>(
        core,
        `SELECT r.id AS id FROM replicas r WHERE 1 = 1${filtroReplicas(entorno)} ORDER BY r.id LIMIT ${MAX_RUTAS_POR_TABLA}`,
      ),
      rows<{ id: string }>(core, `SELECT id FROM parts WHERE pose_of IS NULL ORDER BY id LIMIT ${MAX_RUTAS_POR_TABLA}`),
    ]);
    return [
      ...platforms.map((r) => rutaDe('platform', r.id)),
      ...replicas.map((r) => rutaDe('replica', r.id)),
      ...parts.map((r) => rutaDe('part', r.id)),
    ];
  });
}
