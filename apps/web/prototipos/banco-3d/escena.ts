// Escena 3D del prototipo: la réplica original completa y, encima, los accesorios en sus anclajes. Dibuja bajo demanda.
import {
  Box3,
  Color,
  CustomToneMapping,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShaderChunk,
  Spherical,
  type Texture,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Replica, Sitio, Vector } from './catalogo';

export interface Colocada {
  /** Identidad: la misma clave no se vuelve a animar. */
  clave: string;
  ranura: string;
  archivo: string;
  sitio: Sitio;
  /** Desplazamiento en los ejes de la pieza (lo que levanta un elevador o un puente). */
  alza?: Vector;
}

// AgX con algo más de contraste: la misma curva con la que se aprobaron los renders. Sin ella el negro sale gris.
ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  'vec3 CustomToneMapping( vec3 color ) { vec3 c = AgXToneMapping( color ); return clamp( 0.18 * pow( max( c, vec3( 1e-5 ) ) / 0.18, vec3( 1.32 ) ), 0.0, 1.0 ); }',
);

const cargador = new GLTFLoader();
cargador.setMeshoptDecoder(MeshoptDecoder);
/** La fábrica de muebles exporta colores lisos más claros que el atlas de la réplica: aquí se igualan (color, metal, aspereza). */
const TONOS: Readonly<Record<string, readonly [number, number, number]>> = {
  polimero_negro: [0x1c1d1f, 0, 0.58],
  goma: [0x151516, 0, 0.8],
  acero_negro: [0x232427, 0.8, 0.42],
};
const cargados = new Map<string, Promise<Group>>();

/** Lee un modelo incrustado en la página; se queda en memoria para no descodificarlo dos veces. */
export function modelo(id: string): Promise<Group> {
  let p = cargados.get(id);
  if (!p) {
    const e = document.querySelector(`[data-glb="${id}"]`);
    if (!e) return Promise.reject(new Error(`falta el modelo ${id}`));
    const bytes = Uint8Array.from(atob(e.textContent ?? ''), (c) => c.charCodeAt(0));
    p = cargador.parseAsync(bytes.buffer, '').then((g) => {
      g.scene.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        const m = o.material;
        if (!(m instanceof MeshStandardMaterial)) return;
        const cristal = m.transparent;
        o.castShadow = !cristal;
        o.receiveShadow = !cristal;
        const tono = TONOS[m.name];
        if (tono) {
          m.color.setHex(tono[0]);
          m.metalness = tono[1];
          m.roughness = tono[2];
        }
        for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8;
      });
      return g.scene;
    });
    cargados.set(id, p);
  }
  return p;
}

