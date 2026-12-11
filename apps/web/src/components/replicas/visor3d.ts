// Motor del visor 3D de las fichas de réplica. Se importa SIEMPRE con `import()` desde la isla (VisorReplica.tsx): three.js
// y el descompresor Meshopt no viajan con la página, solo cuando alguien pide el 3D. Sin R3F ni drei: un solo modelo, así que
// three directo pesa menos y deja controlar la CSP (nada de decodificadores en CDN; Meshopt va incrustado en three).
// Dibuja bajo demanda (no hay bucle continuo): solo hay frames mientras algo se mueve (giro automático, inercia, gesto).
import {
  Box3,
  type BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  type Material,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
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
import type { Escenario } from './escenario';
import { type Accion, ampliar, aplicar, girar, ORBITA_INICIAL, type Orbita, posicion } from './orbita';

export interface OpcionesVisor {
  contenedor: HTMLElement;
  url: string;
  movimientoReducido: boolean;
  /** Escenario del visor: `penumbra` añade luz de recorte; en los dos hay sombra de contacto (ver `escenario.ts`). */
  escenario: Escenario;
  /** Las pistolas se encuadran con un margen de ~12 % por lado; los fusiles, más ajustados (son muy apaisados). */
  forma: 'fusil' | 'pistola';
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
  renderer.toneMappingExposure = 1.5;
  renderer.setClearColor(new Color(0x000000), 0);

  const escena = new Scene();
  // Estudio neutro: entorno de sala (luz suave y reflejos sobrios) más una luz de relleno direccional.
  const pmrem = new PMREMGenerator(renderer);
  const entorno = new RoomEnvironment();
  const entornoTex = pmrem.fromScene(entorno, 0.04).texture;
  escena.environment = entornoTex;
  entorno.dispose();
  pmrem.dispose();
  const luz = new DirectionalLight(0xffffff, 2.4);
  luz.position.set(-1.5, 2.5, -2);
  escena.add(luz);
  if (o.escenario === 'penumbra') {
    // Luz de recorte desde detrás y arriba, fría (la del acento «cota»): despega la silueta negra del fondo en penumbra.
    const recorte = new DirectionalLight(0x9cc3d0, 3.2);
    recorte.position.set(1.5, 1.8, 2.2);
    escena.add(recorte);
  }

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
  const tam = caja.getSize(new Vector3());
  const largo = Math.max(tam.x, tam.z);
  const fondo = Math.min(tam.x, tam.z);

  // Sombra de contacto: un óvalo borroso bajo el punto más bajo del modelo, que gira con él.
  const sombra = crearSombra(tam.x, tam.z, o.escenario);
  sombra.position.y = -tam.y / 2 - tam.y * 0.01;
  escena.add(sombra);

  // Encuadre: la réplica entera (largo y alto de su caja, con la profundidad a medias por si se ve en tres cuartos) cabe
  // en el escenario con un margen; se recalcula al cambiar el tamaño del lienzo.
  const calcularRadio = () => {
    const tg = Math.tan(fov / 2);
    const semiAncho = largo / 2 + fondo * 0.25;
    const semiAlto = tam.y / 2 + fondo * 0.15;
    const d =
      Math.max(semiAncho / (tg * camara.aspect), semiAlto / tg) * (o.forma === 'pistola' ? 1.5 : 1.18) + fondo / 2;
    return Math.max(d, esfera.radius * 0.5);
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

/** Textura radial (negro con alfa que se desvanece) y plano horizontal que la lleva: la sombra de contacto del visor. */
function crearSombra(x: number, z: number, escenario: Escenario): Mesh {
  const lado = 128;
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = lado;
  const ctx = lienzo.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(lado / 2, lado / 2, 0, lado / 2, lado / 2, lado / 2);
    // Sobre papel la sombra es más ligera que en la penumbra, donde se hunde en el fondo.
    const fuerza = escenario === 'plano' ? 0.35 : 0.6;
    g.addColorStop(0, `rgba(0,0,0,${fuerza})`);
    g.addColorStop(0.55, `rgba(0,0,0,${fuerza * 0.45})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, lado, lado);
  }
  const textura = new CanvasTexture(lienzo);
  const malla = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({ map: textura, transparent: true, depthWrite: false, toneMapped: false }),
  );
  malla.rotation.x = -Math.PI / 2;
  // Los lados salen de la caja real del modelo (el largo va en X o en Z según el archivo), con un mínimo para que no sea una aguja.
  const minimo = Math.max(x, z) * 0.16;
  malla.scale.set(Math.max(x * 0.95, minimo), Math.max(z * 1.1, minimo), 1);
  return malla;
}
