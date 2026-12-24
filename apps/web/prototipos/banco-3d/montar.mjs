#!/usr/bin/env node
// Prototipo LOCAL del Banco sobre las réplicas 3D propias: un HTML ligero que se abre con doble clic y, al lado, un archivo por modelo
// que se lee solo cuando hace falta (con `<script src>`: desde el disco, `fetch` está vetado).
// Uso: node apps/web/prototipos/banco-3d/montar.mjs <carpeta-de-modelos> [salida.html]
// Los modelos no tienen revisión de fidelidad ni de licencias: no se suben al repo, al CI ni a ninguna web. Por eso el script se
// niega a escribir en un sitio que git no ignore, y nada de `src/` importa esta carpeta.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(process.argv[2] ?? path.join(aqui, '../../../../assets-src/raw/derivado-propio'));
const salida = path.resolve(process.argv[3] ?? path.join(raiz, 'mvp-3d/banco-3d.html'));

try {
  execFileSync('git', ['check-ignore', '-q', salida], { cwd: raiz });
} catch {
  console.error(`No escribo en ${salida}: git no ignora esa ruta y los modelos no pueden acabar en el repo.`);
  process.exit(1);
}

const REPLICAS = {
  m4: 'm4-3d/salida/m4.glb',
  'm4-canon': 'm4-3d/canon-solo/salida/canon.glb',
  'akm-cuerpo': 'ak-modular/glb/cuerpo.glb',
  hicapa: 'hicapa-3d/salida/hicapa.glb',
  glock: 'glock-3d/salida/glock.glb',
};
const CARPETAS = ['acc-3d', 'fabrica/miras', 'fabrica/muebles-ar', 'fabrica/boca', 'fabrica/varios'];
const leeJson = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null);

/** Cabecera JSON de un GLB: nombre, sujeciones y anclajes, sin tocar la geometría. */
function ficha(archivo, dato = {}) {
  const b = readFileSync(archivo);
  const { nodes = [], asset } = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  const id = path.basename(archivo, '.glb');
  const de = (prefijo) => nodes.filter((n) => n.name?.startsWith(prefijo));
  const montajes = de('montaje.').map((n) => n.name.slice(8));
  if (typeof dato.montaje === 'string') montajes.push(dato.montaje.replace('montaje.', ''));
  return {
    id,
    titulo:
      dato.nombre ?? dato.titulo ?? nodes.find((n) => n.extras?.titulo)?.extras.titulo ?? asset?.extras?.nombre ?? id,
    montajes,
    sockets: Object.fromEntries(de('socket.').map((n) => [n.name.slice(7), n.translation ?? [0, 0, 0]])),
    tipo: dato.familia ?? dato.tipo ?? dato.ranura ?? dato.categoria,
    usos: dato.usos,
    enReplica: Array.isArray(dato.anclaje_mm),
    sujecion: dato.montaje_delantero,
    arandela: nodes.some((n) => n.name === 'arandela') || undefined,
    hasta: dato.caja_mm && dato.montaje_delantero ? dato.caja_mm[1][0] / 1000 : undefined,
  };
}

const modulo = async (entrada, formato) => {
  const r = await build({
    configFile: false,
    logLevel: 'warn',
    root: aqui,
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false,
      target: 'es2023',
      assetsInlineLimit: 1e8,
      lib: { entry: path.join(aqui, entrada), formats: [formato], name: 'banco3d', fileName: 'x', cssFileName: 'x' },
    },
  });
  return (Array.isArray(r) ? r : [r]).flatMap((x) => x.output);
};
const [reglas] = await modulo('catalogo.ts', 'es');
const { grupoDe, SOPORTES } = await import(
  `data:text/javascript;base64,${Buffer.from(reglas.code).toString('base64')}`
);

const modelos = new Map();
for (const [id, ruta] of Object.entries(REPLICAS)) {
  const f = path.join(raiz, ruta);
  if (existsSync(f)) modelos.set(id, f);
}
const fichas = [];
const fuera = [];
const anota = (x, archivo) => {
  if (!grupoDe(x) && !SOPORTES.includes(x.id)) return fuera.push(x.id);
  fichas.push(x);
  modelos.set(x.id, archivo);
};
for (const c of CARPETAS) {
  const carpeta = path.join(raiz, c, 'glb');
  if (!existsSync(carpeta)) continue;
  const catalogo = leeJson(path.join(raiz, c, 'catalogo.json')) ?? [];
  const datos = new Map((Array.isArray(catalogo) ? catalogo : catalogo.variantes).map((d) => [d.id, d]));
  for (const f of readdirSync(carpeta).filter((x) => x.endsWith('.glb'))) {
    const archivo = path.join(carpeta, f);
    anota(ficha(archivo, datos.get(path.basename(f, '.glb'))), archivo);
  }
}
// La AK modular lleva su propio índice; sus nombres se repiten con otros («mira-alza»), así que aquí van con prefijo.
const modular = leeJson(path.join(raiz, 'ak-modular/modulos.json'));
for (const [id, v] of Object.entries(modular?.variantes ?? {})) {
  const archivo = path.join(raiz, 'ak-modular', v.glb);
  if (!existsSync(archivo)) continue;
  const x = ficha(archivo, { nombre: v.nombre, familia: `${v.ranura}_ak`, usos: ['ak'] });
  anota({ ...x, id: `akm-${id}` }, archivo);
}

const partes = await modulo('main.ts', 'iife');
const js = partes.find((p) => p.type === 'chunk').code.replaceAll('</script', '<\\/script');
const css = partes
  .filter((p) => p.type === 'asset' && p.fileName.endsWith('.css'))
  .map((p) => p.source)
  .join('\n');
const datos = JSON.stringify(fichas).replaceAll('<', '\\u003c');
const ids = JSON.stringify([...modelos.keys()]);
const plantilla = readFileSync(path.join(aqui, 'plantilla.html'), 'utf8');
const html = plantilla
  .replace('/*css*/', () => css)
  .replace(
    '<!--datos-->',
    () =>
      `<script type="application/json" id="fichas">${datos}</script>\n<script type="application/json" id="modelos">${ids}</script>`,
  )
  .replace('/*js*/', () => js);
// La carpeta de modelos es solo de este script: se rehace entera para que no queden piezas retiradas.
const junto = path.join(path.dirname(salida), 'banco-3d.modelos');
rmSync(junto, { recursive: true, force: true });
mkdirSync(junto, { recursive: true });
let peso = 0;
for (const [id, f] of modelos) {
  const texto = `(self.b3m??={})[${JSON.stringify(id)}]="${readFileSync(f).toString('base64')}";`;
  peso += texto.length;
  writeFileSync(path.join(junto, `${id}.js`), texto);
}
writeFileSync(salida, html);
console.log(
  `${salida} · ${(html.length / 1e6).toFixed(1)} MB + ${modelos.size} modelos aparte (${(peso / 1e6).toFixed(0)} MB)`,
);
console.log(`Sin ofrecer (${fuera.length}): ${fuera.join(', ')}`);