// Estudio de luces en franja: el mismo reparto con el que se hicieron los renders de las réplicas.
function estudio(k: { fondo: number; cenital: number; lado: number; relleno: number; bajo: number }): Scene {
  const s = new Scene();
  s.background = new Color(0.012, 0.013, 0.016).multiplyScalar(k.fondo);
  const franja = (en: Vector, w: number, h: number, c: Vector, i: number) => {
    const m = new Mesh(
      new PlaneGeometry(w, h),
      new MeshBasicMaterial({ color: new Color(...c).multiplyScalar(i), side: 2 }),
    );
    m.position.set(...en);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  franja([0, 4.6, 1.3], 11, 1.7, [1, 0.97, 0.94], 7.5 * k.cenital);
  franja([0, 2.6, -4.2], 11, 1, [0.82, 0.91, 1], 13);
  franja([0, 3, 4.6], 11, 0.32, [1, 1, 1], 15 * k.cenital);
  franja([5.4, 0.7, 3], 1.3, 5, [1, 0.96, 0.9], 5.5 * k.lado);
  franja([-5.4, 1.1, 3], 1.3, 5, [0.87, 0.93, 1], 4.5 * k.lado);
  franja([0, 0.9, 7], 9, 4, [0.93, 0.96, 1], 0.32 * k.relleno);
  franja([0, -4.2, 3], 9, 0.7, [0.86, 0.92, 1], 3 * k.bajo);
  return s;
}
const luces = (r: WebGLRenderer): { penumbra: Texture; plena: Texture } => {
  const pm = new PMREMGenerator(r);
  const penumbra = pm.fromScene(estudio({ fondo: 1.6, cenital: 1.1, lado: 1.1, relleno: 1.8, bajo: 1.3 }), 0.012);
  const plena = pm.fromScene(estudio({ fondo: 4, cenital: 1.5, lado: 1.7, relleno: 4, bajo: 2.4 }), 0.012);
  pm.dispose();
  return { penumbra: penumbra.texture, plena: plena.texture };
};

const suave = (t: number) => 1 - (1 - t) ** 3;

export function crearEscena(lienzo: HTMLCanvasElement, reducido: boolean) {
  const renderer = new WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true });
  renderer.toneMapping = CustomToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const escena = new Scene();
  const amb = luces(renderer);
  escena.environment = amb.penumbra;
  renderer.toneMappingExposure = 1.5;
  // Una luz con sombra: sin ella, los accesorios parecen pegados encima y no apoyados.
  const clave = new DirectionalLight(0xfff1e0, 0.7);
  clave.position.set(0.35, 1.1, 0.75);
  clave.castShadow = true;
  clave.shadow.mapSize.set(4096, 4096);
  Object.assign(clave.shadow.camera, { left: -0.55, right: 0.55, top: 0.4, bottom: -0.4, near: 0.2, far: 2.5 });
  clave.shadow.bias = -0.0003;
  clave.shadow.normalBias = 0.0006;
  clave.shadow.radius = 3;
  escena.add(clave, clave.target);

  const camara = new PerspectiveCamera(17, 1, 0.05, 12);
  const control = new OrbitControls(camara, lienzo);
  control.enablePan = false;
  control.enableDamping = !reducido;
  control.dampingFactor = 0.08;

  let replica: Replica | null = null;
  let base: Object3D | null = null;
  const puestas = new Map<string, Group>();
  let orden = 0;
  let avisa: () => void = () => undefined;
  let pedido = 0;
  let animaciones: { desde: number; ms: number; paso: (t: number) => void }[] = [];
  let viaje: { paso: (t: number) => void; desde: number } | null = null;

  const pide = () => {
    if (!pedido) pedido = requestAnimationFrame(dibuja);
  };
  const dibuja = (ahora: number) => {
    pedido = 0;
    animaciones = animaciones.filter((a) => {
      const t = Math.min(1, Math.max(0, (ahora - a.desde) / a.ms));
      a.paso(suave(t));
      return t < 1;
    });
    if (viaje) {
      const t = Math.min(1, Math.max(0, (ahora - viaje.desde) / 700));
      viaje.paso(suave(t));
      if (t === 1) viaje = null;
    }
    const sigue = control.update();
    // El estudio acompaña a la cámara, para que la cara que se mira nunca quede a oscuras.
    const v = camara.position.clone().sub(control.target);
    const baja = Math.max(0, Math.asin(-v.y / v.length()));
    const acimut = Math.atan2(v.x, v.z) * 0.85;
    escena.environmentRotation.set(baja * 0.8, acimut, 0, 'YXZ');
    clave.position.set(Math.sin(acimut + 0.4), 1.1, Math.cos(acimut + 0.4)).add(clave.target.position);
    renderer.render(escena, camara);
    avisa();
    if (sigue || viaje || animaciones.length > 0) pide();
  };
  control.addEventListener('change', pide);
  control.addEventListener('start', () => {
    viaje = null;
  });

  const encaje = (ancho: number) => {
    const v = Math.tan((camara.fov * Math.PI) / 360);
    return Math.max(ancho / 2 / (v * camara.aspect), (ancho * 0.36) / v / 1.55) * 1.12;
  };
  let ultima: { dir: Vector; mira: Vector; ancho: number } | null = null;
  const ir = (dir: Vector, mira: Vector, ancho: number, seco = false) => {
    ultima = { dir, mira, ancho };
    const m1 = new Vector3(...mira);
    const b = new Spherical().setFromVector3(new Vector3(...dir).normalize().multiplyScalar(encaje(ancho)));
    const poner = (s: Spherical, m: Vector3) => {
      control.target.copy(m);
      camara.position.setFromSpherical(s).add(m);
    };
    if (seco || reducido) {
      viaje = null;
      poner(b, m1);
    } else {
      const m0 = control.target.clone();
      const a = new Spherical().setFromVector3(camara.position.clone().sub(m0));
      const d = ((b.theta - a.theta + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      viaje = {
        desde: performance.now(),
        paso: (t) =>
          poner(
            new Spherical(a.radius + (b.radius - a.radius) * t, a.phi + (b.phi - a.phi) * t, a.theta + d * t),
            m0.clone().lerp(m1, t),
          ),
      };
    }
    pide();
  };

  new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = lienzo;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camara.aspect = w / h;
    camara.updateProjectionMatrix();
    if (ultima) ir(ultima.dir, ultima.mira, ultima.ancho, !viaje);
    pide();
  }).observe(lienzo);

  lienzo.addEventListener('keydown', (ev) => {
    const giro: Record<string, Vector> = {
      ArrowLeft: [-0.12, 0, 1],
      ArrowRight: [0.12, 0, 1],
      ArrowUp: [0, -0.1, 1],
      ArrowDown: [0, 0.1, 1],
      '+': [0, 0, 0.9],
      '-': [0, 0, 1.1],
    };
    const g = giro[ev.key];
    if (!g) return;
    ev.preventDefault();
    viaje = null;
    const s = new Spherical().setFromVector3(camara.position.clone().sub(control.target));
    s.set(
      Math.min(control.maxDistance, Math.max(control.minDistance, s.radius * g[2])),
      Math.min(Math.PI - 0.05, Math.max(0.05, s.phi + g[1])),
      s.theta + g[0],
    );
    camara.position.setFromSpherical(s).add(control.target);
    pide();
  });

  const cajas = (ob: Object3D): Box3[] => {
    const l: Box3[] = [];
    ob.traverseVisible((o) => {
      if (o instanceof Mesh) l.push(new Box3().setFromObject(o));
    });
    return l;
  };

  return {
    async pon(r: Replica) {
      const nueva = await modelo(r.archivo);
      if (base) escena.remove(base);
      for (const g of puestas.values()) escena.remove(g);
      puestas.clear();
      base = nueva;
      replica = r;
      escena.add(nueva);
      control.minDistance = r.ancho * 0.7;
      control.maxDistance = r.ancho * 7;
      clave.target.position.set(...r.centro);
    },
    /** Deja puestas justo estas piezas y ocultos estos nodos de la réplica. */
    async viste(piezas: readonly Colocada[], ocultos: ReadonlySet<string>) {
      const turno = ++orden;
      const listas = await Promise.all(piezas.map(async (p) => ({ p, m: await modelo(p.archivo) })));
      if (turno !== orden) return;
      base?.traverse((o) => {
        if (o instanceof Mesh) o.visible = !ocultos.has(o.name);
      });
      const quiere = new Set(piezas.map((p) => p.clave));
      for (const [k, g] of puestas)
        if (!quiere.has(k)) {
          escena.remove(g);
          puestas.delete(k);
        }
      for (const { p, m } of listas) {
        if (puestas.has(p.clave)) continue;
        const dentro = m.clone();
        const g = new Group().add(dentro);
        g.userData['ranura'] = p.ranura;
        g.position.set(...p.sitio.en);
        g.rotation.x = p.sitio.giro;
        const [x, y, z] = p.alza ?? [0, 0, 0];
        dentro.position.set(x, y, z);
        puestas.set(p.clave, g);
        escena.add(g);
        const fin = dentro.position.clone();
        // Entra por donde entraría de verdad: por delante en la boca, por detrás la culata, y alejada del raíl el resto.
        const desde =
          p.ranura === 'muzzle'
            ? new Vector3(0.05, 0, 0)
            : p.ranura === 'stock'
              ? new Vector3(-0.06, 0, 0)
              : new Vector3(0, 0.035, 0);
        if (!reducido) {
          const paso = (t: number) => dentro.position.copy(fin).addScaledVector(desde, 1 - t);
          paso(0);
          animaciones.push({ desde: performance.now(), ms: 420, paso });
        }
      }
      pide();
    },
    /** Ranuras cuyas piezas se cruzan en este modelo (cajas de cada malla, con medio milímetro de margen). */
    choques(ranura: string, nodos: Readonly<Record<string, readonly string[]>>): string[] {
      escena.updateMatrixWorld(true);
      const por = new Map<string, Box3[]>();
      for (const g of puestas.values()) {
        const dentro = g.children[0];
        if (!dentro) continue;
        const r = String(g.userData['ranura']);
        por.set(r, [...(por.get(r) ?? []), ...cajas(dentro)]);
      }
      for (const [r, nombres] of Object.entries(nodos))
        for (const n of nombres) {
          const o = base?.getObjectByName(n);
          if (o?.visible) por.set(r, [...(por.get(r) ?? []), ...cajas(o)]);
        }
      const mias = (por.get(ranura) ?? []).map((c) => c.clone().expandByScalar(-0.0005));
      return [...por]
        .filter(([r, suyas]) => r !== ranura && mias.some((a) => suyas.some((b) => a.intersectsBox(b))))
        .map(([r]) => r);
    },
    ir,
    /** Encuadra todo lo que se ve (con un silenciador puesto, la réplica es más larga) y deja sitio a los nombres. */
    general(dir: Vector = [0.32, 0.16, 1], seco = false) {
      if (!replica || !base) return;
      escena.updateMatrixWorld(true);
      const todo = new Box3();
      for (const o of [base, ...puestas.values()]) for (const c of cajas(o)) todo.union(c);
      const c = todo.getCenter(new Vector3());
      const t = todo.getSize(new Vector3());
      const v = Math.tan((camara.fov * Math.PI) / 360);
      const libre = Math.max(0.4, 1 - 210 / Math.max(1, lienzo.clientHeight));
      const d = Math.max(t.x / 2 / (v * camara.aspect), t.y / 2 / (v * libre)) * 1.1 + t.z / 2;
      ir(dir, [c.x, c.y, c.z], d / encaje(1), seco);
    },
    luz(plena: boolean) {
      escena.environment = plena ? amb.plena : amb.penumbra;
      renderer.toneMappingExposure = plena ? 1.35 : 1.5;
      clave.intensity = plena ? 1.6 : 0.7;
      pide();
    },
    /** Punto del lienzo (px) donde cae un punto de la réplica, y si queda en la cara que no se ve. */
    proyecta(p: Vector): { x: number; y: number; detras: boolean } {
      const w = new Vector3(...p);
      const v = w.clone().project(camara);
      const lado = Math.sign(p[2]) * (camara.position.z - control.target.z);
      return {
        x: ((v.x + 1) / 2) * lienzo.clientWidth,
        y: ((1 - v.y) / 2) * lienzo.clientHeight,
        detras: Math.abs(p[2]) > 0.01 && lado < 0,
      };
    },
    alDibujar(f: () => void) {
      avisa = f;
    },
  };
}

