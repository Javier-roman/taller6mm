// Encuadre de la sala y viajes de cámara en 2D (TS puro, sin DOM ni WebGL). Lo comparten el póster (con una
// transformación CSS) y el nivel B (con los uniformes del compositor), así que los dos se acercan igual al abrir
// una zona. Una «vista» es el punto de la imagen que queda en el centro de la pantalla y un zoom sobre el
// encuadre general (`ventanaVisible`, el mismo «cover» del póster).
//
// Apertura del compactus (docs/02 §3.2): en el nivel A los cuerpos ruedan sobre sus raíles; con una imagen
// horneada (póster y B) la apertura es simulada (ADR-0002): la cámara avanza hacia el módulo elegido y lo deja en
// el hueco libre que dejan la hoja, la cabecera y la barra de zonas.
import { DURATIONS, EASINGS } from '@taller6mm/ui/tokens';
import { type Rect, ventanaVisible } from './camara.ts';

export type V2 = readonly [number, number];

export interface Vista {
  /** Punto de la imagen (uv 0–1, y hacia abajo) en el centro de la pantalla. */
  readonly centro: V2;
  /** 1 = encuadre general; 1,3 = un 30 % más cerca. */
  readonly zoom: number;
}

export const VISTA_SALA: Vista = { centro: [0.5, 0.5], zoom: 1 };

/** Fracciones de la pantalla que tapa la interfaz (0–1) alrededor del hueco donde se ve la sala. */
export interface Hueco {
  readonly izquierda: number;
  readonly derecha: number;
  readonly arriba: number;
  readonly abajo: number;
}

export const SIN_HUECO: Hueco = { izquierda: 0, derecha: 0, arriba: 0, abajo: 0 };

/**
 * Acercamiento máximo. Con 1,6 los rótulos crecían por encima del título de la hoja y se veían blandos en DPR 2 (crítica
 * S3, I2 e I9): 1,3 deja el módulo protagonista sin que la imagen se ablande.
 */
export const ZOOM_MAXIMO = 1.3;
/** El módulo ocupa como mucho esta fracción del hueco libre: aire alrededor, como en un plano. */
const LLENADO = 0.8;

const limitar01 = (x: number) => Math.min(1, Math.max(0, x));

/** Ajusta el centro para no enseñar nada fuera de la imagen (si la ventana es mayor que ella, va centrada). */
export function limitarVista(vista: Vista, ancho: number, alto: number): Vista {
  const [vw, vh] = ventanaVisible(ancho, alto, vista.zoom);
  const eje = (c: number, v: number) => (v >= 1 ? 0.5 : Math.min(1 - v / 2, Math.max(v / 2, c)));
  return { centro: [eje(vista.centro[0], vw), eje(vista.centro[1], vh)], zoom: vista.zoom };
}

/**
 * Vista de una zona abierta: tan cerca como quepa en el hueco libre (hasta ZOOM_MAXIMO, nunca por debajo del
 * plano general) y con su centro en el centro de ese hueco.
 */
export function vistaApertura(rect: Rect, ancho: number, alto: number, hueco: Hueco = SIN_HUECO): Vista {
  const [w0, h0] = ventanaVisible(ancho, alto, 1);
  const libreX = Math.max(0.1, 1 - hueco.izquierda - hueco.derecha);
  const libreY = Math.max(0.1, 1 - hueco.arriba - hueco.abajo);
  const zoom = Math.max(
    1,
    Math.min(ZOOM_MAXIMO, (LLENADO * libreX * w0) / rect.ancho, (LLENADO * libreY * h0) / rect.alto),
  );
  const [vw, vh] = [w0 / zoom, h0 / zoom];
  // El centro del hueco, en fracción de pantalla; la zona debe caer ahí.
  const fx = hueco.izquierda + libreX / 2;
  const fy = hueco.arriba + libreY / 2;
  const centro: V2 = [rect.x + rect.ancho / 2 - (fx - 0.5) * vw, rect.y + rect.alto / 2 - (fy - 0.5) * vh];
  return limitarVista({ centro, zoom }, ancho, alto);
}

