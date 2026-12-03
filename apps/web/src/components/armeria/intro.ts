// Intro de primera visita de La Armería (docs/02 §3.2), en TS puro: cuándo se reproduce, cómo se recuerda y qué
// hace la cámara. Las luces (tubos fila a fila, flexo, rótulos y marca) las decide el director (director.ts).
//
// - Una sola vez por visitante: se recuerda en localStorage; sin él (navegación privada, bloqueado) la intro se
//   vería en cada visita, así que solo se reproduce si se puede recordar que ya se vio.
// - Con movimiento reducido no hay intro: la sala aparece directamente.
// - Se salta con cualquier tecla, clic, toque o rueda, y nunca bloquea la navegación ni el teclado.
// - `?intro=1` la fuerza y `?intro=0` la quita (capturas y pruebas).
import { CURVA_PESADA, mezclarVista, type V2, VISTA_SALA, type Vista } from './apertura.ts';
import { INTRO } from './director.ts';
import { type Almacen, CLAVES, guardar, leer } from './estado.ts';

/**
 * Un solo reloj (crítica S3, B1): la intro empieza en el primer pintado (`t0`, que apunta el guion en línea) y dura
 * INTRO.fin desde ahí, pase lo que pase con la isla. Fases en la interfaz:
 * - `ninguna`: no toca (ya vista, movimiento reducido o sin almacenamiento);
 * - `poster`: la hace el póster (CSS desde el primer pintado: sala apagada que se enciende cuerpo a cuerpo);
 * - `escena`: el nivel B ha llegado a tiempo y sigue el guion en el mismo instante, por encima del póster;
 * - `hecha`: terminada o saltada.
 */
export type FaseIntro = 'ninguna' | 'poster' | 'escena' | 'hecha';

export const enIntro = (fase: FaseIntro) => fase === 'escena' || fase === 'poster';

/** Marca de rendimiento del momento en que la sala está entera a la vista (presupuesto: 3 s desde la navegación). */
export const MARCA_SALA_VISIBLE = 'armeria:sala-visible';

/** Fase y tiempo que le queda a la intro al hidratar, según cuándo empezó (`t0`, ms de `performance.now`). */
export function introAlHidratar(t0: number | null, ahora: number): { fase: FaseIntro; restanteMs: number } {
  if (t0 === null || !Number.isFinite(t0)) return { fase: 'ninguna', restanteMs: 0 };
  const restanteMs = t0 + INTRO.fin * 1000 - ahora;
  return restanteMs > 0 ? { fase: 'poster', restanteMs } : { fase: 'hecha', restanteMs: 0 };
}

/** Valor guardado cuando la intro ya se vio. */
export const INTRO_VISTA = '1';

/** ¿Se puede guardar algo? Prueba de escritura y lectura (Safari privado lanza o no guarda). */
export function puedeRecordar(almacen: Almacen | null): boolean {
  if (!almacen) return false;
  const prueba = `${CLAVES.intro}:prueba`;
  guardar(almacen, prueba, '1');
  const ok = leer(almacen, prueba) === '1';
  try {
    almacen.removeItem?.(prueba);
  } catch {
    // Sin removeItem o bloqueado: la clave de prueba no molesta.
  }
  return ok;
}

export interface DecisionIntro {
  /** `?intro=` de la URL. */
  parametro: string | null;
  reducido: boolean;
  almacen: Almacen | null;
}

export function quiereIntro({ parametro, reducido, almacen }: DecisionIntro): boolean {
  if (reducido || parametro === '0') return false;
  if (parametro === '1') return true;
  if (!puedeRecordar(almacen)) return false;
  return leer(almacen, CLAVES.intro) !== INTRO_VISTA;
}

/**
 * Guion en línea que index.astro ejecuta antes del primer pintado: misma regla que `quiereIntro`, en ES2019 sin
 * dependencias. Si toca intro, marca `<html data-armeria-intro="telon">`, apunta el instante (`t0`) y la imagen de la
 * sala apagada, y el CSS reproduce la intro del póster desde ese mismo primer pintado.
 * Un test lo ejecuta contra `quiereIntro` para que no se separen.
 */
export function guionTelon(urlSalaApagada: string | null): string {
  const clave = JSON.stringify(CLAVES.intro);
  const prueba = JSON.stringify(`${CLAVES.intro}:prueba`);
  const vista = JSON.stringify(INTRO_VISTA);
  // Sin la sala apagada horneada en el conjunto de vistas, el póster usa su propia imagen muy oscurecida (armeria.css).
  const fondo = urlSalaApagada === null ? null : JSON.stringify(`url("${urlSalaApagada}")`);
  return [
    '(function(){try{',
    "var p=new URLSearchParams(location.search).get('intro');",
    "var r=matchMedia('(prefers-reduced-motion: reduce)').matches;",
    'var puede=false,ya=false;',
    `try{localStorage.setItem(${prueba},'1');puede=localStorage.getItem(${prueba})==='1';localStorage.removeItem(${prueba});ya=localStorage.getItem(${clave})===${vista};}catch(e){}`,
    "if(!r&&p!=='0'&&(p==='1'||(puede&&!ya))){var h=document.documentElement;h.setAttribute('data-armeria-intro','telon');h.setAttribute('data-armeria-intro-t0',String(performance.now()));",
    fondo === null
      ? '}'
      : `h.setAttribute('data-armeria-apagada','horneada');h.style.setProperty('--armeria-sala-apagada',${fondo});}`,
    '}catch(e){}})();',
  ].join('');
}

export const marcarIntroVista = (almacen: Almacen | null) => guardar(almacen, CLAVES.intro, INTRO_VISTA);

/**
 * La cámara de la intro: empieza más cerca y algo más baja, sobre el banco, y se retira hasta el plano general
 * mientras se encienden los tubos, como quien entra y se para a mirar la sala. Con la profundidad de los pases,
 * el nivel B añade un parallax que separa lo cercano de lo lejano (sensación de 2,5D, no de zoom plano).
 */
export const VISTA_INICIO_INTRO: Vista = { centro: [0.5, 0.57], zoom: 1.14 };

export function camaraIntro(t: number): { vista: Vista; parallax: V2 } {
  const p = CURVA_PESADA((t - INTRO.inicioTubos) / (INTRO.fin - INTRO.inicioTubos));
  return { vista: mezclarVista(VISTA_INICIO_INTRO, VISTA_SALA, p), parallax: [0, 0.006 * (1 - p)] };
}
