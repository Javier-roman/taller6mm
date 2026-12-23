// Vista 3D del Banco (chunk perezoso): el mismo banco, las mismas piezas y la misma cámara de partida que la escena 2D, pero en
// volumen. Aquí TODO es 3D: el tapete es un plano con el fondo horneado proyectado desde la cámara inicial (render propio), y
// la réplica y las piezas son mallas con luz y sombra en vivo. Nunca se mezclan láminas 2D y volúmenes (ADR-0009).
// Dibuja bajo demanda: sin gestos ni animación no hay fotogramas.
import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  Color,
  Group,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  Scene,
  ShaderMaterial,
  ShadowMaterial,
  SpotLight,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Punto } from './geometria';
import { urlFondo } from './laminas';

export interface Vista3d {
  /** Piezas puestas y piezas sueltas (centro sobre la lámina, en fracciones). */
  pon(puestas: readonly string[], sueltas: readonly { slug: string; malla: string; en: Punto }[], plena: boolean): void;
  /** Con una ranura abierta la cámara vuelve a su sitio, para que los rótulos coincidan con las piezas. */
  fijaCamara(fija: boolean): void;
  /** Dónde cae el ancla de una ranura en la lámina ahora mismo. */
  ancla(ranura: string): Punto | null;
  alMover(f: () => void): void;
  /** La cámara ya no está donde se horneó la escena: los rótulos fijos dejarían de coincidir. */
  movida(): boolean;
  /** Dónde alumbra el flexo (fracciones de la lámina): el mismo haz que en 2D. */
  foco(p: Punto): void;
}

// Cámara del horneado (apps/pipeline/blender/banco_entorno/escena.py): metros, z hacia arriba.
const DISTANCIA = 1.3;
const INCLINACION = (13 * Math.PI) / 180;
const ANCHO = 1.1;
const SOBRA = { x: 0.2, y: 0.1 };
const PROPORCION = 1.6;

type Receta = { color: number; metal: number; aspereza: number; barniz?: number; grano?: number; hueco?: number };
// Los mismos acabados que los materiales procedurales de Cycles (color lineal en hexadecimal sRGB aproximado).
const RECETAS: Record<string, Receta> = {
  anodizado: { color: 0x1d1f21, metal: 0.55, aspereza: 0.5, grano: 1 },
  anodizado2: { color: 0x313336, metal: 0.72, aspereza: 0.42, grano: 0.6 },
  pavon: { color: 0x2f3134, metal: 0.8, aspereza: 0.36, grano: 0.4 },
  // `hueco`: brillo mínimo dentro de un hueco. El cerrojo pulido se ve por la ventana aunque su oclusión sea casi total.
  acero: { color: 0xa09e9a, metal: 1, aspereza: 0.28, grano: 0.3, hueco: 0.55 },
  laton: { color: 0xc6a36c, metal: 1, aspereza: 0.32 },
  polimero: { color: 0x0f1113, metal: 0, aspereza: 0.56, grano: 1.6 },
  'polimero-grip': { color: 0x0f1113, metal: 0, aspereza: 0.66, grano: 2.6 },
  tierra: { color: 0x5a4d3b, metal: 0, aspereza: 0.62, grano: 1.6 },
  'tierra-grip': { color: 0x564937, metal: 0, aspereza: 0.7, grano: 2.6 },
  goma: { color: 0x131314, metal: 0, aspereza: 0.82, grano: 2 },
  negro: { color: 0x050505, metal: 0, aspereza: 0.9 },
  'lente-ambar': { color: 0x2a1206, metal: 0.4, aspereza: 0.06, barniz: 1 },
  'lente-verde': { color: 0x07201a, metal: 0.4, aspereza: 0.06, barniz: 1 },
  carton: { color: 0x80633f, metal: 0, aspereza: 0.85, grano: 2 },
  cinta: { color: 0x886b46, metal: 0, aspereza: 0.35 },
  etiqueta: { color: 0xaeaaa1, metal: 0, aspereza: 0.7 },
  bola: { color: 0xdcdcd7, metal: 0, aspereza: 0.24 },
  mango: { color: 0xa2522f, metal: 0, aspereza: 0.36 },
  mango2: { color: 0x303336, metal: 0, aspereza: 0.42 },
};

