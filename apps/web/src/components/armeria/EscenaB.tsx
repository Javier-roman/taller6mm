// Nivel B en vivo (escritorio): la sala 2,5D re-iluminable sobre los pases horneados con Cycles, con el compositor
// WebGL2 propio (nivel-b/compositor.ts, sin three.js). Se carga con import() después de hidratar; mientras tanto, y
// si algo falla (sin WebGL2, faltan vistas, contexto perdido o menos de 30 FPS), se queda el póster (ADR-0002).
//
// Lo que hace aquí la S3:
// - Intro: el director enciende los tubos fila a fila mientras la cámara se retira hasta el plano general.
// - Linterna: luz sobre las normales y la profundidad que sigue al puntero o al dedo (linterna.ts); ilumina
//   superficies, nunca se ve un haz en el aire.
// - Apertura: la cámara avanza hacia la zona abierta con la curva «pesada» (apertura.ts) y su fila de tubos sube.
// Pinta bajo demanda: con todo quieto no gasta GPU.
import { colors } from '@taller6mm/ui/tokens';
import { useEffect, useRef } from 'react';
import {
  DURACION_VIAJE_MS,
  limitarVista,
  mismaVista,
  puntoDelViaje,
  VISTA_SALA,
  type Viaje,
  type Vista,
} from './apertura.ts';
import { ASPECTO_POSTER, ENCUADRE_POSTER, type Rect, rectZona, ventanaVisible } from './camara.ts';
import { Director, INTRO } from './director.ts';
import type { Luz } from './estado.ts';
import { camaraIntro } from './intro.ts';
import { alumbra, type ControlLinterna, origenDe, puntoLinterna, radioGuia, seguir } from './linterna.ts';
import { VARIANTES_LUZ } from './luz.ts';
import { crearCompositor, descargarPase, LINTERNA, srgb } from './nivel-b/compositor.ts';
import { tinteDe } from './nivel-b/reposo.ts';
import { archivoPase, PASES_DATOS, PASES_LUZ, type Pase, tamanoSubida } from './pases.ts';
import { crearVigia, crearVigiaRapido } from './vigia.ts';
import { urlVista } from './vistas.ts';
import { ORDEN_ESTANTERIAS, ZONAS, zonaPorId } from './zonas.ts';

export interface EscenaBProps {
  luz: Luz;
  reducido: boolean;
  /** Zona destacada (abierta, apuntada o enfocada) y zona con la hoja abierta. */
  activa: string | null;
  abierta: string | null;
  /** Vista de la zona abierta, calculada por la interfaz con el hueco que deja la hoja. */
  vistaAbierta: Vista | null;
  /** ¿Hay intro en curso? Si pasa a false durante la intro, se salta. */
  intro: boolean;
  /** Instante (`performance.now`) en que empezó la intro en el primer pintado: B se incorpora en ese punto del guion. */
  introDesde: number | null;
  linterna: ControlLinterna;
  /** Vigilar los FPS y caer al póster si no llega a 30 (no con `?nivel=b`, que fuerza este nivel). */
  vigilar: boolean;
  /** Visible: durante la intro del póster el lienzo espera oculto para no taparla. */
  visible: boolean;
  onListo: () => void;
  onFallo: (motivo: string) => void;
  onIntroFin: () => void;
  onApuntar: (id: string | null) => void;
  onElegir: (id: string) => void;
}

/** Rectángulos de las zonas sobre la imagen. El banco va primero: está delante de las estanterías. */
const RECTS: readonly { id: string; rect: Rect }[] = [...ZONAS]
  .sort((a, b) => (a.id === 'banco' ? -1 : b.id === 'banco' ? 1 : 0))
  .map((z) => ({ id: z.id, rect: rectZona(z, ENCUADRE_POSTER, ASPECTO_POSTER) }));

const UNIDADES: readonly Pase[] = [...PASES_LUZ, ...PASES_DATOS];
/** Densidad máxima: más allá, el pase de 2560 px ya no da más detalle. */
const DPR_MAXIMO = 2;
const FONDO = srgb(colors['negro-pavonado']);
const TAN_FOV = Math.tan((ENCUADRE_POSTER.fov * Math.PI) / 360);

