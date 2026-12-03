// Hook de La Armería: une el estado puro (estado.ts, intro.ts, linterna.ts) con el navegador (matchMedia, URL,
// localStorage, teclado). Las acciones son estables (no cambian entre renders) para no volver a renderizar la
// escena sin motivo; la linterna, que cambia con cada movimiento del puntero, vive fuera de React (`linterna`).
import { useEffect, useMemo, useState } from 'react';
import { ASPECTO_POSTER, ENCUADRE_POSTER, rectZona } from './camara.ts';
import { INTRO } from './director.ts';
import {
  almacenLocal,
  CLAVES,
  ESTADO_INICIAL,
  type EstadoArmeria,
  guardar,
  type Luz,
  linternaInicial,
  luzInicial,
  nivelInicial,
} from './estado.ts';
import { enIntro, introAlHidratar, MARCA_SALA_VISIBLE, marcarIntroVista } from './intro.ts';
import { crearControlLinterna } from './linterna.ts';
import { esRenderizadorSoftware } from './vigia.ts';
import { zonaPorId } from './zonas.ts';

export interface Acciones {
  apuntar: (id: string | null) => void;
  enfocar: (id: string | null) => void;
  abrir: (id: string) => void;
  cerrar: () => void;
  cambiarLuz: (luz: Luz) => void;
  cambiarLinterna: (encendida: boolean) => void;
  saltarIntro: () => void;
  /** El nivel B ya pinta (con o sin intro). */
  escenaLista: () => void;
  /** El nivel B no puede seguir: se vuelve al póster. */
  escenaFallo: () => void;
  introTerminada: () => void;
}

/** ¿El evento de teclado viene de un sitio donde se escribe? Ahí la tecla L es una letra, no un atajo. */
const escribiendo = (objetivo: EventTarget | null) =>
  objetivo instanceof HTMLElement &&
  (objetivo.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(objetivo.tagName));