/** Grano fino sin texturas ni UV: ruido en el espacio de la pieza que mueve la aspereza y, un poco, la normal. */
function material(nombre: string): Material {
  const r = RECETAS[nombre] ?? { color: 0x26282a, metal: 0.3, aspereza: 0.55 };
  const m = new MeshPhysicalMaterial({
    color: r.color,
    metalness: r.metal,
    roughness: r.aspereza,
    vertexColors: true,
    clearcoat: r.barniz ?? 0,
    clearcoatRoughness: 0.05,
    // El plástico mate apenas devuelve el techo: sin esto, el cargador se ve gris y de juguete.
    specularIntensity: r.metal === 0 ? 0.45 : 1,
  });
  m.name = nombre;
  const grano = (r.grano ?? 0).toFixed(2);
  const hueco = (r.hueco ?? 0).toFixed(2);
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSitio;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSitio = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vSitio;
float azar(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ruido(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(azar(i), azar(i + vec3(1,0,0)), f.x), mix(azar(i + vec3(0,1,0)), azar(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(azar(i + vec3(0,0,1)), azar(i + vec3(1,0,1)), f.x), mix(azar(i + vec3(0,1,1)), azar(i + vec3(1,1,1)), f.x), f.y), f.z);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `diffuseColor.rgb *= mix(vec3(${hueco}), vec3(1.0), pow(vColor.rgb, vec3(0.7)));`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor + (ruido(vSitio * 90.0) - 0.5) * 0.14 * step(0.01, ${grano}), 0.04, 1.0);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
vec3 g = vec3(ruido(vSitio * 1700.0), ruido(vSitio * 1700.0 + 31.0), ruido(vSitio * 1700.0 + 67.0)) - 0.5;
normal = normalize(normal + g * 0.055 * ${grano} * smoothstep(0.0012, 0.0003, fwidth(vSitio.x) + fwidth(vSitio.y)));`,
      );
  };
  m.customProgramCacheKey = () => `banco-${grano}-${hueco}`;
  return m;
}

async function malla(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error('modelo 3D no disponible');
  const datos = new Uint8Array(await r.arrayBuffer());
  // Algún servidor puede haberlo descomprimido ya por el camino: se mira la firma, no la cabecera.
  if (datos[0] !== 0x1f || datos[1] !== 0x8b) return datos.buffer as ArrayBuffer;
  return new Response(new Blob([datos]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

async function fondo(luz: 'penumbra' | 'plena'): Promise<Texture> {
  const img = new Image();
  img.src = urlFondo(luz, true);
  await img.decode();
  const t = new Texture(img);
  t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Tubos y flexo como reflejos: el mismo reparto de luces que en Cycles, en un entorno diminuto que solo ven los metales. */
function entornoDeLuces(): Scene {
  const s = new Scene();
  const panel = (x: number, y: number, z: number, w: number, h: number, c: number, i: number) => {
    const m = new Mesh(
      new PlaneGeometry(w, h),
      new MeshBasicMaterial({ color: new Color(c).multiplyScalar(i), side: 2 }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  s.background = new Color(0x131a21);
  // Techo blando: lo que ven los metales pulidos cuando se miran desde arriba.
  panel(-0.4, -0.2, 5, 2.6, 2.2, 0xdfeaf5, 2.2);
  panel(0.3, 1.9, 4.6, 5.2, 0.34, 0xbfdcff, 26);
  panel(1.0, -1.7, 4.1, 4, 0.3, 0xbfdcff, 14);
  panel(3.2, 1.4, 1.2, 1.6, 0.9, 0xbfdcff, 9);
  panel(0, 3.4, 1.4, 5, 0.5, 0xbfdcff, 13);
  panel(-0.55, 1.4, 2.3, 0.7, 0.7, 0xffdcb0, 30);
  return s;
}

export async function crearVista3d(host: HTMLElement, reducido: boolean): Promise<Vista3d> {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = AgXToneMapping ?? ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.domElement.setAttribute('aria-hidden', 'true');

  const [bruto, penumbra, clara] = await Promise.all([
    malla(new URL('./laminas/banco3d.bin', import.meta.url).href),
    fondo('penumbra'),
    fondo('plena'),
  ]);
  const gltf = await new GLTFLoader().parseAsync(bruto, '');
  const anclas = (gltf.scene.userData['anclas'] ?? {}) as Record<string, [number, number, number]>;

  const escena = new Scene();
  const alto = (ANCHO / PROPORCION) * (1 + 2 * SOBRA.y);
  const camara = new PerspectiveCamera((2 * Math.atan(alto / 2 / DISTANCIA) * 180) / Math.PI, 1, 0.1, 6);
  camara.up.set(0, 0, 1);
  const inicio = new Vector3(0, -DISTANCIA * Math.sin(INCLINACION), DISTANCIA * Math.cos(INCLINACION));
  camara.position.copy(inicio);
  camara.lookAt(0, 0, 0);
  camara.aspect = (PROPORCION * (1 + 2 * SOBRA.x)) / (1 + 2 * SOBRA.y);
  camara.updateProjectionMatrix();
  camara.updateMatrixWorld();
  const deInicio = camara.clone();

  // --- Tapete: el fondo horneado, proyectado desde la cámara inicial ---------------------------------------------
  const proyecta = new Matrix4().multiplyMatrices(camara.projectionMatrix, camara.matrixWorldInverse);
  const uniforms = {
    a: { value: penumbra },
    b: { value: clara },
    mezcla: { value: 0 },
    foco: { value: new Vector2(0.45, 0.4) },
    proyecta: { value: proyecta },
  };
  const tapete = new Mesh(
    new PlaneGeometry(6, 6),
    new ShaderMaterial({
      uniforms,
      toneMapped: false,
      vertexShader:
        'uniform mat4 proyecta; varying vec4 p; void main() { vec4 m = modelMatrix * vec4(position, 1.0); p = proyecta * m; gl_Position = projectionMatrix * viewMatrix * m; }',
      fragmentShader: `uniform sampler2D a; uniform sampler2D b; uniform float mezcla; uniform vec2 foco; varying vec4 p;
void main() {
  vec2 uv = p.xy / p.w * 0.5 + 0.5;
  vec2 d = max(abs(uv - 0.5) - 0.5, 0.0);
  vec2 q = clamp(uv, 0.001, 0.999);
  // El haz: el mismo reparto que la máscara de la escena 2D (entorno.css).
  vec2 l = vec2(uv.x, 1.0 - uv.y) * vec2(${(1 + 2 * SOBRA.x).toFixed(2)}, ${(1 + 2 * SOBRA.y).toFixed(2)}) - vec2(${SOBRA.x.toFixed(2)}, ${SOBRA.y.toFixed(2)});
  float r = length((l - foco) / vec2(0.34, 0.40));
  float haz = r < 0.52 ? mix(0.95, 0.5, smoothstep(0.12, 0.52, r)) : mix(0.5, 0.0, smoothstep(0.52, 1.0, r));
  vec3 c = mix(texture2D(a, q).rgb, texture2D(b, q).rgb, max(haz, mezcla)) * exp(-14.0 * (d.x + d.y));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`,
    }),
  );
  escena.add(tapete);
  const sombra = new Mesh(new PlaneGeometry(3, 3), new ShadowMaterial({ color: 0x03070b, opacity: 0.72 }));
  sombra.position.z = 0.0004;
  sombra.receiveShadow = true;
  escena.add(sombra);

  // --- Luz ------------------------------------------------------------------------------------------------------
  const pmrem = new PMREMGenerator(renderer);
  escena.environment = pmrem.fromScene(entornoDeLuces(), 0.012, 0.1, 20).texture;
  pmrem.dispose();
  const flexo = new SpotLight(0xfff1e0, 1, 3, 0.86, 1, 2);
  flexo.position.set(-0.17, 0.42, 0.7);
  flexo.target.position.set(0.02, 0, 0);
  flexo.castShadow = true;
  flexo.shadow.mapSize.set(4096, 4096);
  flexo.shadow.camera.near = 0.2;
  flexo.shadow.camera.far = 2;
  flexo.shadow.radius = 2.5;
  flexo.shadow.bias = -0.0004;
  flexo.shadow.normalBias = 0.0008;
  escena.add(flexo, flexo.target);

  // --- Piezas ---------------------------------------------------------------------------------------------------
  const materiales = new Map<string, Material>();
  const modelos = new Map<string, Object3D>();
  for (const nodo of [...gltf.scene.children]) {
    nodo.traverse((x) => {
      if (!(x instanceof Mesh)) return;
      const nombre = (x.material as Material).name;
      let m = materiales.get(nombre);
      if (!m) {
        m = material(nombre);
        materiales.set(nombre, m);
      }
      x.material = m;
      x.castShadow = true;
      x.receiveShadow = true;
    });
    // GLTFLoader limpia los nombres: el original queda en `userData.name`.
    modelos.set(String(nodo.userData['name'] ?? nodo.name), nodo);
  }
  const piezas = new Group();
  escena.add(piezas);
  for (const fijo of ['replica', 'atrezo']) {
    const ob = modelos.get(fijo);
    if (ob) escena.add(ob);
  }
  const vivas = new Map<string, Object3D>();

  /** Copia de una pieza suelta apoyada en el tapete; si no tiene forma propia, la montada, llevada al origen. */
  const suelta = (slug: string): Object3D | null => {
    const propia = modelos.get(`s:${slug}`);
    if (propia) return new Group().add(propia.clone());
    const montada = modelos.get(`m:${slug}`);
    if (!montada) return suelta('caja-pieza');
    const c = montada.clone();
    c.position.set(0, 0, c.scale.z * 0.35);
    return new Group().add(c);
  };

  const rayo = new Raycaster();
  const suelo = new Plane(new Vector3(0, 0, 1), -0.015);
  /** Punto del tapete que cae bajo una posición de la lámina, vista desde la cámara inicial. */
  const sobreTapete = ([x, y]: Punto): Vector3 => {
    const u = (x + SOBRA.x) / (1 + 2 * SOBRA.x);
    const v = (y + SOBRA.y) / (1 + 2 * SOBRA.y);
    rayo.setFromCamera(new Vector2(u * 2 - 1, 1 - v * 2), deInicio);
    const p = rayo.ray.intersectPlane(suelo, new Vector3()) ?? new Vector3();
    p.z = 0;
    return p;
  };

  // --- Cámara y dibujo bajo demanda -----------------------------------------------------------------------------
  const control = new OrbitControls(camara, host);
  control.enablePan = false;
  control.enableDamping = !reducido;
  control.dampingFactor = 0.09;
  control.minDistance = 0.62;
  control.maxDistance = 1.42;
  control.minPolarAngle = 0.03;
  control.maxPolarAngle = 1.12;
  control.minAzimuthAngle = -0.75;
  control.maxAzimuthAngle = 0.75;
  control.rotateSpeed = 0.55;
  control.update();

  let avisa: () => void = () => undefined;
  let pedido = 0;
  let animaciones: { hasta: number; paso: (t: number) => void; desde: number }[] = [];
  const suave = (t: number) => 1 - (1 - t) ** 3;
  const anima = (ms: number, paso: (t: number) => void) => {
    if (reducido) paso(1);
    else animaciones.push({ desde: performance.now(), hasta: ms, paso });
    pide();
  };
  const dibuja = (ahora: number) => {
    pedido = 0;
    animaciones = animaciones.filter((a) => {
      const t = Math.min(1, (ahora - a.desde) / a.hasta);
      a.paso(suave(Math.max(0, t)));
      return t < 1;
    });
    const seMueve = control.update();
    renderer.render(escena, camara);
    avisa();
    if (seMueve || animaciones.length > 0) pide();
  };
  const pide = () => {
    if (!pedido) pedido = requestAnimationFrame(dibuja);
  };
  control.addEventListener('change', pide);

  const mide = () => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camara.aspect = w / h;
    camara.updateProjectionMatrix();
    pide();
  };
  new ResizeObserver(mide).observe(host);
  host.replaceChildren(renderer.domElement);
  host.tabIndex = 0;
  host.setAttribute('role', 'group');
  host.setAttribute('aria-label', 'Vista 3D de la réplica. Flechas para girarla; más y menos para acercarla.');

  // Teclado: flechas para girar, + y - para acercar.
  host.addEventListener('keydown', (ev) => {
    const paso = 0.12;
    const giro: Record<string, [number, number]> = {
      ArrowLeft: [-paso, 0],
      ArrowRight: [paso, 0],
      ArrowUp: [0, -paso],
      ArrowDown: [0, paso],
    };
    const g = giro[ev.key];
    const zoom = ev.key === '+' ? 0.9 : ev.key === '-' ? 1.1 : 0;
    if ((!g && !zoom) || !control.enabled) return;
    ev.preventDefault();
    const d = camara.position.length() * (zoom || 1);
    const polar = control.getPolarAngle() + (g?.[1] ?? 0);
    const azimut = control.getAzimuthalAngle() + (g?.[0] ?? 0);
    const p = Math.min(control.maxPolarAngle, Math.max(control.minPolarAngle, polar));
    const a = Math.min(control.maxAzimuthAngle, Math.max(control.minAzimuthAngle, azimut));
    const r = Math.min(control.maxDistance, Math.max(control.minDistance, d));
    camara.position.set(Math.sin(p) * Math.sin(a) * r, -Math.sin(p) * Math.cos(a) * r, Math.cos(p) * r);
    pide();
  });

  let luz = -1;
  return {
    pon(puestas, sueltas, plena) {
      const quiere = new Set([...puestas.map((s) => `m:${s}`), ...sueltas.map((s) => `s:${s.slug}`)]);
      for (const [k, ob] of vivas) {
        if (quiere.has(k)) continue;
        piezas.remove(ob);
        vivas.delete(k);
      }
      for (const s of puestas) {
        const k = `m:${s}`;
        const base = modelos.get(k);
        if (vivas.has(k) || !base) continue;
        const ob = new Group().add(base.clone());
        vivas.set(k, ob);
        piezas.add(ob);
        // Entra desde arriba y se asienta: un gesto corto, sin rebote.
        anima(420, (t) => ob.position.set(0, 0, (1 - t) * 0.07));
      }
      for (const { slug, malla, en } of sueltas) {
        const k = `s:${slug}`;
        const destino = sobreTapete(en);
        const ya = vivas.get(k);
        if (ya) {
          const desde = ya.position.clone();
          if (desde.distanceTo(destino) > 0.001) anima(420, (t) => ya.position.lerpVectors(desde, destino, t));
          continue;
        }
        const ob = suelta(malla);
        if (!ob) continue;
        vivas.set(k, ob);
        piezas.add(ob);
        ob.position.copy(destino);
      }
      const meta = plena ? 1 : 0;
      if (luz !== meta) {
        const de = luz < 0 ? meta : uniforms.mezcla.value;
        luz = meta;
        anima(700, (t) => {
          const v = de + (meta - de) * t;
          uniforms.mezcla.value = v;
          flexo.intensity = 1.5 + 2.4 * v;
          escena.environmentIntensity = 0.42 + 0.5 * v;
          renderer.toneMappingExposure = 1.25;
        });
      }
      mide();
      pide();
    },
    fijaCamara(fija) {
      control.enabled = !fija;
      if (!fija || camara.position.distanceTo(inicio) < 0.001) return;
      const desde = camara.position.clone();
      anima(700, (t) => camara.position.lerpVectors(desde, inicio, t));
    },
    ancla(ranura) {
      const a = anclas[ranura];
      if (!a) return null;
      const p = new Vector3(...a).project(camara);
      return [((p.x + 1) / 2) * (1 + 2 * SOBRA.x) - SOBRA.x, ((1 - p.y) / 2) * (1 + 2 * SOBRA.y) - SOBRA.y];
    },
    alMover(f) {
      avisa = f;
    },
    movida: () => camara.position.distanceTo(inicio) > 0.04,
    foco([x, y]) {
      const { value } = uniforms.foco;
      const [x0, y0] = [value.x, value.y];
      if (Math.hypot(x - x0, y - y0) < 0.001) return;
      anima(700, (t) => value.set(x0 + (x - x0) * t, y0 + (y - y0) * t));
    },
  };
}
