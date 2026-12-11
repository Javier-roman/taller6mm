// Motor del visor 3D de las fichas de réplica. Se importa SIEMPRE con `import()` desde la isla (VisorReplica.tsx): three.js
// y el descompresor Meshopt no viajan con la página, solo cuando alguien pide el 3D. Sin R3F ni drei: un solo modelo, así que
// three directo pesa menos y deja controlar la CSP (nada de decodificadores en CDN; Meshopt va incrustado en three).
// Dibuja bajo demanda (no hay bucle continuo): solo hay frames mientras algo se mueve (giro automático, inercia, gesto).
import {
  Box3,
  type BufferGeometry,
  Color,
  DirectionalLight,
  type Material,
  Mesh,
  NeutralToneMapping,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Sphere,
  type Texture,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { type Accion, ampliar, aplicar, girar, ORBITA_INICIAL, type Orbita, posicion } from './orbita';

export interface OpcionesVisor {
  contenedor: HTMLElement;
  url: string;
  movimientoReducido: boolean;
  /** Con la carga lista, el motor avisa; con un fallo, también (la isla vuelve a las vistas 2D). */
  alListo: () => void;
  alError: (motivo: string) => void;
  /** Se llama cuando el giro automático se detiene por un gesto del usuario. */
  alDetenerGiro: () => void;
}

export interface VisorHandle {
  aplicarAccion(a: Accion): Orbita;
  girarAutomatico(activo: boolean): void;
  destruir(): void;
}

/** ¿El navegador da un contexto WebGL2? (comprobación barata en un canvas desechable) */
export function hayWebGL2(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

const VELOCIDAD_AUTOGIRO = 0.35; // rad/s ≈ una vuelta cada 18 s
const SENSIBILIDAD = 0.006; // rad por píxel arrastrado

export async function crearVisor(o: OpcionesVisor): Promise<VisorHandle> {
  const canvas = document.createElement('canvas');
  canvas.className = 'absolute inset-[0] block h-full w-full touch-pan-y';
  canvas.setAttribute('aria-hidden', 'true');
  o.contenedor.appendChild(canvas);

  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'default' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = NeutralToneMapping; // Khronos PBR Neutral: respeta el color de los materiales
  renderer.toneMappingExposure = 1;
  renderer.setClearColor(new Color(0x000000), 0);

  const escena = new Scene();
  // Estudio neutro: entorno de sala (luz suave y reflejos sobrios) más una luz de relleno direccional.
  const pmrem = new PMREMGenerator(renderer);
  const entorno = new RoomEnvironment();
  const entornoTex = pmrem.fromScene(entorno, 0.04).texture;
  escena.environment = entornoTex;
  entorno.dispose();
  pmrem.dispose();
  const luz = new DirectionalLight(0xffffff, 1.6);
  luz.position.set(-1.5, 2.5, -2);
  escena.add(luz);

  const camara = new PerspectiveCamera(32, 1, 0.01, 100);
  let orbita: Orbita = { ...ORBITA_INICIAL };
  let radio = 1; // distancia de encuadre completo
  const centro = new Vector3();

  let gltf: Awaited<ReturnType<GLTFLoader['loadAsync']>>;
  try {
    const cargador = new GLTFLoader();
    cargador.setMeshoptDecoder(MeshoptDecoder);
    gltf = await cargador.loadAsync(o.url);
  } catch (e) {
    entornoTex.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
    o.alError(e instanceof Error ? e.message : 'carga');
    throw e;
  }

  const modelo = gltf.scene;
  escena.add(modelo);
  const caja = new Box3().setFromObject(modelo);
  const esfera = caja.getBoundingSphere(new Sphere());
  caja.getCenter(centro);
  modelo.position.sub(centro); // centrado en el origen
  const fov = (camara.fov * Math.PI) / 180;
  // Encuadre: la esfera del modelo entra entera en el lado más estrecho del lienzo (se recalcula al cambiar el tamaño).
  const calcularRadio = () => {
    const semiAnchoH = Math.atan(Math.tan(fov / 2) * camara.aspect);
    return (esfera.radius / Math.sin(Math.min(fov / 2, semiAnchoH))) * 0.8;
  };

  let pendiente = false;
  let vivo = true;
  let visible = true;
  let autogiro = !o.movimientoReducido;
  let ultimo = 0;

  function dibujar() {
    camara.position.set(...posicion(orbita, radio));
    camara.lookAt(0, 0, 0);
    renderer.render(escena, camara);
  }

  function frame(t: number) {
    pendiente = false;
    if (!vivo || !visible || document.hidden) {
      ultimo = 0;
      return;
    }
    const dt = ultimo ? Math.min((t - ultimo) / 1000, 0.1) : 0;
    ultimo = t;
    if (autogiro) orbita = girar(orbita, VELOCIDAD_AUTOGIRO * dt, 0);
    dibujar();
    if (autogiro) pedir();
    else ultimo = 0;
  }
  function pedir() {
    if (pendiente || !vivo) return;
    pendiente = true;
    requestAnimationFrame(frame);
  }

  function ajustar() {
    const { clientWidth: w, clientHeight: h } = o.contenedor;
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h, false);
    camara.aspect = w / h;
    camara.updateProjectionMatrix();
    radio = calcularRadio();
    pedir();
  }
  const observadorTamano = new ResizeObserver(ajustar);
  observadorTamano.observe(o.contenedor);
  const observadorVisible = new IntersectionObserver(([e]) => {
    visible = e?.isIntersecting ?? true;
    if (visible) pedir();
  });
  observadorVisible.observe(o.contenedor);
  const alVisibilidad = () => pedir();
  document.addEventListener('visibilitychange', alVisibilidad);

  // Gestos: un dedo o el ratón giran; dos dedos amplían. El giro automático se detiene al primer gesto.
  const punteros = new Map<number, { x: number; y: number }>();
  let distanciaPellizco = 0;
  const detenerGiro = () => {
    if (!autogiro) return;
    autogiro = false;
    o.alDetenerGiro();
  };
  const alBajar = (e: PointerEvent) => {
    canvas.setPointerCapture(e.pointerId);
    punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (punteros.size === 2) {
      const [a, b] = [...punteros.values()];
      distanciaPellizco = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    }
    detenerGiro();
  };
  const alMover = (e: PointerEvent) => {
    const previo = punteros.get(e.pointerId);
    if (!previo) return;
    const actual = { x: e.clientX, y: e.clientY };
    punteros.set(e.pointerId, actual);
    if (punteros.size === 1) {
      orbita = girar(orbita, -(actual.x - previo.x) * SENSIBILIDAD, -(actual.y - previo.y) * SENSIBILIDAD);
    } else if (punteros.size === 2) {
      const [a, b] = [...punteros.values()];
      const d = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
      if (distanciaPellizco > 0 && d > 0) orbita = ampliar(orbita, d / distanciaPellizco);
      distanciaPellizco = d;
    }
    pedir();
  };
  const alSoltar = (e: PointerEvent) => {
    punteros.delete(e.pointerId);
    distanciaPellizco = 0;
  };
  // La rueda solo amplía con Ctrl/⌘ (o el gesto de pellizco del trackpad, que llega con ctrlKey): si no, la página se desplaza.
  const alRueda = (e: WheelEvent) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    detenerGiro();
    orbita = ampliar(orbita, Math.exp(-e.deltaY * 0.0025));
    pedir();
  };
  canvas.addEventListener('pointerdown', alBajar);
  canvas.addEventListener('pointermove', alMover);
  canvas.addEventListener('pointerup', alSoltar);
  canvas.addEventListener('pointercancel', alSoltar);
  canvas.addEventListener('wheel', alRueda, { passive: false });

  function liberar() {
    vivo = false;
    observadorTamano.disconnect();
    observadorVisible.disconnect();
    document.removeEventListener('visibilitychange', alVisibilidad);
    escena.traverse((obj) => {
      if (obj instanceof Mesh) {
        (obj.geometry as BufferGeometry).dispose();
        for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) {
          for (const valor of Object.values(m as Material))
            if (valor && typeof valor === 'object' && 'isTexture' in valor) (valor as Texture).dispose();
          (m as Material).dispose();
        }
      }
    });
    entornoTex.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }

  ajustar();
  dibujar();
  pedir();
  o.alListo();

  return {
    aplicarAccion(a) {
      detenerGiro();
      orbita = aplicar(orbita, a);
      pedir();
      return orbita;
    },
    girarAutomatico(activo) {
      autogiro = activo && !o.movimientoReducido;
      pedir();
    },
    destruir: liberar,
  };
}