/** Miniaturas: la pieza real, con la misma luz, en una segunda superficie pequeña. */
export function crearMiniaturas() {
  const lienzo = document.createElement('canvas');
  const r = new WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(336, 208, false);
  r.toneMapping = CustomToneMapping;
  r.toneMappingExposure = 1.3;
  const escena = new Scene();
  escena.environment = luces(r).plena;
  const camara = new PerspectiveCamera(14, 336 / 208, 0.01, 10);
  const hechas = new Map<string, string>();
  let cola: Promise<unknown> = Promise.resolve();
  return (clave: string, archivo: string, nodos: readonly string[] | null, delReves: boolean): Promise<string> => {
    const ya = hechas.get(clave);
    if (ya) return Promise.resolve(ya);
    const p = cola.then(async () => {
      const m = (await modelo(archivo)).clone();
      if (nodos)
        m.traverse((o) => {
          if (o instanceof Mesh) o.visible = nodos.includes(o.name);
        });
      else
        m.traverse((o) => {
          o.visible = true;
        });
      const g = new Group().add(m);
      if (delReves) g.rotation.x = Math.PI;
      escena.add(g);
      g.updateMatrixWorld(true);
      const caja = new Box3();
      g.traverseVisible((o) => {
        if (o instanceof Mesh) caja.expandByObject(o, true);
      });
      const c = caja.getCenter(new Vector3());
      const t = caja.getSize(new Vector3());
      const v = Math.tan((camara.fov * Math.PI) / 360);
      const alto = Math.max(t.y + t.z * 0.35, (t.x * 0.9 + t.z * 0.45) / camara.aspect);
      const d = (alto / 2 / v) * 1.16 + t.z / 2;
      camara.position.copy(new Vector3(0.5, 0.34, 1).normalize().multiplyScalar(d)).add(c);
      camara.lookAt(c);
      r.render(escena, camara);
      escena.remove(g);
      const url = lienzo.toDataURL('image/webp', 0.9);
      hechas.set(clave, url);
      // Un respiro entre miniaturas: la escena principal manda.
      await new Promise((s) => setTimeout(s, 0));
      return url;
    });
    cola = p.catch(() => undefined);
    return p;
  };
}
