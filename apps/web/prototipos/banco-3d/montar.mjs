#!/usr/bin/env node
// Prototipo LOCAL del Banco sobre las réplicas 3D propias: un solo HTML que se abre con doble clic.
// Uso: node apps/web/prototipos/banco-3d/montar.mjs <carpeta-de-modelos> [salida.html]
// Los modelos no tienen revisión de fidelidad ni de licencias: no se suben al repo, al CI ni a ninguna web. Por eso el script se
// niega a escribir en un sitio que git no ignore, y nada de `src/` importa esta carpeta.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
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

const REPLICAS = { m4: 'm4-3d', ak: 'ak-3d', hicapa: 'hicapa-3d', glock: 'glock-3d' };
const CARPETAS = [
  'acc-3d/glb',
  'fabrica/miras/glb',
  'fabrica/muebles-ar/glb',
  'fabrica/boca/glb',
  'fabrica/varios/glb',
];

/** Cabecera JSON de un GLB: nombre, sujeciones y anclajes, sin tocar la geometría. */
function ficha(archivo) {
  const b = readFileSync(archivo);
  const { nodes = [], asset } = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  const id = path.basename(archivo, '.glb');
  const de = (prefijo) => nodes.filter((n) => n.name?.startsWith(prefijo));
  const info = path.join(path.dirname(archivo), '../info', `${id}.json`);
  const extra = existsSync(info) ? JSON.parse(readFileSync(info, 'utf8')) : {};
  const montajes = de('montaje.').map((n) => n.name.slice(8));
  if (typeof extra.montaje === 'string') montajes.push(extra.montaje);
  return {
    id,
    titulo: nodes.find((n) => n.extras?.titulo)?.extras.titulo ?? extra.nombre ?? asset?.extras?.nombre ?? id,
    montajes,
    sockets: Object.fromEntries(de('socket.').map((n) => [n.name.slice(7), n.translation ?? [0, 0, 0]])),
    enReplica: Array.isArray(extra.anclaje_mm),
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
for (const [id, carpeta] of Object.entries(REPLICAS)) {
  const f = path.join(raiz, carpeta, 'salida', `${id}.glb`);
  if (existsSync(f)) modelos.set(id, f);
}
const fichas = [];
const fuera = [];
for (const c of CARPETAS) {
  const carpeta = path.join(raiz, c);
  if (!existsSync(carpeta)) continue;
  for (const f of readdirSync(carpeta).filter((x) => x.endsWith('.glb'))) {
    const x = ficha(path.join(carpeta, f));
    if (!grupoDe(x.id) && !SOPORTES.includes(x.id)) fuera.push(x.id);
    else {
      fichas.push(x);
      modelos.set(x.id, path.join(carpeta, f));
    }
  }
}

const partes = await modulo('main.ts', 'iife');
const js = partes.find((p) => p.type === 'chunk').code.replaceAll('</script', '<\\/script');
const css = partes
  .filter((p) => p.type === 'asset' && p.fileName.endsWith('.css'))
  .map((p) => p.source)
  .join('\n');
const datos = JSON.stringify(fichas).replaceAll('<', '\\u003c');
const incrustados = [...modelos].map(
  ([id, f]) => `<script type="text/plain" data-glb="${id}">${readFileSync(f).toString('base64')}</script>`,
);
const plantilla = readFileSync(path.join(aqui, 'plantilla.html'), 'utf8');
const html = plantilla
  .replace('/*css*/', () => css)
  .replace(
    '<!--datos-->',
    () => `<script type="application/json" id="fichas">${datos}</script>\n${incrustados.join('\n')}`,
  )
  .replace('/*js*/', () => js);
mkdirSync(path.dirname(salida), { recursive: true });
writeFileSync(salida, html);
console.log(`${salida} · ${(html.length / 1e6).toFixed(1)} MB · ${modelos.size} modelos`);
console.log(`Sin ofrecer (${fuera.length}): ${fuera.join(', ')}`);
