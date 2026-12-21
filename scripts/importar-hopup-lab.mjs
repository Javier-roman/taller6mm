#!/usr/bin/env node
// Importa el material de Hopup-Lab (https://hopup-lab.app/) con el PERMISO ESCRITO de su autor.
// Detalle, condiciones y retirada: docs/fuentes/hopup-lab.md y docs/creditos.md.
//
// Qué hace, en una sola pasada y despacio:
//   1. robots.txt, sitemap.xml, la portada y /parts/catalog.json (lo que la propia app pide al abrirse).
//   2. Las ilustraciones SVG del acabado por defecto de cada pieza y de cada réplica.
//   3. Valida con Zod y escribe el MANIFIESTO versionado y los JSON de «staging».
//
// Cortesía: un hilo, un máximo de 1 petición cada 2 s, User-Agent identificado, espera creciente ante
// errores y parada inmediata ante 429 o 5xx repetidos. Todo lo bajado queda en la caché local
// (assets-src/raw/hopup-lab/, ignorada por git): una segunda ejecución NO hace peticiones.
//
// Uso:  node scripts/importar-hopup-lab.mjs [--offline] [--solo-datos] [--max <n>]
//   --offline     no hace ninguna petición; falla si falta algo en la caché.
//   --solo-datos  no baja las ilustraciones; solo regenera datos con el catálogo.
//   --max <n>     baja como mucho n archivos nuevos en esta ejecución (para tandas pequeñas).
//   --retirar     RETIRADA: borra las ilustraciones, el manifiesto y el staging de Hopup-Lab.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGEN = 'https://hopup-lab.app';
const UA = 'Taller6mm-importer (+https://github.com/Javier-roman/taller6mm)';
const ESPERA_MS = 2200; // por encima del mínimo de 2 s entre peticiones
const ESPERAS_REINTENTO_MS = [5_000, 15_000, 45_000];
const MAX_5XX_SEGUIDOS = 2;
const CREDITO = 'Hopup-Lab · Vojtěch Žáček';
const CREDITO_URL = 'https://hopup-lab.app/';
const LICENCIA = 'permiso escrito del autor (ver docs/fuentes/hopup-lab.md)';

export const rutas = {
  cache: path.join(raiz, 'assets-src', 'raw', 'hopup-lab'),
  manifiesto: path.join(raiz, 'assets-src', 'manifiestos', 'hopup-lab.json'),
  staging: path.join(raiz, 'catalogo', 'hopup-lab'),
  plataformas: path.join(raiz, 'catalogo', 'plataformas.json'),
};

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// ---------------------------------------------------------------- Zod (sin dependencias nuevas)
// Zod ya es dependencia de packages/domain. Si este worktree no tiene node_modules, se busca en la
// copia principal del repositorio (el directorio común de git).
export function cargarZod() {
  const candidatos = [path.join(raiz, 'packages', 'domain', 'package.json')];
  const comun = path.resolve(raiz, '..', '..', '..'); // <repo>/.claude/worktrees/<n>/ -> <repo>
  candidatos.push(path.join(comun, 'packages', 'domain', 'package.json'));
  for (const c of candidatos) {
    try {
      return createRequire(c)('zod');
    } catch {
      /* siguiente candidato */
    }
  }
  throw new Error('No se encuentra zod: ejecuta `pnpm install` en el repositorio.');
}