/**
 * Cono de la linterna guiada por teclado: abarca la zona enfocada (su media diagonal, en fracción del ancho de la imagen)
 * y alumbra 1,5 veces más, para que se note sin ratón (crítica S3, I4).
 */
function conoDeZona(radio: number): { cono: readonly [number, number]; fuerza: number } {
  const borde = Math.atan(2 * radio * TAN_FOV * ASPECTO_POSTER);
  return { cono: [borde * 0.6, borde], fuerza: LINTERNA.fuerza * 1.5 };
}

export default function EscenaB(props: EscenaBProps) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const ultimas = useRef(props);
  ultimas.current = props;
  /** Pide un fotograma; lo sustituye el efecto principal cuando hay contexto. */
  const pedir = useRef<() => void>(() => undefined);
  const director = useRef<Director | null>(null);

  useEffect(() => {
    const canvas = lienzo.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      ultimas.current.onFallo('webgl2');
      return;
    }
    let vivo = true;
    let cuadro = 0;
    let anterior = performance.now();
    let listo = false;
    let introAvisada = false;
    const fotogramas: number[] = [];
    const vigia = crearVigia(30);
    const vigiaRapido = crearVigiaRapido();
    const s = {
      vista: VISTA_SALA as Vista,
      destino: VISTA_SALA as Vista,
      viaje: null as Viaje | null,
      parallax: [0, 0] as [number, number],
      puntero: [0, 0] as [number, number],
      linterna: [0.5, 0.5] as readonly [number, number],
      apuntada: null as string | null,
      /** Última zona activa: su luz se apaga suave al salir, sin saltar. */
      iluminada: null as string | null,
      ultimoPuntero: 0,
      /** 0–1: rótulos ajenos apagados con una hoja abierta (fundido de la duración «panel»). */
      solo: 0,
    };

    let compositor: ReturnType<typeof crearCompositor>;
    try {
      compositor = crearCompositor(gl, FONDO);
    } catch {
      ultimas.current.onFallo('shader');
      return;
    }

    const tamano = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, DPR_MAXIMO);
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };

    const aImagen = (x: number, y: number): readonly [number, number] => {
      const [vw, vh] = ventanaVisible(canvas.clientWidth, canvas.clientHeight, s.vista.zoom);
      return [
        s.vista.centro[0] + (x / Math.max(1, canvas.clientWidth) - 0.5) * vw,
        s.vista.centro[1] + (y / Math.max(1, canvas.clientHeight) - 0.5) * vh,
      ];
    };
    const zonaEn = (u: number, v: number) =>
      RECTS.find(({ rect: r }) => u >= r.x && u <= r.x + r.ancho && v >= r.y && v <= r.y + r.alto)?.id ?? null;

    /** Hacia dónde va la cámara ahora mismo (sin contar la intro). */
    const objetivo = (): Vista => {
      const p = ultimas.current;
      if (p.reducido || !p.abierta || !p.vistaAbierta) return VISTA_SALA;
      return p.vistaAbierta;
    };

    const pintar = (ahora: number) => {
      cuadro = 0;
      const d = director.current;
      if (!vivo || !d) return;
      const bruto = (ahora - anterior) / 1000;
      const dt = Math.min(bruto, 1 / 20);
      anterior = ahora;
      const p = ultimas.current;
      tamano();
      const ancho = canvas.clientWidth;
      const alto = canvas.clientHeight;

      if (!p.intro && d.enIntro) d.saltarIntro();
      const activa = zonaPorId(p.activa);
      const abierta = zonaPorId(p.abierta);
      const l = p.linterna.estado;
      const conLinterna = alumbra(l, ahora) && !abierta;
      const luz = d.actualizar(dt, {
        estanteriaActiva: activa?.estanteria ?? null,
        zonaActiva: Boolean(activa),
        linterna: conLinterna,
      });

      // Cámara: la de la intro mientras dura; después, viajes de 700 ms con la curva «pesada» (cortes con
      // movimiento reducido, que además nunca se acerca).
      let moviendo = false;
      let parallaxIntro: readonly [number, number] = [0, 0];
      if (d.enIntro) {
        const c = camaraIntro(d.progresoIntro * INTRO.fin);
        s.vista = limitarVista(c.vista, ancho, alto);
        parallaxIntro = c.parallax;
        s.destino = VISTA_SALA;
        s.viaje = null;
        moviendo = true;
      } else {
        const meta = objetivo();
        if (!mismaVista(meta, s.destino)) {
          s.viaje = { desde: s.vista, hasta: meta, inicio: ahora, duracion: p.reducido ? 0 : DURACION_VIAJE_MS };
          s.destino = meta;
        }
        if (s.viaje) {
          const punto = puntoDelViaje(s.viaje, ahora);
          s.vista = limitarVista(punto.vista, ancho, alto);
          if (punto.terminado) s.viaje = null;
          else moviendo = true;
        } else s.vista = limitarVista(s.destino, ancho, alto);
      }

      // Parallax con el ratón (nunca con movimiento reducido ni con una zona abierta) y el de la intro.
      const k = p.reducido ? 1 : 1 - Math.exp(-4.2 * dt);
      const par = !p.reducido && !abierta && !d.enIntro ? s.puntero : [0, 0];
      const metaPar: [number, number] = [-(par[0] ?? 0) * 0.004, (par[1] ?? 0) * 0.0025 + parallaxIntro[1]];
      const movPar = Math.abs(metaPar[0] - s.parallax[0]) + Math.abs(metaPar[1] - s.parallax[1]);
      s.parallax = d.enIntro
        ? metaPar
        : [s.parallax[0] + (metaPar[0] - s.parallax[0]) * k, s.parallax[1] + (metaPar[1] - s.parallax[1]) * k];

      // Rótulos ajenos: se apagan al abrir y vuelven al cerrar (instantáneo con movimiento reducido).
      const metaSolo = abierta ? 1 : 0;
      const movSolo = Math.abs(metaSolo - s.solo);
      s.solo = p.reducido ? metaSolo : s.solo + (metaSolo - s.solo) * (1 - Math.exp(-9 * dt));
      if (movSolo > 1e-3) moviendo = true;

      // Linterna: sigue a su objetivo con un retardo corto (instantánea con movimiento reducido).
      const metaLinterna = puntoLinterna(l, ahora);
      const movLinterna = Math.abs(metaLinterna[0] - s.linterna[0]) + Math.abs(metaLinterna[1] - s.linterna[1]);
      s.linterna = seguir(s.linterna, metaLinterna, p.reducido ? 1 : 1 - Math.exp(-16 * dt));

      // La fila de la zona activa (o de la última, mientras se apaga) no pasa del reposo en toda la imagen: lo
      // que sube de ahí solo se ve dentro de la zona.
      if (activa) s.iluminada = activa.id;
      const iluminada = zonaPorId(s.iluminada);
      const tope = VARIANTES_LUZ[d.variante].reposo;
      const cuerpo = (nivel: number) => Math.min(1, Math.max(0, nivel / tope));
      const niveles = ORDEN_ESTANTERIAS.map((e) => luz.tubos[e]);
      const fila = iluminada && !d.enIntro ? ORDEN_ESTANTERIAS.indexOf(iluminada.estanteria) : -1;
      const extra = fila >= 0 ? Math.max(0, (niveles[fila] ?? 0) - tope) : 0;
      if (fila >= 0) niveles[fila] = Math.min(niveles[fila] ?? 0, tope);
      const r = iluminada ? RECTS.find((z) => z.id === iluminada.id)?.rect : undefined;
      const [vw, vh] = ventanaVisible(ancho, alto, s.vista.zoom);

      compositor.pintar({
        centro: s.vista.centro,
        visible: [vw, vh],
        parallax: s.parallax,
        linterna: s.linterna,
        linternaNivel: luz.linterna,
        ...(() => {
          const radio = radioGuia(l, ahora);
          const guiada = radio === null ? null : conoDeZona(radio);
          return {
            linternaCono: guiada?.cono ?? ([LINTERNA.nucleo, LINTERNA.borde] as const),
            linternaFuerza: guiada?.fuerza ?? LINTERNA.fuerza,
          };
        })(),
        resolucion: [canvas.width, canvas.height],
        tubos: [niveles[0] ?? 0, niveles[1] ?? 0, niveles[2] ?? 0],
        tubosResplandor: [luz.tubos.izquierda, luz.tubos.centro, luz.tubos.derecha],
        tinte: tinteDe(d.variante),
        ambiente: luz.ambiente,
        calidas: luz.calidas,
        rotulos: luz.rotulos,
        // En la intro, cada cuerpo enciende sus rótulos con su fila de tubos (nunca antes que la sala, I5).
        rotulosCuerpo: d.enIntro
          ? [cuerpo(luz.tubos.izquierda), cuerpo(luz.tubos.centro), cuerpo(luz.tubos.derecha)]
          : [1, 1, 1],
        rectActivo: [r?.x ?? 0, r?.y ?? 0, r?.ancho ?? 0, r?.alto ?? 0],
        filaActiva: fila,
        extra,
        acento: luz.acento,
        soloRotuloActivo: s.solo,
        tiempo: (ahora / 1000) % 100,
      });

      fotogramas.push(bruto);
      if (fotogramas.length > 240) fotogramas.shift();
      if (!listo) {
        listo = true;
        ultimas.current.onListo();
      }
      if (!d.enIntro && !introAvisada) {
        introAvisada = true;
        ultimas.current.onIntroFin();
      }
      if (
        p.vigilar &&
        (vigiaRapido(fotogramas, p.visible, ahora) || vigia(fotogramas, !d.enIntro && p.visible, ahora))
      ) {
        ultimas.current.onFallo('lento');
        return;
      }
      // Con el dedo recién levantado la luz se mantiene y luego se apaga: hay que seguir pintando hasta entonces.
      const dedo = l.origen === 'tactil' && l.soltadoEn !== null && ahora - l.soltadoEn < 1600;
      const quieto =
        d.enReposo && !moviendo && movPar < 1e-5 && movLinterna < 1e-5 && !dedo && ahora - s.ultimoPuntero > 400;
      if (!quieto) solicitar();
    };
    const solicitar = () => {
      if (!cuadro && vivo) cuadro = requestAnimationFrame(pintar);
    };
    pedir.current = solicitar;

    // ── Puntero (ratón, lápiz y dedo): linterna, parallax, zona apuntada y clic ──────────────────────────────
    const enImagen = (e: PointerEvent | MouseEvent) => {
      const caja = canvas.getBoundingClientRect();
      const x = e.clientX - caja.left;
      const y = e.clientY - caja.top;
      s.puntero = [(x / Math.max(1, caja.width)) * 2 - 1, (y / Math.max(1, caja.height)) * 2 - 1];
      return aImagen(x, y);
    };
    const apuntar = (id: string | null) => {
      if (id === s.apuntada) return;
      s.apuntada = id;
      canvas.style.cursor = id ? 'pointer' : '';
      ultimas.current.onApuntar(id);
    };
    const mover = (e: PointerEvent) => {
      const punto = enImagen(e);
      const origen = origenDe(e.pointerType);
      ultimas.current.linterna.enviar({ tipo: 'mover', origen, punto, t: performance.now() });
      if (origen !== 'tactil') apuntar(zonaEn(punto[0], punto[1]));
      s.ultimoPuntero = performance.now();
      solicitar();
    };
    const bajar = (e: PointerEvent) => {
      const punto = enImagen(e);
      ultimas.current.linterna.enviar({ tipo: 'bajar', origen: origenDe(e.pointerType), punto, t: performance.now() });
      s.ultimoPuntero = performance.now();
      solicitar();
    };
    const subir = (e: PointerEvent) => {
      ultimas.current.linterna.enviar({ tipo: 'subir', origen: origenDe(e.pointerType), t: performance.now() });
      solicitar();
    };
    const salir = (e: PointerEvent) => {
      ultimas.current.linterna.enviar({ tipo: 'salir', origen: origenDe(e.pointerType), t: performance.now() });
      s.puntero = [0, 0];
      apuntar(null);
      solicitar();
    };
    const clic = (e: MouseEvent) => {
      const [u, v] = enImagen(e);
      const id = zonaEn(u, v);
      if (id) ultimas.current.onElegir(id);
    };
    const perdido = (e: Event) => {
      e.preventDefault();
      ultimas.current.onFallo('contexto');
    };
    canvas.addEventListener('pointermove', mover);
    canvas.addEventListener('pointerdown', bajar);
    canvas.addEventListener('pointerup', subir);
    canvas.addEventListener('pointercancel', subir);
    canvas.addEventListener('pointerleave', salir);
    canvas.addEventListener('click', clic);
    canvas.addEventListener('webglcontextlost', perdido);
    addEventListener('resize', solicitar);
    const quitarLinterna = ultimas.current.linterna.suscribir(solicitar);

    // ── Pases horneados ──────────────────────────────────────────────────────────────────────────────────
    // Se suben al tamaño que pide la pantalla (pases.ts): 1920 en DPR 1, 2560 en DPR 2 y los ligeros a la mitad.
    const anchoFisico = canvas.clientWidth * Math.min(window.devicePixelRatio || 1, DPR_MAXIMO);
    Promise.all(UNIDADES.map((pase) => descargarPase(urlVista(archivoPase(pase)), tamanoSubida(pase, anchoFisico))))
      .then((imagenes) => {
        if (!vivo) {
          for (const i of imagenes) i.close();
          return;
        }
        compositor.subir(Object.fromEntries(UNIDADES.map((pase, i) => [pase, imagenes[i] ?? null])));
        const p = ultimas.current;
        // Un solo reloj: si la intro del póster ya va por t, el director empieza en t (y sin intro si ya acabó).
        const transcurrido =
          p.introDesde === null ? Number.POSITIVE_INFINITY : (performance.now() - p.introDesde) / 1000;
        const conIntro = p.intro && transcurrido < INTRO.fin;
        const d = new Director({ intro: conIntro, reducido: p.reducido, variante: p.luz });
        if (conIntro) d.adelantar(transcurrido);
        director.current = d;
        anterior = performance.now();
        solicitar();
      })
      .catch(() => {
        if (vivo) ultimas.current.onFallo('vistas');
      });

    return () => {
      vivo = false;
      cancelAnimationFrame(cuadro);
      quitarLinterna();
      canvas.removeEventListener('pointermove', mover);
      canvas.removeEventListener('pointerdown', bajar);
      canvas.removeEventListener('pointerup', subir);
      canvas.removeEventListener('pointercancel', subir);
      canvas.removeEventListener('pointerleave', salir);
      canvas.removeEventListener('click', clic);
      canvas.removeEventListener('webglcontextlost', perdido);
      removeEventListener('resize', solicitar);
      compositor.liberar();
      director.current = null;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, []);

  // Otra luz u otra preferencia de movimiento: director nuevo, ya sin intro (cualquier clic la habría saltado).
  const { luz, reducido } = props;
  const previas = useRef({ luz, reducido });
  useEffect(() => {
    const antes = previas.current;
    previas.current = { luz, reducido };
    if ((antes.luz === luz && antes.reducido === reducido) || !director.current) return;
    director.current = new Director({ intro: false, reducido, variante: luz });
    pedir.current();
  }, [luz, reducido]);

  // Cada cambio de la interfaz pide un fotograma.
  useEffect(() => {
    pedir.current();
  }, [props.activa, props.abierta, props.vistaAbierta, props.intro, props.visible]);

  return <canvas ref={lienzo} className="armeria-b" data-visible={props.visible} />;
}
