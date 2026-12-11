// Versión web de las réplicas ilustrativas: engancha las texturas horneadas (WebP), comprime con Meshopt,
// valida (gltf-validator), prueba la carga con GLTFLoader de three.js y actualiza el manifiesto.
//
//   node apps/pipeline/web/optimizar_replicas.mjs --herramientas <dir> [--solo <slug>]
//
// `<dir>` es una carpeta fuera del repo con estas versiones fijadas instaladas con pnpm (publicadas hace más de
// 3 días; no son dependencias del monorepo para no tocar el lockfile):
//   @gltf-transform/core, /extensions, /functions 4.5.1 · meshoptimizer 1.2.0 · gltf-validator 2.0.0-dev.3.10 ·
//   three 0.186.1 (la del catálogo de pnpm)
// Entrada: assets-src/web/replicas/<slug>/_build/ (lo deja apps/pipeline/blender/replicas_web.py).
// Salida: assets-src/web/replicas/<slug>/<slug>.glb (LOD0), <slug>-lod1.glb y _build/check-*.glb (sin Meshopt,
// para medir el IoU en Blender). Nada se sube a ningún sitio.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const MANIFIESTO = join(RAIZ, 'catalogo', 'replicas-web-assets.json');

function argumento(nombre) {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const herramientas = argumento('herramientas');
if (!herramientas) throw new Error('Falta --herramientas <carpeta con las dependencias fijadas>');
const requerir = createRequire(join(resolve(herramientas), 'package.json'));
const cargar = (id) => import(pathToFileURL(requerir.resolve(id)).href);

const { NodeIO } = await cargar('@gltf-transform/core');
const { ALL_EXTENSIONS, EXTTextureWebP } = await cargar('@gltf-transform/extensions');
const { dedup, prune, meshopt } = await cargar('@gltf-transform/functions');
const { MeshoptEncoder, MeshoptDecoder } = await cargar('meshoptimizer');
const validador = (await cargar('gltf-validator')).default;

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** Ancho y alto de un WebP (cabeceras VP8X, VP8L o VP8). */
function medidasWebp(b) {
  const tipo = b.toString('ascii', 12, 16);
  if (tipo === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (tipo === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
  }
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

const VISTAS_2D = [
  ['lateral', 'lado izquierdo, boca a la izquierda (cámara en +Y de Blender)'],
  ['tres-cuartos', 'tres cuartos del registro de réplicas ilustrativas'],
  ['frontal', 'desde la boca'],
];

function vistas2d(slug, dir) {
  return VISTAS_2D.filter(([v]) => existsSync(join(dir, `${v}.webp`))).map(([v, descripcion]) => {
    const b = readFileSync(join(dir, `${v}.webp`));
    const [ancho, alto] = medidasWebp(b);
    return {
      vista: v,
      descripcion,
      archivo: `assets-src/web/replicas/${slug}/${v}.webp`,
      sha256: sha256(b),
      bytes: b.byteLength,
      ancho_px: ancho,
      alto_px: alto,
      fondo: 'transparente',
    };
  });
}

async function construirGlb(dirBuild, lod, replica) {
  const sufijo = lod === 'lod1' ? '-lod1' : '';
  const doc = await io.read(join(dirBuild, `${lod}.glb`));
  const raiz = doc.getRoot();
  const tex = {};
  for (const mapa of ['color', 'orm', 'normal']) {
    const bytes = readFileSync(join(dirBuild, `${mapa}${sufijo}.webp`));
    tex[mapa] = doc.createTexture(mapa).setImage(new Uint8Array(bytes)).setMimeType('image/webp');
  }
  for (const m of raiz.listMaterials()) {
    m.setBaseColorFactor([1, 1, 1, 1])
      .setBaseColorTexture(tex.color)
      .setMetallicFactor(1)
      .setRoughnessFactor(1)
      .setMetallicRoughnessTexture(tex.orm)
      .setNormalTexture(tex.normal)
      .setNormalScale(1);
  }
  const asset = raiz.getAsset();
  asset.generator = 'Taller6mm apps/pipeline (Blender + gltf-transform)';
  asset.copyright = replica.atribucion;
  asset.extras = {
    slug: replica.slug,
    nivel: replica.nivel,
    etiqueta: replica.etiqueta_fidelidad,
    license_status: replica.license_status,
    publishable: replica.publishable,
    aviso: replica.aviso,
    lod,
  };
  doc.createExtension(EXTTextureWebP).setRequired(true);
  await doc.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  return doc;
}

function validar(bytes) {
  return validador.validateBytes(new Uint8Array(bytes), { maxIssues: 200 }).then((r) => ({
    errores: r.issues.numErrors,
    avisos: r.issues.numWarnings,
    infos: r.issues.numInfos,
    mensajes: [
      ...new Set(r.issues.messages.filter((m) => m.severity <= 1).map((m) => `${m.code}: ${m.message}`)),
    ].slice(0, 8),
  }));
}

// three.js en Node: sin DOM. Las imágenes se sustituyen por un mapa de bits falso (solo se comprueba que el
// cargador resuelve la escena, descomprime Meshopt y engancha las texturas WebP a los materiales).
async function probarThree(bytes) {
  globalThis.self ??= globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
  globalThis.Image = class {
    set src(_v) {
      this.height = 1;
      queueMicrotask(() => this.onload?.());
    }
  };
  globalThis.document ??= { createElementNS: () => new globalThis.Image() };
  const { GLTFLoader } = await cargar('three/examples/jsm/loaders/GLTFLoader.js');
  const { MeshoptDecoder: Decoder3 } = await cargar('three/examples/jsm/libs/meshopt_decoder.module.js');
  const avisos = [];
  const avisoOriginal = console.warn;
  console.warn = (...a) => avisos.push(a.join(' '));
  try {
    const cargador = new GLTFLoader().setMeshoptDecoder(Decoder3);
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const gltf = await cargador.parseAsync(ab, '');
    let mallas = 0;
    let triangulos = 0;
    const mats = new Set();
    let conMapas = 0;
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      mallas++;
      const g = o.geometry;
      triangulos += (g.index ? g.index.count : g.attributes.position.count) / 3;
      for (const m of [o.material].flat()) {
        mats.add(m.name);
        if (m.map && m.normalMap && m.roughnessMap && m.metalnessMap) conMapas++;
      }
    });
    gltf.scene.updateMatrixWorld(true);
    const { Box3 } = await cargar('three/src/math/Box3.js');
    const caja = new Box3().setFromObject(gltf.scene);
    const tam = caja.max.clone().sub(caja.min);
    return {
      ok: mallas > 0 && conMapas === mallas,
      mallas,
      triangulos,
      materiales: [...mats].sort(),
      caja_m: [tam.x, tam.y, tam.z].map((v) => Number(v.toFixed(5))),
      avisos,
    };
  } catch (e) {
    return { ok: false, error: String(e), avisos };
  } finally {
    console.warn = avisoOriginal;
  }
}

const manifiesto = JSON.parse(readFileSync(MANIFIESTO, 'utf8'));
const solo = argumento('solo');
for (const replica of manifiesto.replicas) {
  if (solo && replica.slug !== solo) continue;
  const dir = join(RAIZ, 'assets-src', 'web', 'replicas', replica.slug);
  const dirBuild = join(dir, '_build');
  if (!existsSync(join(dirBuild, 'lod0.glb'))) {
    console.log(replica.slug, 'sin _build/lod0.glb: se salta');
    continue;
  }
  const blender = JSON.parse(readFileSync(join(dirBuild, 'informe-blender.json'), 'utf8'));
  const web = { ...(replica.web ?? {}) };
  for (const lod of ['lod0', 'lod1']) {
    const doc = await construirGlb(dirBuild, lod, replica);
    const nombre = lod === 'lod0' ? `${replica.slug}.glb` : `${replica.slug}-lod1.glb`;
    const bytes = await io.writeBinary(doc);
    writeFileSync(join(dir, nombre), bytes);
    // copia sin Meshopt (mismas posiciones cuantizadas) para medir el IoU en Blender, que no lee Meshopt
    const copia = await io.readBinary(bytes);
    for (const ext of copia.getRoot().listExtensionsUsed()) {
      if (ext.extensionName === 'EXT_meshopt_compression') ext.dispose();
    }
    writeFileSync(join(dirBuild, `check-${lod}.glb`), await io.writeBinary(copia));
    const validacion = await validar(bytes);
    const three = await probarThree(bytes);
    const texturas = Object.fromEntries(
      ['color', 'orm', 'normal'].map((m) => [
        m,
        statSync(join(dirBuild, `${m}${lod === 'lod1' ? '-lod1' : ''}.webp`)).size,
      ]),
    );
    web[lod] = {
      archivo: `assets-src/web/replicas/${replica.slug}/${nombre}`,
      sha256: sha256(bytes),
      bytes: bytes.byteLength,
      triangulos: blender[`triangulos_${lod}`],
      textura_lado_px: lod === 'lod0' ? blender.texturas.lado_px : blender.texturas.lado_px / 2,
      bytes_texturas: texturas,
      iou_silueta_blender: blender[`iou_${lod}_blender`],
      gltf_validator: validacion,
      three_gltfloader: {
        ok: three.ok,
        mallas: three.mallas,
        triangulos: three.triangulos,
        caja_m: three.caja_m,
        avisos: three.avisos?.length ?? 0,
        error: three.error ?? null,
      },
    };
    // IoU del archivo final (posiciones cuantizadas) reimportado en Blender por `replicas_web.py --modo comprobar`
    const comprobado = join(dirBuild, `comprobar-check-${lod}.json`);
    if (existsSync(comprobado)) {
      const c = JSON.parse(readFileSync(comprobado, 'utf8'));
      web[lod].blender_reimportado = { errores: c.errores_importar, iou_silueta: c.iou, caja_m: c.caja_m };
    }
    console.log(
      replica.slug,
      lod,
      `${(bytes.byteLength / 1024).toFixed(0)} KB`,
      `validador: ${validacion.errores} errores, ${validacion.avisos} avisos`,
      `three: ${three.ok ? 'ok' : 'FALLA'}`,
      three.error ?? '',
      validacion.mensajes.join(' | '),
    );
  }
  replica.web = web;
  replica.vistas_2d = vistas2d(replica.slug, dir);
}
writeFileSync(MANIFIESTO, `${JSON.stringify(manifiesto, null, 2)}\n`);