/** Mezcla dos vistas: el centro en línea recta y el zoom en escala logarítmica (velocidad de acercamiento constante). */
export function mezclarVista(a: Vista, b: Vista, t: number): Vista {
  const k = limitar01(t);
  return {
    centro: [a.centro[0] + (b.centro[0] - a.centro[0]) * k, a.centro[1] + (b.centro[1] - a.centro[1]) * k],
    zoom: Math.exp(Math.log(a.zoom) + (Math.log(b.zoom) - Math.log(a.zoom)) * k),
  };
}

/** Lo que el póster necesita para enseñar una vista con CSS: escala y desplazamiento en fracción de su tamaño. */
export function transformacionPoster(vista: Vista): { escala: number; dx: number; dy: number } {
  return {
    escala: vista.zoom,
    dx: -(vista.centro[0] - 0.5) * vista.zoom,
    dy: -(vista.centro[1] - 0.5) * vista.zoom,
  };
}

// ── Curvas y duraciones de los tokens ────────────────────────────────────────────────────────────────

/** «cubic-bezier(0.7, 0, 0.2, 1)» → sus cuatro números, o null si no lo es. */
export function leerBezier(css: string): [number, number, number, number] | null {
  const m = /^cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)$/.exec(css.trim());
  if (!m) return null;
  const n = [m[1], m[2], m[3], m[4]].map(Number);
  return n.every(Number.isFinite) ? [n[0] ?? 0, n[1] ?? 0, n[2] ?? 1, n[3] ?? 1] : null;
}

/** Una curva CSS `cubic-bezier` como función de 0–1 en 0–1 (Newton con respaldo de bisección). */
export function curvaBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    const objetivo = limitar01(x);
    let t = objetivo;
    for (let i = 0; i < 8; i++) {
      const error = sx(t) - objetivo;
      if (Math.abs(error) < 1e-6) return sy(t);
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= error / d;
    }
    let bajo = 0;
    let alto = 1;
    t = objetivo;
    for (let i = 0; i < 40; i++) {
      const v = sx(t);
      if (Math.abs(v - objetivo) < 1e-6) break;
      if (v < objetivo) bajo = t;
      else alto = t;
      t = (bajo + alto) / 2;
    }
    return sy(t);
  };
}

const curvaDeToken = (css: string) => {
  const p = leerBezier(css);
  return p ? curvaBezier(...p) : (x: number) => limitar01(x);
};

/** Curvas de docs/02 §4.4 sacadas de los tokens: «pesada» para raíles y cámara, «mecánica» para el resto. */
export const CURVA_PESADA = curvaDeToken(EASINGS.pesada);
export const CURVA_MECANICA = curvaDeToken(EASINGS.mecanica);

/** «700ms» o «0.7s» → milisegundos (0 si no se entiende). */
export function milisegundos(duracion: string): number {
  const m = /^([\d.]+)(ms|s)$/.exec(duracion.trim());
  if (!m) return 0;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return 0;
  return m[2] === 's' ? n * 1000 : n;
}

/** Duración del viaje de cámara al abrir o cerrar una zona (token «escena»). */
export const DURACION_VIAJE_MS = milisegundos(DURATIONS.escena);

/** Un viaje de cámara entre dos vistas, con la curva «pesada». */
export interface Viaje {
  readonly desde: Vista;
  readonly hasta: Vista;
  readonly inicio: number;
  readonly duracion: number;
}

/** Dónde va el viaje en el instante `ahora` (ms) y si ya ha llegado. */
export function puntoDelViaje(viaje: Viaje, ahora: number): { vista: Vista; terminado: boolean } {
  if (viaje.duracion <= 0) return { vista: viaje.hasta, terminado: true };
  const t = (ahora - viaje.inicio) / viaje.duracion;
  if (t >= 1) return { vista: viaje.hasta, terminado: true };
  return { vista: mezclarVista(viaje.desde, viaje.hasta, CURVA_PESADA(t)), terminado: false };
}

export const mismaVista = (a: Vista, b: Vista, tolerancia = 1e-4) =>
  Math.abs(a.zoom - b.zoom) < tolerancia &&
  Math.abs(a.centro[0] - b.centro[0]) < tolerancia &&
  Math.abs(a.centro[1] - b.centro[1]) < tolerancia;