// ---------------------------------------------------------------- Caché y red cortés
class Cache {
  constructor(dir) {
    this.dir = dir;
    this.indiceRuta = path.join(dir, '_index.json');
    this.indice = fs.existsSync(this.indiceRuta) ? JSON.parse(fs.readFileSync(this.indiceRuta, 'utf8')) : {};
    this.sinGuardar = 0;
  }
  ruta(rel) {
    const destino = path.resolve(this.dir, rel === '/' ? 'index.html' : rel.replace(/^\/+/, ''));
    if (!destino.startsWith(this.dir + path.sep)) throw new Error(`ruta fuera de la caché: ${rel}`);
    return destino;
  }
  // Un archivo que ya está en disco pero no en el índice (p. ej. la inspección previa) se adopta.
  tiene(rel) {
    const e = this.indice[rel];
    if (e && (e.status === 404 || fs.existsSync(this.ruta(rel)))) return true;
    if (fs.existsSync(this.ruta(rel))) {
      const buf = fs.readFileSync(this.ruta(rel));
      this.indice[rel] = {
        status: 200,
        etag: null,
        sha256: sha256(buf),
        bytes: buf.length,
        fecha: fechaDe(this.ruta(rel)),
      };
      this.sinGuardar++;
      return true;
    }
    return false;
  }
  leer(rel) {
    return fs.readFileSync(this.ruta(rel));
  }
  guardar(rel, buf, meta) {
    const destino = this.ruta(rel);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, buf);
    this.indice[rel] = {
      status: 200,
      etag: meta.etag ?? null,
      sha256: sha256(buf),
      bytes: buf.length,
      fecha: new Date().toISOString(),
    };
    this.sinGuardar++;
    if (this.sinGuardar >= 25) this.volcar();
  }
  marcar404(rel) {
    this.indice[rel] = { status: 404, fecha: new Date().toISOString() };
    this.sinGuardar++;
  }
  volcar() {
    fs.mkdirSync(this.dir, { recursive: true });
    const ordenado = Object.fromEntries(Object.entries(this.indice).sort(([a], [b]) => a.localeCompare(b)));
    fs.writeFileSync(this.indiceRuta, `${JSON.stringify(ordenado, null, 1)}\n`);
    this.sinGuardar = 0;
  }
}

function fechaDe(archivo) {
  return fs.statSync(archivo).mtime.toISOString();
}