/** ¿Hay WebGL2 y es por hardware? El contexto de prueba se suelta enseguida (el navegador limita cuántos hay a la vez). */
function detectarWebgl2(): { webgl2: boolean; software: boolean } {
  try {
    if (typeof WebGL2RenderingContext === 'undefined') return { webgl2: false, software: false };
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return { webgl2: false, software: false };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const nombre = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { webgl2: true, software: esRenderizadorSoftware(nombre) };
  } catch {
    return { webgl2: false, software: false };
  }
}
export function useArmeria() {
  const [estado, setEstado] = useState<EstadoArmeria>(ESTADO_INICIAL);
  const linterna = useMemo(() => crearControlLinterna(), []);

  // Una sola vez, ya en el navegador: nada de esto existe en el servidor y el primer render debe coincidir
  // con el HTML que llegó (póster y navegación en penumbra).
  useEffect(() => {
    const parametros = new URLSearchParams(location.search);
    const movimiento = matchMedia('(prefers-reduced-motion: reduce)');
    const almacen = almacenLocal();
    const actualizar = () =>
      setEstado((e) => ({
        ...e,
        reducido: movimiento.matches,
        // Si alguien activa el movimiento reducido durante la intro, se salta.
        intro: movimiento.matches && enIntro(e.intro) ? 'hecha' : e.intro,
      }));
    movimiento.addEventListener('change', actualizar);
    const conexion = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const nivel = nivelInicial(parametros.get('nivel'), {
      ...(parametros.get('nivel') === 'poster' ? { webgl2: false, software: false } : detectarWebgl2()),
      escritorio: matchMedia('(pointer: fine) and (min-width: 64rem)').matches,
      ahorroDatos: Boolean(conexion?.saveData),
    });
    // La intro la decide el guion en línea antes del primer pintado (index.astro) y su reloj empieza ahí: la isla solo
    // la continúa (o la da por terminada si hidrata tarde). Un solo reloj para póster y B (crítica S3, B1).
    const raiz = document.documentElement;
    const t0 =
      raiz.dataset['armeriaIntro'] === 'telon' && !movimiento.matches ? Number(raiz.dataset['armeriaIntroT0']) : null;
    const { fase, restanteMs } = introAlHidratar(Number.isFinite(t0) ? t0 : null, performance.now());
    const encendida = linternaInicial(almacen);
    linterna.enviar({ tipo: 'activar', activa: encendida });
    setEstado((e) => ({
      ...e,
      hidratado: true,
      reducido: movimiento.matches,
      luz: luzInicial(parametros.get('luz'), almacen),
      nivel,
      linterna: encendida,
      intro: fase,
      introDesde: fase === 'ninguna' ? null : t0,
    }));
    const fin =
      restanteMs > 0
        ? window.setTimeout(() => setEstado((e) => (enIntro(e.intro) ? { ...e, intro: 'hecha' } : e)), restanteMs)
        : 0;
    return () => {
      movimiento.removeEventListener('change', actualizar);
      clearTimeout(fin);
    };
  }, [linterna]);

  // Intro terminada o saltada: se recuerda (solo ahora, cuando se ha visto; crítica S3, P1) y se apunta la marca de
  // rendimiento «sala visible» en el instante en que la sala quedó entera a la vista.
  const fase = estado.intro;
  const desde = estado.introDesde;
  useEffect(() => {
    if (fase !== 'hecha' || desde === null) return;
    marcarIntroVista(almacenLocal());
    const instante = Math.min(performance.now(), desde + INTRO.fin * 1000);
    try {
      performance.mark(MARCA_SALA_VISIBLE, { startTime: instante });
    } catch {
      // Navegadores sin marcas con startTime: la medida es opcional.
    }
  }, [fase, desde]);
  // Durante la intro, cualquier tecla, clic, toque o rueda la salta. No se cancela el evento: la tecla (Tab,
  // flechas, Intro) hace además lo suyo, así que la intro nunca bloquea el teclado.
  const introEnCurso = enIntro(estado.intro);
  useEffect(() => {
    if (!introEnCurso) return;
    const saltar = () => setEstado((e) => (enIntro(e.intro) ? { ...e, intro: 'hecha' } : e));
    const opciones = { capture: true, passive: true } as const;
    for (const tipo of ['keydown', 'pointerdown', 'wheel', 'touchstart'] as const)
      addEventListener(tipo, saltar, opciones);
    return () => {
      for (const tipo of ['keydown', 'pointerdown', 'wheel', 'touchstart'] as const)
        removeEventListener(tipo, saltar, opciones);
    };
  }, [introEnCurso]);

  // Teclado: la linterna alumbra la zona enfocada en la barra de zonas.
  useEffect(() => {
    const zona = zonaPorId(estado.enfocada);
    if (!zona) {
      linterna.enviar({ tipo: 'guiar', punto: null });
      return;
    }
    const r = rectZona(zona, ENCUADRE_POSTER, ASPECTO_POSTER);
    // Media diagonal de la zona en fracción del ancho de la imagen (16:9): la linterna la cubre entera.
    const radio = 0.5 * Math.hypot(r.ancho, r.alto / ASPECTO_POSTER);
    linterna.enviar({ tipo: 'guiar', punto: [r.x + r.ancho / 2, r.y + r.alto / 2], radio });
  }, [estado.enfocada, linterna]);

  const acciones = useMemo<Acciones>(
    () => ({
      apuntar: (id) => setEstado((e) => (e.apuntada === id ? e : { ...e, apuntada: id })),
      enfocar: (id) => setEstado((e) => (e.enfocada === id ? e : { ...e, enfocada: id })),
      abrir: (id) => setEstado((e) => ({ ...e, abierta: id })),
      cerrar: () => setEstado((e) => ({ ...e, abierta: null })),
      cambiarLuz: (luz) => {
        setEstado((e) => ({ ...e, luz }));
        guardar(almacenLocal(), CLAVES.luz, luz);
      },
      cambiarLinterna: (encendida) => {
        linterna.enviar({ tipo: 'activar', activa: encendida });
        setEstado((e) => ({ ...e, linterna: encendida }));
        guardar(almacenLocal(), CLAVES.linterna, encendida ? 'encendida' : 'apagada');
      },
      saltarIntro: () => setEstado((e) => (enIntro(e.intro) ? { ...e, intro: 'hecha' } : e)),
      // B llega durante la intro del póster: la sigue en el mismo instante del guion (EscenaB adelanta su director).
      escenaLista: () =>
        setEstado((e) => ({ ...e, escenaLista: true, intro: e.intro === 'poster' ? 'escena' : e.intro })),
      escenaFallo: () =>
        setEstado((e) => ({
          ...e,
          nivel: 'poster',
          escenaLista: false,
          // Si falla durante la intro, la del póster sigue debajo con el mismo reloj.
          intro: e.intro === 'escena' ? 'poster' : e.intro,
        })),
      introTerminada: () => setEstado((e) => (e.intro === 'escena' ? { ...e, intro: 'hecha' } : e)),
    }),
    [linterna],
  );

  // Tecla L: enciende o apaga la linterna (alternativa de teclado al botón «Linterna»).
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'l' || e.ctrlKey || e.metaKey || e.altKey || escribiendo(e.target)) return;
      acciones.cambiarLinterna(!linterna.estado.activa);
    };
    addEventListener('keydown', tecla);
    return () => removeEventListener('keydown', tecla);
  }, [acciones, linterna]);

  return { estado, acciones, linterna };
}
