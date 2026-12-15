#!/usr/bin/env node
// Prepara los modelos 3D y vistas 2D de las réplicas de las fichas (MVP, solo preview). Sin red salvo `local`
// (que escribe en el R2 SIMULADO de wrangler) y sin ejecutar nada remoto: `r2` solo IMPRIME los comandos.
//   node scripts/replicas/replicas.mjs manifiesto   regenera src/components/replicas/replicas-web.json desde catalogo/
//   node scripts/replicas/replicas.mjs local        sube los binarios al R2 local (taller6mm-vistas-local) para dev y e2e
//   node scripts/replicas/replicas.mjs node [--datos dir]   copia los binarios a <dir>/objetos/ (servidor Node; por defecto .datos/web)
//   node scripts/replicas/replicas.mjs r2 [--bucket b]   IMPRIME los comandos de subida (preview por defecto), con --remote
// Los binarios (GLB y WebP) viven en assets-src/web/replicas/<slug>/ (ignorados por git, nunca en el repo).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ReplicaWebAssetsManifestSchema } from '@taller6mm/domain';
import { almacenObjetosEnFicheros, volcarObjetos } from '../../../../packages/platform/src/node/index.ts';

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const raiz = path.resolve(webDir, '..', '..');
export const SALIDA = path.join(webDir, 'src', 'components', 'replicas', 'replicas-web.json');
const MANIFIESTO = path.join(raiz, 'catalogo', 'replicas-web-assets.json');
const CACHE_INMUTABLE = 'public, max-age=31536000, immutable';
const BUCKET_PREVIEW = 'taller6mm-vistas-preview';
const BUCKET_LOCAL = 'taller6mm-vistas-local';
const BUCKET_PRODUCCION = 'taller6mm-vistas';
/** Nombre de archivo seguro para una línea de shell: sin `..`, comillas, espacios ni separadores. */
const ARCHIVO_SEGURO = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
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
      forma: r.forma,
      lod0: archivo(r.web.lod0),
      lod1: archivo(r.web.lod1),
      vistas: { lateral: vista('lateral'), 'tres-cuartos': vista('tres-cuartos'), frontal: vista('frontal') },
    };
  }
  return { esquema: 1, replicas };
}

/** Lee y valida el manifiesto con el esquema Zod del dominio (estado de publicación, revisión humana, atribución…). */
const leerManifiesto = () => ReplicaWebAssetsManifestSchema.parse(JSON.parse(readFileSync(MANIFIESTO, 'utf8')));

/**
 * Estados que se pueden subir a cada bucket. `interno` no se sube nunca; el bucket de producción solo admite `publico`
 * (que el esquema ya liga a `publishable` y a la revisión humana); cualquier otro bucket nuevo se trata como producción.
 */
export function estadosPermitidos(bucket) {
  if (bucket === BUCKET_LOCAL || bucket.endsWith('-preview')) return ['preview', 'publico'];
  return ['publico'];
}

/** Archivos del manifiesto con su ruta en disco, su clave en R2 y su tipo. */
export function archivos(manifiesto, estados = ['preview', 'publico']) {
  const out = [];
  for (const r of manifiesto.replicas) {
    if (r.estado_publicacion === 'interno' || !estados.includes(r.estado_publicacion)) continue;
    for (const a of [r.web.lod0, r.web.lod1, ...r.vistas_2d]) {
      const nombre = path.basename(a.archivo);
      if (nombre.includes('..') || !ARCHIVO_SEGURO.test(nombre))
        throw new Error(`Nombre de archivo no seguro: ${nombre}`);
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

async function main() {
  const [cmd, ...resto] = process.argv.slice(2);
  const manifiesto = leerManifiesto();
  if (cmd === 'manifiesto') {
    writeFileSync(SALIDA, `${JSON.stringify(derivar(manifiesto), null, 2)}\n`);
    console.log(`Escrito ${path.relative(raiz, SALIDA)}`);
    return;
  }
  if (cmd === 'local') {
    const lista = archivos(manifiesto, estadosPermitidos(BUCKET_LOCAL));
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
  if (cmd === 'node') {
    // Servidor Node (ADR-0013): el almacén de objetos es una carpeta con las MISMAS claves y la misma lista de estados que
    // el R2 local; el servidor aplica además su lista blanca por entorno al servirlos.
    const i = resto.indexOf('--datos');
    const datos = path.resolve(i >= 0 ? (resto[i + 1] ?? '') : path.join(raiz, '.datos', 'web'));
    const lista = archivos(manifiesto, estadosPermitidos(BUCKET_LOCAL));
    comprobarBinarios(lista);
    const r = await volcarObjetos(
      almacenObjetosEnFicheros(path.join(datos, 'objetos')),
      lista.map((a) => ({ clave: a.clave, origen: a.disco, sha256: a.sha256 })),
    );
    console.log(
      `✔ réplicas: ${r.copiados} objetos copiados y ${r.sinCambios} sin cambios en ${path.relative(raiz, path.join(datos, 'objetos'))}`,
    );
    return;
  }
  if (cmd === 'r2') {
    const i = resto.indexOf('--bucket');
    const bucket = i >= 0 ? (resto[i + 1] ?? '') : BUCKET_PREVIEW;
    if (!/^[a-z0-9][a-z0-9-]{2,62}$/.test(bucket)) throw new Error(`Nombre de bucket no válido: ${bucket}`);
    if (bucket === BUCKET_PRODUCCION || !bucket.endsWith('-preview'))
      console.error(`# AVISO: ${bucket} cuenta como producción: solo se listan las réplicas en estado «publico».`);
    const lista = archivos(manifiesto, estadosPermitidos(bucket));
    if (lista.length === 0)
      throw new Error(`Nada que subir a ${bucket}: ninguna réplica tiene un estado admitido allí.`);
    comprobarBinarios(lista);
    console.log(
      `# Subida de ${lista.length} objetos de réplicas al bucket ${bucket} (ejecútalo tú, con tu sesión de wrangler).`,
    );
    console.log(
      '# Desde apps/web. Objetos inmutables: la clave lleva el hash del contenido. Nunca se listan las «interno»; a producción solo irían las «publico».',
    );
    for (const a of lista) {
      const rel = path.relative(webDir, a.disco).split(path.sep).join('/');
      console.log(
        `pnpm exec wrangler r2 object put ${bucket}/${a.clave} --file "${rel}" --content-type ${a.tipo} --cache-control "${CACHE_INMUTABLE}" --remote`,
      );
    }
    return;
  }
  throw new Error('Orden desconocida. Usa: manifiesto | local | node | r2');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(`✘ ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
