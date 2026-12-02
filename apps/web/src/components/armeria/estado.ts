// Estado de La Armería, sin React ni DOM: tipos, claves del almacenamiento y lectura segura de preferencias.
// El hook (useArmeria.ts) lo une con el navegador. Lo que dura más que la visita (la luz elegida, la intro
// vista) va en localStorage, que puede faltar o lanzar (navegación privada, sitios bloqueados): sin él, la
// preferencia dura lo que la visita y nada se rompe.

import type { FaseIntro } from './intro.ts';

/** «Más luz» es una ayuda de legibilidad: misma temperatura de luz, más nivel (ADR-0002). */
export type Luz = 'penumbra' | 'mas-luz';

export const CLAVES = {
  luz: 'taller6mm:armeria:luz',
  intro: 'taller6mm:armeria:intro-vista',
  linterna: 'taller6mm:armeria:linterna',
} as const;

export const esLuz = (valor: unknown): valor is Luz => valor === 'penumbra' || valor === 'mas-luz';

export interface Almacen {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem?(clave: string): void;
}

/** `localStorage` o nada: acceder a él puede lanzar (cookies bloqueadas). */
export function almacenLocal(): Almacen | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function leer(almacen: Almacen | null, clave: string): string | null {
  try {
    return almacen?.getItem(clave) ?? null;
  } catch {
    return null;
  }
}

export function guardar(almacen: Almacen | null, clave: string, valor: string): void {
  try {
    almacen?.setItem(clave, valor);
  } catch {
    // Almacenamiento lleno o bloqueado: la preferencia dura lo que la visita.
  }
}

/** Luz inicial: la pedida en la URL (`?luz=`, para capturas y pruebas), si no la guardada y, si no, penumbra. */
export function luzInicial(parametro: string | null, almacen: Almacen | null): Luz {
  if (esLuz(parametro)) return parametro;
  const guardada = leer(almacen, CLAVES.luz);
  return esLuz(guardada) ? guardada : 'penumbra';
}

/** Nivel de la escena (ADR-0002): el póster siempre está debajo; B se pone encima en escritorio con WebGL2. */
export type Nivel = 'poster' | 'b';

/** `?nivel=poster|b` fuerza un nivel (capturas y pruebas); si no, B solo en escritorio con puntero fino y sin ahorro de datos. */
export function nivelInicial(
  parametro: string | null,
  entorno: { webgl2: boolean; software?: boolean; escritorio: boolean; ahorroDatos: boolean },
): Nivel {
  if (parametro === 'poster' || !entorno.webgl2) return 'poster';
  if (parametro === 'b') return 'b';
  // Sin GPU (renderizador por software) el nivel B iría a 8 FPS y atascaría la página: póster (auditoría S3).
  return entorno.escritorio && !entorno.ahorroDatos && !entorno.software ? 'b' : 'poster';
}

/** Interruptor de la linterna: encendida salvo que el visitante la apague (se recuerda). */
export const linternaInicial = (almacen: Almacen | null): boolean => leer(almacen, CLAVES.linterna) !== 'apagada';

export interface EstadoArmeria {
  /** La isla ya se hidrató: hasta entonces solo existe el HTML del servidor. */
  hidratado: boolean;
  /** Nivel elegido y si ya pinta (hasta entonces se ve el póster). */
  nivel: Nivel;
  escenaLista: boolean;
  /** Intro de primera visita (intro.ts) y su instante de inicio (`performance.now` del primer pintado). */
  intro: FaseIntro;
  introDesde: number | null;
  /** Interruptor de la linterna (botón «Linterna» o tecla L). */
  linterna: boolean;
  /** `prefers-reduced-motion: reduce`: escena estática re-iluminable, sin viaje de cámara ni parallax. */
  reducido: boolean;
  luz: Luz;
  /** Zona bajo el puntero y zona con el foco del teclado (en la navegación o en el póster). */
  apuntada: string | null;
  enfocada: string | null;
  /** Zona cuya hoja está abierta. */
  abierta: string | null;
}

export const ESTADO_INICIAL: EstadoArmeria = {
  hidratado: false,
  nivel: 'poster',
  escenaLista: false,
  intro: 'ninguna',
  introDesde: null,
  linterna: true,
  reducido: false,
  luz: 'penumbra',
  apuntada: null,
  enfocada: null,
  abierta: null,
};

/** La zona que se destaca: la abierta manda sobre el puntero y este sobre el teclado. */
export const zonaActiva = (e: EstadoArmeria): string | null => e.abierta ?? e.apuntada ?? e.enfocada;
