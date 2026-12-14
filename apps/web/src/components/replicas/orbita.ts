// Cámara orbital del visor de réplicas (lógica pura, sin three.js ni DOM): se prueba en Vitest. Las coordenadas son las
// del GLB (+X boca, +Y arriba, +Z a la derecha del tirador). El azimut gira alrededor de Y y el ángulo polar se mide
// desde +Y (0 = desde arriba). El teclado y los botones usan las mismas acciones que el ratón y el táctil.

export interface Orbita {
  azimut: number;
  polar: number;
  /** Relativa al radio del modelo: 1 = encuadre completo. */
  zoom: number;
}

/** Paso de las flechas y de los botones (≈ 15°) y factor de cada pulsación de más o menos. */
export const PASO_GIRO = Math.PI / 12;
export const FACTOR_ZOOM = 1.2;
export const LIMITES = { polarMin: 0.15, polarMax: Math.PI - 0.15, zoomMin: 0.6, zoomMax: 3 } as const;

/** Vista inicial: de tres cuartos desde el lado izquierdo del arma (boca a la izquierda), algo elevada. */
export const ORBITA_INICIAL: Readonly<Orbita> = (() => {
  const [x, y, z] = [0.45, 0.25, -0.85];
  const largo = Math.hypot(x, y, z);
  return { azimut: Math.atan2(x, z), polar: Math.acos(y / largo), zoom: 1 };
})();

const acotar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const vuelta = (a: number) => {
  const dosPi = Math.PI * 2;
  return ((((a + Math.PI) % dosPi) + dosPi) % dosPi) - Math.PI;
};

export function girar(o: Orbita, dAzimut: number, dPolar: number): Orbita {
  return {
    ...o,
    azimut: vuelta(o.azimut + dAzimut),
    polar: acotar(o.polar + dPolar, LIMITES.polarMin, LIMITES.polarMax),
  };
}

/** `factor` > 1 acerca (más zoom); < 1 aleja. */
export function ampliar(o: Orbita, factor: number): Orbita {
  return { ...o, zoom: acotar(o.zoom * factor, LIMITES.zoomMin, LIMITES.zoomMax) };
}

/** Posición de la cámara a distancia `radio` del centro. */
export function posicion(o: Orbita, radio: number): [number, number, number] {
  const d = radio / o.zoom;
  const sp = Math.sin(o.polar);
  return [d * sp * Math.sin(o.azimut), d * Math.cos(o.polar), d * sp * Math.cos(o.azimut)];
}

export type Accion =
  | { tipo: 'girar'; dAzimut: number; dPolar: number }
  | { tipo: 'zoom'; factor: number }
  | { tipo: 'reiniciar' };

/** Acción de una tecla pulsada en el visor, o null si la tecla no es suya (así no se bloquea el resto del teclado). */
export function accionDeTecla(tecla: string, conCtrlAltMeta = false): Accion | null {
  if (conCtrlAltMeta) return null;
  switch (tecla) {
    case 'ArrowLeft':
      return { tipo: 'girar', dAzimut: -PASO_GIRO, dPolar: 0 };
    case 'ArrowRight':
      return { tipo: 'girar', dAzimut: PASO_GIRO, dPolar: 0 };
    case 'ArrowUp':
      return { tipo: 'girar', dAzimut: 0, dPolar: -PASO_GIRO };
    case 'ArrowDown':
      return { tipo: 'girar', dAzimut: 0, dPolar: PASO_GIRO };
    case '+':
    case '=':
      return { tipo: 'zoom', factor: FACTOR_ZOOM };
    case '-':
    case '_':
      return { tipo: 'zoom', factor: 1 / FACTOR_ZOOM };
    case '0':
    case 'Home':
      return { tipo: 'reiniciar' };
    default:
      return null;
  }
}

export function aplicar(o: Orbita, a: Accion): Orbita {
  if (a.tipo === 'girar') return girar(o, a.dAzimut, a.dPolar);
  if (a.tipo === 'zoom') return ampliar(o, a.factor);
  return { ...ORBITA_INICIAL };
}

/** Texto para el lector de pantalla tras una acción (el visor es un canvas: no tiene otro modo de contarlo). */
export function anuncio(a: Accion, o: Orbita): string {
  if (a.tipo === 'reiniciar') return 'Vista restablecida.';
  if (a.tipo === 'zoom') return `Ampliación ${Math.round(o.zoom * 100)} %.`;
  if (a.dPolar !== 0) return a.dPolar < 0 ? 'Vista girada hacia arriba.' : 'Vista girada hacia abajo.';
  return a.dAzimut < 0 ? 'Vista girada a la izquierda.' : 'Vista girada a la derecha.';
}
