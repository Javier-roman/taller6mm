#!/usr/bin/env node
// Prepara los modelos 3D y vistas 2D de las réplicas de las fichas (MVP, solo preview). Sin red salvo `local`
// (que escribe en el R2 SIMULADO de wrangler) y sin ejecutar nada remoto: `r2` solo IMPRIME los comandos.
//   node scripts/replicas/replicas.mjs manifiesto   regenera src/components/replicas/replicas-web.json desde catalogo/
//   node scripts/replicas/replicas.mjs local        sube los binarios al R2 local (taller6mm-vistas-local) para dev y e2e
//   node scripts/replicas/replicas.mjs r2 [--bucket b]   IMPRIME los comandos de subida (preview por defecto), con --remote
// Los binarios (GLB y WebP) viven en assets-src/web/replicas/<slug>/ (ignorados por git, nunca en el repo).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const raiz = path.resolve(webDir, '..', '..');
export const SALIDA = path.join(webDir, 'src', 'components', 'replicas', 'replicas-web.json');
const MANIFIESTO = path.join(raiz, 'catalogo', 'replicas-web-assets.json');
const CACHE_INMUTABLE = 'public, max-age=31536000, immutable';
const BUCKET_PREVIEW = 'taller6mm-vistas-preview';
const BUCKET_LOCAL = 'taller6mm-vistas-local';
const TIPOS = { '.glb': 'model/gltf-binary', '.webp': 'image/webp' };

/** Datos mínimos para el Worker y las islas: sin procedencia, motivos ni ramas (solo slug, estado y archivos con hash). */
export function derivar(manifiesto) {
  const sha12 = (s) => s.slice(0, 12);
  const archivo = (a) => ({ archivo: path.basename(a.archivo), sha12: sha12(a.sha256), bytes: a.bytes });
  const replicas = {};
  for (const r of [...manifiesto.replicas].sort((a, b) => a.slug.localeCompare(b.slug))) {
    const vista = (nombre) => {
      const v = r.vistas_2d.find((x) => x.vista === nombre);
      if (!v) throw new Error(`${r.slug}: falta la vista ${nombre}`);
      return { ...archivo(v), ancho: v.ancho_px, alto: v.alto_px };
    };
    replicas[r.slug] = {
      estado: r.estado_publicacion,
      lod0: archivo(r.web.lod0),
      lod1: archivo(r.web.lod1),
      vistas: { lateral: vista('lateral'), 'tres-cuartos': vista('tres-cuartos'), frontal: vista('frontal') },
    };
  }
  return { esquema: 1, replicas };
}

const leerManifiesto = () => JSON.parse(readFileSync(MANIFIESTO, 'utf8'));

/** Archivos del manifiesto con su ruta en disco, su clave en R2 y su tipo. */
export function archivos(manifiesto) {
  const out = [];
  for (const r of manifiesto.replicas) {
    for (const a of [r.web.lod0, r.web.lod1, ...r.vistas_2d]) {
      out.push({
        slug: r.slug,
        disco: path.join(raiz, a.archivo),
        sha256: a.sha256,
        clave: `replicas/${a.sha256.slice(0, 12)}/${r.slug}/${path.basename(a.archivo)}`,
        tipo: TIPOS[path.extname(a.archivo)],
      });
    }
  }
  return out;
}

function comprobarBinarios(lista) {
  const faltan = lista.filter((a) => !existsSync(a.disco));
  if (faltan.length) throw new Error(`Faltan binarios: ${faltan.map((a) => path.relative(raiz, a.disco)).join(', ')}`);
  for (const a of lista) {
    const real = createHash('sha256').update(readFileSync(a.disco)).digest('hex');
    if (real !== a.sha256) throw new Error(`${path.relative(raiz, a.disco)} no coincide con el manifiesto (sha256).`);
  }
}

function wranglerBin() {
  return path.join(webDir, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
}

function main() {
  const [cmd, ...resto] = process.argv.slice(2);
  const manifiesto = leerManifiesto();
  if (cmd === 'manifiesto') {
    writeFileSync(SALIDA, `${JSON.stringify(derivar(manifiesto), null, 2)}\n`);
    console.log(`Escrito ${path.relative(raiz, SALIDA)}`);
    return;
  }
  const lista = archivos(manifiesto);
  if (cmd === 'local') {
    comprobarBinarios(lista);
    const persist = path.join(raiz, '.wrangler', 'state');
    for (const a of lista) {
      const r = spawnSync(
        process.execPath,
        [
          wranglerBin(),
          'r2',
          'object',
          'put',
          `${BUCKET_LOCAL}/${a.clave}`,
          '--file',
          a.disco,
          '--content-type',
          a.tipo,
          '--local',
          '--persist-to',
          persist,
        ],
        {
          cwd: webDir,
          stdio: ['ignore', 'ignore', 'inherit'],
          env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
        },
      );
      if (r.status !== 0) throw new Error(`Falló la subida local de ${a.clave}`);
    }
    console.log(
      `✔ ${lista.length} objetos en el R2 local (${BUCKET_LOCAL}); persistencia en ${path.relative(raiz, persist)}`,
    );
    return;
  }
  if (cmd === 'r2') {
    const i = resto.indexOf('--bucket');
    const bucket = i >= 0 ? (resto[i + 1] ?? '') : BUCKET_PREVIEW;
    if (!/^[a-z0-9][a-z0-9-]{2,62}$/.test(bucket)) throw new Error(`Nombre de bucket no válido: ${bucket}`);
    comprobarBinarios(lista);
    console.log(
      `# Subida de ${lista.length} objetos de réplicas al bucket ${bucket} (ejecútalo tú, con tu sesión de wrangler).`,
    );
    console.log(
      '# Desde apps/web. Objetos inmutables: la clave lleva el hash del contenido. Solo estado «preview»; no se sube a producción.',
    );
    for (const a of lista) {
      const rel = path.relative(webDir, a.disco).split(path.sep).join('/');
      console.log(
        `pnpm exec wrangler r2 object put ${bucket}/${a.clave} --file "${rel}" --content-type ${a.tipo} --cache-control "${CACHE_INMUTABLE}" --remote`,
      );
    }
    return;
  }
  throw new Error('Orden desconocida. Usa: manifiesto | local | r2');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