class Cliente {
  constructor(cache, { offline, max }) {
    this.cache = cache;
    this.offline = offline;
    this.max = max;
    this.ultima = 0;
    this.descargas = 0;
    this.errores5xx = 0;
    this.peticiones = 0;
  }
  // Devuelve un Buffer o null si el servidor dijo 404. Lanza ante 429, 5xx repetidos o red caída.
  async obtener(rel) {
    if (this.cache.tiene(rel)) return this.cache.indice[rel].status === 404 ? null : this.cache.leer(rel);
    if (this.offline) throw new Error(`--offline: falta en la caché ${rel}`);
    if (this.max !== null && this.descargas >= this.max) throw new TandaAgotada();
    for (let intento = 0; ; intento++) {
      const espera = this.ultima + ESPERA_MS - Date.now();
      if (espera > 0) await dormir(espera);
      this.ultima = Date.now();
      this.peticiones++;
      let res;
      try {
        res = await fetch(ORIGEN + rel, { headers: { 'User-Agent': UA, Accept: '*/*' }, redirect: 'error' });
      } catch (e) {
        if (intento >= ESPERAS_REINTENTO_MS.length) throw new Error(`red caída en ${rel}: ${e.message}`);
        await dormir(ESPERAS_REINTENTO_MS[intento]);
        continue;
      }
      if (res.status === 429) throw new Error(`429 en ${rel}: parada inmediata. Avisa a Javi; no se reintenta.`);
      if (res.status >= 500) {
        this.errores5xx++;
        if (this.errores5xx >= MAX_5XX_SEGUIDOS || intento >= ESPERAS_REINTENTO_MS.length) {
          throw new Error(`${res.status} repetido en ${rel}: parada por posible sobrecarga.`);
        }
        await dormir(ESPERAS_REINTENTO_MS[intento]);
        continue;
      }
      this.errores5xx = 0;
      if (res.status === 404) {
        this.cache.marcar404(rel);
        return null;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} en ${rel}`);
      const buf = Buffer.from(await res.arrayBuffer());
      this.cache.guardar(rel, buf, { etag: res.headers.get('etag') });
      this.descargas++;
      return buf;
    }
  }
}

class TandaAgotada extends Error {}

// ---------------------------------------------------------------- Esquemas Zod
export function crearEsquemas(z) {
  const acabados = z.record(z.string().min(1), z.string().regex(/^[a-z0-9/_.-]+\.svg$/));
  const base = {
    slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    category: z.string().min(1),
    title: z.string().min(1),
    brand: z.string().nullable().optional(),
    model: z.string().nullable().optional(),
    kind: z.string().nullable().optional(),
    length_mm: z.number().positive(),
    height_mm: z.number().positive(),
    files: acabados,
    thumbs: z.record(z.string(), z.string()).optional(),
    default_finish: z.string().optional(),
    status: z.string(),
    source: z.string().optional(),
    used_in: z.array(z.string()).optional(),
  };
  const componente = z.object({
    slug: z.string(),
    z: z.number(),
    offset_mm: z.tuple([z.number(), z.number()]),
    length_mm: z.number().positive(),
    height_mm: z.number().positive(),
    files: acabados,
    shared: z.boolean(),
  });
  return {
    parte: z.object({
      ...base,
      type: z.enum(['part', 'component']),
      families: z.array(z.string()).optional(),
      assembly: z.string().optional(),
      offset_mm: z.tuple([z.number(), z.number()]).optional(),
    }),
    ensamblaje: z.object({
      ...base,
      type: z.literal('assembly'),
      family: z.string(),
      components: z.array(componente).min(1),
    }),
    catalogo: z.object({
      version: z.literal(1),
      units: z.string(),
      parts: z.array(z.object({ type: z.string() }).loose()),
    }),
  };
}

// ---------------------------------------------------------------- Normalización
const CONFIANZA_DATO = 'media'; // nombres y categorías: fuente comunitaria coherente
const CONFIANZA_DIM = 'baja'; // dimensiones: dibujo trazado a escala aproximada, según la propia web

const acabadoPorDefecto = (files, def) => (def && files[def] ? def : files.black ? 'black' : Object.keys(files)[0]);
const norm = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '');

// Tabla manual de coincidencias con catalogo/plataformas.json. `exacta` = es esa plataforma;
// `variante` = es una variante cercana; `familia` = solo comparte familia. Solo `exacta` (1,0) y
// `variante` (0,8) superan el umbral de 0,75; `familia` (0,5) queda como candidata a revisar.
export const UMBRAL_EMPAREJADO = 0.75;
const PUNTOS = { exacta: 1, variante: 0.8, familia: 0.5 };
const EMPAREJADO = {
  'ak-74': ['ak74', 'exacta'],
  'aks-74n': ['ak74', 'variante'],
  'ak-74m-zenitco': ['ak74', 'variante'],
  'ak-12': ['ak12', 'exacta'],
  akms: ['akm', 'variante'],
  rpk: ['rpk', 'exacta'],
  'aks-74u': ['ak-tacticos', 'familia'],
  'ak-104-zenitco': ['ak-tacticos', 'familia'],
  'pp-19-vityaz': ['bizon', 'familia'],
  'as-val': ['asval', 'exacta'],
  vss: ['ruso-vss', 'exacta'],
  'aug-a1-short': ['aug', 'variante'],
  'aug-a2': ['aug', 'exacta'],
  'famas-f1': ['famas', 'exacta'],
  'famas-g2': ['famas', 'variante'],
  'famas-valorise': ['famas', 'variante'],
  'g17-gen5': ['glock-17', 'exacta'],
  g19: ['glock-17', 'variante'],
  g36c: ['g36', 'variante'],
  'g36c-scope': ['g36', 'variante'],
  g36k: ['g36', 'variante'],
  g3a3: ['g3', 'exacta'],
  g3a4: ['g3', 'variante'],
  'hi-capa-4-3': ['hi-capa', 'exacta'],
  'hi-capa-4-3-custom': ['hi-capa', 'variante'],
  'hi-capa-5-1-custom': ['hi-capa', 'variante'],
  'hi-capa-5-1-k': ['hi-capa', 'variante'],
  hk416: ['hk416', 'exacta'],
  'kac-pdw': ['colt-licencia-modernos', 'familia'],
  m14: ['m14', 'exacta'],
  'm14-ebr': ['mk14-ebr', 'variante'],
  m16a1: ['m16', 'variante'],
  m16a4: ['m16', 'exacta'],
  'm249-para': ['m249', 'exacta'],
  'mk46-mod0': ['mk46', 'exacta'],
  'm4-pdw': ['m4a1', 'variante'],
  'm4a1-ris': ['m4a1', 'variante'],
  mk18: ['m4a1', 'variante'],
  xm177: ['m4a1', 'familia'],
  n4: ['ar15-comerciales-sbr', 'familia'],
  sr25k: ['sr25', 'exacta'],
  'mcx-m7': ['mcx', 'exacta'],
  'mcx-rattler': ['mcx', 'variante'],
  'mcx-rattler-canebrake': ['mcx', 'variante'],
  'mcx-spear-lt': ['mcx', 'variante'],
  'mcx-spear-lt-16': ['mcx', 'variante'],
  'mcx-virtus': ['mcx', 'variante'],
  mp5a2: ['mp5', 'exacta'],
  'mp5k-mlok': ['mp5k', 'variante'],
  'mp5k-pdw': ['mp5k', 'variante'],
  mp5sd6: ['mp5sd', 'exacta'],
  mp7: ['mp7', 'exacta'],
  mp9: ['mp9', 'exacta'],
  mpx: ['mpx', 'exacta'],
  'mpx-k': ['mpx', 'variante'],
  'p-07-duty': ['cz75', 'familia'],
  'p-09': ['cz75', 'familia'],
  'p-09-or': ['cz75', 'familia'],
  'p-10-c': ['cz75', 'familia'],
  p226: ['p226', 'exacta'],
  p229: ['p226', 'familia'],
  pkm: ['pkm', 'exacta'],
  pkp: ['pkm', 'variante'],
  'scar-h': ['scar-h', 'exacta'],
  'scar-l': ['scar-l', 'exacta'],
  'scar-20s': ['scar-h', 'familia'],
  'scorpion-evo-3-a1': ['scorpion-evo', 'exacta'],
  svd: ['svd', 'exacta'],
  'svd-s': ['svd', 'variante'],
  'ump-45': ['ump', 'exacta'],
  vector: ['vector', 'exacta'],
};

export function emparejar(slug, plataformasIds) {
  const e = EMPAREJADO[slug];
  if (!e)
    return {
      plataforma_id: null,
      puntuacion: 0,
      estado: 'sin_candidato',
      motivo: 'No hay plataforma equivalente en catalogo/plataformas.json (APC9/SPC9, VP9 y otras no están).',
    };
  const [id, tipo] = e;
  if (!plataformasIds.has(id)) throw new Error(`EMPAREJADO apunta a una plataforma inexistente: ${id}`);
  const puntuacion = PUNTOS[tipo];
  const motivo = {
    exacta: 'Mismo modelo que la plataforma.',
    variante: 'Variante o versión cercana de la plataforma.',
    familia: 'Solo comparte familia; puede no ser la misma réplica.',
  }[tipo];
  return {
    plataforma_id: id,
    puntuacion,
    estado: puntuacion >= UMBRAL_EMPAREJADO ? 'propuesta' : 'candidata_a_revisar',
    motivo,
  };
}

function dimensionesSvg(buf) {
  const cab = buf.subarray(0, 600).toString('utf8');
  const w = /width="([\d.]+)mm"/.exec(cab);
  const h = /height="([\d.]+)mm"/.exec(cab);
  const vb = /viewBox="([\d.\s-]+)"/.exec(cab);
  return { ancho_mm: w ? Number(w[1]) : null, alto_mm: h ? Number(h[1]) : null, viewbox: vb ? vb[1].trim() : null };
}

const urlCatalogo = `${ORIGEN}/parts/catalog.json`;

function dimension(valor) {
  // ADR-0011: nunca «verificado». Es un dato citado de Hopup-Lab sobre un dibujo a escala aproximada.
  return { valor_mm: valor, fuente: 'hopup-lab', verificado: false, confianza: CONFIANZA_DIM };
}

export function normalizar({ catalogo, esquemas, plataformasIds, fechaLectura, versionOrigen }) {
  const comun = (p) => ({
    source: 'hopup-lab',
    url_origen: urlCatalogo,
    fecha_lectura: fechaLectura,
    version_origen: versionOrigen,
    is_demo: true,
    nivel_fidelidad: 'T0',
    estado_publicacion: 'interno',
    atribucion: CREDITO,
    licencia: LICENCIA,
    slug_origen: p.slug,
  });
  const ensamblajes = [];
  const partes = [];
  const descartes = [];
  for (const [i, bruto] of catalogo.parts.entries()) {
    const esquema = bruto.type === 'assembly' ? esquemas.ensamblaje : esquemas.parte;
    const r = esquema.safeParse(bruto);
    if (!r.success) {
      descartes.push({
        indice: i,
        slug: bruto.slug ?? null,
        motivo: r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '),
      });
      continue;
    }
    (bruto.type === 'assembly' ? ensamblajes : partes).push(r.data);
  }

  const imgDe = (files, def) => {
    const acabado = acabadoPorDefecto(files, def);
    return {
      acabado_por_defecto: acabado,
      archivo: `parts/${files[acabado]}`,
      acabados_declarados: Object.keys(files),
    };
  };

  const modelos = ensamblajes.map((a) => {
    const em = emparejar(a.slug, plataformasIds);
    return {
      id: `hopup-lab:${a.slug}`,
      ...comun(a),
      nombre: a.title,
      familia_origen: a.family,
      descripcion_origen: a.kind ?? null,
      confianza: CONFIANZA_DATO,
      imagen: imgDe(a.files, a.default_finish),
      dimensiones: { longitud: dimension(a.length_mm), alto: dimension(a.height_mm) },
      componentes: a.components.map((c) => ({
        pieza_id: `hopup-lab:${c.slug}`,
        capa_z: c.z,
        desplazamiento_mm: {
          valor: c.offset_mm,
          fuente: 'hopup-lab',
          verificado: false,
          confianza: CONFIANZA_DIM,
          nota: 'Esquina superior izquierda del componente dentro del dibujo del modelo; sirve para componer la ilustración, no es un anclaje de montaje verificado.',
        },
        compartido_con_otros_modelos: c.shared,
      })),
      emparejado_plataforma: em,
    };
  });

  const piezas = partes.map((p) => ({
    id: `hopup-lab:${p.slug}`,
    ...comun(p),
    nombre: p.title,
    categoria: p.category,
    tipo_origen: p.type,
    marca_origen: p.brand ? p.brand : null,
    modelo_origen: p.model ?? null,
    descripcion_origen: p.kind ?? null,
    familias_origen: p.families ?? [],
    ensamblaje_origen: p.assembly ? `hopup-lab:${p.assembly}` : null,
    confianza: CONFIANZA_DATO,
    imagen: imgDe(p.files, p.default_finish),
    dimensiones: { longitud: dimension(p.length_mm), alto: dimension(p.height_mm) },
    // La web declara que el dibujo parte de una foto de referencia; no se copia esa URL ni se usa.
    declara_foto_de_referencia: Boolean(p.source),
  }));

  // Compatibilidad: solo lo que la fuente declara. «used_in» y «families» significan «aparece dibujada
  // en este modelo / etiquetada con esta familia», NO «encaja». Confianza baja, sin motivo técnico.
  const compat = [];
  for (const p of partes) {
    for (const m of p.used_in ?? []) {
      compat.push({
        pieza_id: `hopup-lab:${p.slug}`,
        modelo_id: `hopup-lab:${m}`,
        tipo: 'aparece_en_dibujo_del_modelo',
        ...comun(p),
        confianza: 'baja',
      });
    }
    for (const f of p.families ?? []) {
      compat.push({
        pieza_id: `hopup-lab:${p.slug}`,
        familia_origen: f,
        tipo: 'etiqueta_de_familia',
        ...comun(p),
        confianza: 'baja',
      });
    }
  }
  const slugsModelo = new Set(ensamblajes.map((a) => a.slug));
  const slugsPieza = new Set(partes.map((p) => p.slug));
  const huerfanas = [
    ...compat
      .filter((c) => c.modelo_id && !slugsModelo.has(c.modelo_id.slice(10)))
      .map((c) => `${c.pieza_id} -> ${c.modelo_id}`),
    ...modelos.flatMap((m) =>
      m.componentes.filter((c) => !slugsPieza.has(c.pieza_id.slice(10))).map((c) => `${m.id} -> ${c.pieza_id}`),
    ),
  ];

  const nombresCat = new Map();
  for (const p of partes) nombresCat.set(p.category, (nombresCat.get(p.category) ?? 0) + 1);
  const categorias = [...nombresCat.entries()].sort().map(([id, piezas]) => ({
    id: `hopup-lab:${id}`,
    categoria_origen: id,
    piezas,
    source: 'hopup-lab',
    fecha_lectura: fechaLectura,
    confianza: CONFIANZA_DATO,
    is_demo: true,
  }));
  const familias = [...new Set(ensamblajes.map((a) => a.family))].sort().map((f) => ({
    id: `hopup-lab:${norm(f)}`,
    nombre_origen: f,
    modelos: ensamblajes.filter((a) => a.family === f).length,
    source: 'hopup-lab',
    fecha_lectura: fechaLectura,
    confianza: CONFIANZA_DATO,
    is_demo: true,
  }));

  return { modelos, piezas, compat, categorias, familias, descartes, huerfanas };
}

// ---------------------------------------------------------------- Programa
function leerJson(ruta) {
  return JSON.parse(fs.readFileSync(ruta, 'utf8'));
}

function escribirJson(ruta, datos) {
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  fs.writeFileSync(ruta, `${JSON.stringify(datos, null, 2)}\n`);
}

// Ids de todo lo que ya existe en catalogo/*.json, para detectar colisiones de slug.
function idsExistentes() {
  const ids = new Set();
  const recorrer = (v) => {
    if (Array.isArray(v)) v.forEach(recorrer);
    else if (v && typeof v === 'object') {
      if (typeof v.id === 'string') ids.add(v.id);
      Object.values(v).forEach(recorrer);
    }
  };
  for (const f of fs.readdirSync(path.join(raiz, 'catalogo'))) {
    if (f.endsWith('.json')) recorrer(leerJson(path.join(raiz, 'catalogo', f)));
  }
  return ids;
}

// Retirada inmediata (el autor lo puede pedir cuando quiera): borra todo lo importado de esta fuente.
// Queda por hacer a mano lo que no vive aquí: R2 remoto y filas con source = 'hopup-lab' si algún día
// se cargaron (ver docs/creditos.md).
export function retirar() {
  for (const objetivo of [rutas.cache, rutas.manifiesto, rutas.staging]) {
    fs.rmSync(objetivo, { recursive: true, force: true });
    console.log(`borrado: ${path.relative(raiz, objetivo)}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--retirar')) return retirar();
  const offline = args.includes('--offline');
  const soloDatos = args.includes('--solo-datos');
  const iMax = args.indexOf('--max');
  const max = iMax >= 0 ? Number(args[iMax + 1]) : null;

  const cache = new Cache(rutas.cache);
  const cliente = new Cliente(cache, { offline, max });
  const z = cargarZod();
  const esquemas = crearEsquemas(z);
  const plataformas = leerJson(rutas.plataformas).plataformas;
  const plataformasIds = new Set(plataformas.map((p) => p.id));

  try {
    // 1. Lo que cualquier visitante recibe al abrir la app.
    const robots = (await cliente.obtener('/robots.txt'))?.toString('utf8') ?? '';
    if (/^\s*Disallow:\s*\/\s*$/im.test(robots) && /^\s*User-agent:\s*\*/im.test(robots)) {
      throw new Error('robots.txt prohíbe el rastreo: el importador se detiene.');
    }
    await cliente.obtener('/sitemap.xml');
    const bruto = await cliente.obtener('/parts/catalog.json');
    if (!bruto) throw new Error('catalog.json no existe en el origen.');
    const catalogo = esquemas.catalogo.parse(JSON.parse(bruto.toString('utf8')));
    const entradaCat = cache.indice['/parts/catalog.json'];
    const versionOrigen = `catalog.json v${catalogo.version} · sha256 ${entradaCat.sha256.slice(0, 16)}${entradaCat.etag ? ` · etag ${entradaCat.etag.replaceAll('"', '')}` : ''}`;
    const fechaLectura = entradaCat.fecha.slice(0, 10);

    const n = normalizar({ catalogo, esquemas, plataformasIds, fechaLectura, versionOrigen });

    // 2. Ilustraciones: solo el acabado por defecto (los demás son recoloreados: se listan, no se bajan).
    const imagenes = new Map();
    for (const e of [...n.modelos, ...n.piezas]) imagenes.set(e.imagen.archivo, e);
    let agotada = false;
    if (!soloDatos) {
      try {
        for (const rel of imagenes.keys()) await cliente.obtener(`/${rel}`);
      } catch (e) {
        if (!(e instanceof TandaAgotada)) throw e;
        agotada = true;
      }
    }

    // 3. Manifiesto con lo que haya en la caché.
    const archivos = [];
    const faltan = [];
    for (const [rel, e] of [...imagenes.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const clave = `/${rel}`;
      const ent = cache.indice[clave];
      if (ent?.status !== 200) {
        faltan.push(rel);
        continue;
      }
      const dim = dimensionesSvg(cache.leer(clave));
      archivos.push({
        nombre: rel,
        ...dim,
        sha256: ent.sha256,
        tamano_bytes: ent.bytes,
        formato: 'svg',
        url_origen: ORIGEN + clave,
        fecha_lectura: ent.fecha.slice(0, 10),
        version_origen: versionOrigen,
        registro: e.id,
        acabado: e.imagen.acabado_por_defecto,
        licencia: LICENCIA,
        atribucion: CREDITO,
        enlace_atribucion: CREDITO_URL,
        nivel_fidelidad: 'T0',
        estado: 'interno',
        license_status: 'ceded',
      });
    }

    // Controles: colisiones y duplicados.
    const existentes = idsExistentes();
    const slugs = [...n.modelos, ...n.piezas].map((x) => x.slug_origen);
    const colisiones = slugs.filter((s) => existentes.has(s));
    const duplicados = slugs.filter((s, i) => slugs.indexOf(s) !== i);
    const hashes = new Map();
    for (const a of archivos) hashes.set(a.sha256, [...(hashes.get(a.sha256) ?? []), a.nombre]);
    const imagenesIdenticas = [...hashes.values()].filter((l) => l.length > 1);

    escribirJson(rutas.manifiesto, {
      esquema: 1,
      titulo: 'Manifiesto de ilustraciones de Hopup-Lab',
      fuente: 'hopup-lab',
      licencia: LICENCIA,
      atribucion: { texto: CREDITO, enlace: CREDITO_URL },
      condiciones: [
        'crédito visible con enlace',
        'etiquetado como material ilustrativo (T0), nunca como medida verificada',
        'sin alterar el aspecto de forma engañosa',
        'retirada inmediata si el autor lo solicita',
      ],
      estado_por_defecto: 'interno',
      binarios: 'assets-src/raw/hopup-lab/ (ignorada por git; nunca a un remoto sin permiso de Javi)',
      generado: fechaLectura,
      total_archivos: archivos.length,
      total_bytes: archivos.reduce((s, a) => s + a.tamano_bytes, 0),
      archivos,
    });
    const meta = {
      source: 'hopup-lab',
      fecha_lectura: fechaLectura,
      version_origen: versionOrigen,
      nota: 'Datos de staging, is_demo. Las dimensiones son datos citados de Hopup-Lab (dibujos a escala aproximada), nunca verificados.',
    };
    escribirJson(path.join(rutas.staging, 'modelos.json'), { ...meta, modelos: n.modelos });
    escribirJson(path.join(rutas.staging, 'piezas.json'), { ...meta, piezas: n.piezas });
    escribirJson(path.join(rutas.staging, 'compatibilidades.json'), {
      ...meta,
      nota_compatibilidad:
        'Solo lo que declara la fuente («aparece dibujada en» y etiqueta de familia). No es un veredicto de encaje.',
      compatibilidades: n.compat,
    });
    escribirJson(path.join(rutas.staging, 'categorias.json'), {
      ...meta,
      categorias: n.categorias,
      familias: n.familias,
    });

    const emp = n.modelos.map((m) => ({ modelo_id: m.id, ...m.emparejado_plataforma }));
    const informe = {
      modelos: n.modelos.length,
      piezas: n.piezas.length,
      piezas_por_tipo: Object.fromEntries([
        ...n.piezas.reduce((m, p) => m.set(p.tipo_origen, (m.get(p.tipo_origen) ?? 0) + 1), new Map()),
      ]),
      categorias: n.categorias.length,
      familias: n.familias.length,
      compatibilidades: n.compat.length,
      componentes_en_modelos: n.modelos.reduce((s, m) => s + m.componentes.length, 0),
      imagenes_manifiesto: archivos.length,
      imagenes_pendientes: faltan.length,
      bytes_imagenes: archivos.reduce((s, a) => s + a.tamano_bytes, 0),
      descartes_zod: n.descartes,
      referencias_huerfanas: n.huerfanas,
      slugs_duplicados: duplicados,
      colisiones_con_catalogo: colisiones,
      imagenes_identicas_por_hash: imagenesIdenticas.length,
      emparejado: {
        propuesta: emp.filter((e) => e.estado === 'propuesta').length,
        candidata_a_revisar: emp.filter((e) => e.estado === 'candidata_a_revisar').length,
        sin_candidato: emp.filter((e) => e.estado === 'sin_candidato').length,
        plataformas_distintas: new Set(emp.map((e) => e.plataforma_id).filter(Boolean)).size,
      },
      tanda_agotada: agotada,
    };
    escribirJson(path.join(rutas.staging, 'informe-importacion.json'), informe);
    console.log(JSON.stringify({ peticiones_esta_ejecucion: cliente.peticiones, ...informe }, null, 2));
    if (faltan.length > 0) process.exitCode = agotada ? 0 : 1;
  } finally {
    cache.volcar();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`importar-hopup-lab: ${e.message}`);
    process.exit(2);
  });
}
