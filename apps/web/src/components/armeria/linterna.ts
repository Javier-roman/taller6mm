// Linterna de La Armería: UNA abstracción para ratón, lápiz, dedo y teclado (TS puro, sin DOM ni WebGL). Las
// escenas traducen sus eventos de puntero a coordenadas de la imagen (uv 0–1) y se los pasan; la linterna decide
// si alumbra y hacia dónde. La pintan el nivel B (luz sobre las normales y la profundidad: ilumina superficies,
// sin haz visible en el aire, ADR-0002) y el póster (descubre el póster horneado con «Más luz» en un círculo suave).
//
// - Ratón y lápiz: alumbra mientras el puntero está sobre la sala y sigue al puntero.
// - Dedo: alumbra mientras se toca y un momento después de soltar (MANTENER_TACTIL_MS), y sigue al dedo.
// - Teclado: con una zona enfocada (flechas en la barra de zonas) la linterna la alumbra; el botón «Linterna»
//   (o la tecla L) la apaga y la enciende. El puntero manda sobre el teclado mientras está dentro.
import type { V2 } from './apertura.ts';

export type OrigenPuntero = 'raton' | 'tactil' | 'lapiz';

/** `PointerEvent.pointerType` → origen. Lo desconocido se trata como ratón. */
export const origenDe = (pointerType: string): OrigenPuntero =>
  pointerType === 'touch' ? 'tactil' : pointerType === 'pen' ? 'lapiz' : 'raton';

export type EventoLinterna =
  /** El puntero se mueve sobre la sala (con el dedo, solo cuenta si está tocando). */
  | { readonly tipo: 'mover'; readonly origen: OrigenPuntero; readonly punto: V2; readonly t: number }
  /** Botón o dedo abajo. */
  | { readonly tipo: 'bajar'; readonly origen: OrigenPuntero; readonly punto: V2; readonly t: number }
  /** Botón o dedo arriba (o el navegador cancela el gesto). */
  | { readonly tipo: 'subir'; readonly origen: OrigenPuntero; readonly t: number }
  /** El puntero sale de la sala. */
  | { readonly tipo: 'salir'; readonly origen: OrigenPuntero; readonly t: number }
  /** Punto que pide el teclado (centro de la zona enfocada) o null si no hay ninguna. */
  | { readonly tipo: 'guiar'; readonly punto: V2 | null; readonly radio?: number }
  /** Interruptor del usuario (botón «Linterna» o tecla L). */
  | { readonly tipo: 'activar'; readonly activa: boolean };

export interface EstadoLinterna {
  /** Interruptor del usuario: encendida por defecto. */
  readonly activa: boolean;
  /** Último punto del puntero (uv). */
  readonly punto: V2;
  readonly origen: OrigenPuntero | null;
  /** El puntero está sobre la sala (ratón o lápiz) o el dedo la toca. */
  readonly dentro: boolean;
  /** Cuándo se levantó el dedo (ms), para mantener la luz un momento. */
  readonly soltadoEn: number | null;
  /** Punto que pide el teclado y el radio de su zona (media diagonal, en fracción del ancho de la imagen). */
  readonly guia: V2 | null;
  readonly guiaRadio: number | null;
}

export const LINTERNA_INICIAL: EstadoLinterna = {
  activa: true,
  punto: [0.5, 0.5],
  origen: null,
  dentro: false,
  soltadoEn: null,
  guia: null,
  guiaRadio: null,
};

/** Con el dedo no hay «encima»: la luz se queda un momento tras soltar para ver lo que se ha alumbrado. */
export const MANTENER_TACTIL_MS = 1200;

export function reducirLinterna(e: EstadoLinterna, ev: EventoLinterna): EstadoLinterna {
  switch (ev.tipo) {
    case 'activar':
      return e.activa === ev.activa ? e : { ...e, activa: ev.activa };
    case 'guiar':
      return { ...e, guia: ev.punto, guiaRadio: ev.punto ? (ev.radio ?? null) : null };
    case 'bajar':
      return { ...e, punto: ev.punto, origen: ev.origen, dentro: true, soltadoEn: null };
    case 'mover':
      // Un dedo que no toca no existe; el ratón y el lápiz alumbran con solo pasar.
      if (ev.origen === 'tactil' && !(e.origen === 'tactil' && e.dentro)) return e;
      return { ...e, punto: ev.punto, origen: ev.origen, dentro: true, soltadoEn: null };
    case 'subir':
      // El ratón sigue encima al soltar el botón; el dedo se va.
      return ev.origen === 'tactil' ? { ...e, origen: 'tactil', dentro: false, soltadoEn: ev.t } : e;
    case 'salir':
      return ev.origen === 'tactil'
        ? { ...e, origen: 'tactil', dentro: false, soltadoEn: e.dentro ? ev.t : e.soltadoEn }
        : { ...e, origen: ev.origen, dentro: false, soltadoEn: null };
  }
}

/** ¿El dedo se acaba de levantar y la luz sigue un momento? */
const sigueTrasSoltar = (e: EstadoLinterna, t: number) =>
  e.origen === 'tactil' && e.soltadoEn !== null && t - e.soltadoEn < MANTENER_TACTIL_MS;

/** ¿Alumbra en el instante `t` (ms)? */
export function alumbra(e: EstadoLinterna, t: number): boolean {
  if (!e.activa) return false;
  return e.dentro || sigueTrasSoltar(e, t) || e.guia !== null;
}

/** Hacia dónde apunta: el puntero mientras manda y, si no, la zona enfocada con el teclado. */
export function puntoLinterna(e: EstadoLinterna, t: number): V2 {
  if (e.dentro || sigueTrasSoltar(e, t)) return e.punto;
  return e.guia ?? e.punto;
}

/**
 * Radio de la zona enfocada mientras manda el teclado (null si manda el puntero): la linterna se abre a la zona entera
 * y alumbra algo más, para que se note sin ratón (crítica S3, I4).
 */
export function radioGuia(e: EstadoLinterna, t: number): number | null {
  if (e.dentro || sigueTrasSoltar(e, t) || e.guia === null) return null;
  return e.guiaRadio;
}

/** Contenedor con suscripción: el estado cambia en cada movimiento del puntero y no debe pasar por React. */
export interface ControlLinterna {
  readonly estado: EstadoLinterna;
  enviar(evento: EventoLinterna): void;
  suscribir(oyente: (estado: EstadoLinterna) => void): () => void;
}

export function crearControlLinterna(inicial: EstadoLinterna = LINTERNA_INICIAL): ControlLinterna {
  let estado = inicial;
  const oyentes = new Set<(estado: EstadoLinterna) => void>();
  return {
    get estado() {
      return estado;
    },
    enviar(evento) {
      const nuevo = reducirLinterna(estado, evento);
      if (nuevo === estado) return;
      estado = nuevo;
      for (const oyente of oyentes) oyente(estado);
    },
    suscribir(oyente) {
      oyentes.add(oyente);
      return () => oyentes.delete(oyente);
    },
  };
}

/** Acerca la linterna a su objetivo con un retardo suave (instantáneo si `k` es 1). */
export function seguir(actual: V2, objetivo: V2, k: number): V2 {
  const f = Math.min(1, Math.max(0, k));
  return [actual[0] + (objetivo[0] - actual[0]) * f, actual[1] + (objetivo[1] - actual[1]) * f];
}
