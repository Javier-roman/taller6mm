// Póster de La Armería: la composición en reposo de la sala (Cycles) como <img> en el HTML inicial, con las
// zonas clicables encima. Es el primer pintado (LCP), la vista ligera y la caída de los niveles B y A.
//
// Alternativas ligeras de la S3 (sin WebGL):
// - Linterna: el póster horneado con «Más luz» a través de un círculo suave (luz real de la sala, sin haz en el aire,
//   ADR-0002). Se descarga la primera vez que se enciende; con teclado, el círculo cubre la zona enfocada.
// - Apertura: la lámina entera (imagen, zonas y huecos) se acerca a la zona abierta con una transformación CSS
//   (misma vista que el nivel B, apertura.ts), así que zonas y sockets siguen en su sitio.
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { transformacionPoster, type Vista } from './apertura.ts';
import type { Luz } from './estado.ts';
import {
  alumbra,
  type ControlLinterna,
  type EventoLinterna,
  MANTENER_TACTIL_MS,
  origenDe,
  puntoLinterna,
  radioGuia,
} from './linterna.ts';
import { SOCKETS } from './sockets.ts';
import type { Acciones } from './useArmeria.ts';
import { posterDe } from './vistas.ts';
import { ZONAS } from './zonas.ts';

export const TEXTO_ALTERNATIVO =
  'La Armería en penumbra: tres cuerpos de compactus verde oliva sobre raíles. A la izquierda, Catálogo (armero de réplicas y almacén de accesorios); en el centro, la vitrina de la comunidad y el banco de trabajo con su flexo; a la derecha, Mercado (tablón, mostrador de tiendas, manuales y taquilla).';

export interface PosterProps {
  acciones: Pick<Acciones, 'apuntar' | 'abrir'>;
  /** Penumbra (por defecto) o «Más luz»: cada una tiene su póster horneado. */
  luz?: Luz;
  /** Una escena (B o A) ya pinta por encima: el póster se queda debajo, sin zonas ni efectos. */
  oculto?: boolean;
  /** Zona destacada (puntero, foco o hoja abierta): el póster atenúa el resto de la sala. */
  activa?: string | null;
  /** Linterna compartida con el nivel B (linterna.ts). */
  linterna?: ControlLinterna;
  /** Con una hoja abierta, la vista de su zona (null: plano general; con movimiento reducido no se acerca). */
  apertura?: Vista | null;
  /** Hay una hoja abierta (con o sin acercamiento). */
  abierta?: boolean;
  /** Zona con el foco del teclado en la barra: solo ella lleva el recuadro de cota (crítica S3, I8). */
  foco?: string | null;
}

export function Poster({
  acciones,
  luz = 'penumbra',
  oculto = false,
  activa = null,
  linterna,
  apertura = null,
  abierta = false,
  foco = null,
}: PosterProps) {
  const poster = posterDe(luz);
  const masLuz = posterDe('mas-luz');
  // El póster con «Más luz» solo se pide cuando la linterna se enciende por primera vez (no pesa en el LCP).
  const [pedirMasLuz, setPedirMasLuz] = useState(false);
  const lienzo = useRef<HTMLDivElement>(null);
  const capa = useRef<HTMLDivElement>(null);
  // Con «Más luz» no hay nada más claro que descubrir, y con una hoja abierta la linterna se apaga (como en B).
  const linternaUtil = Boolean(linterna) && luz === 'penumbra' && !oculto;
  const linternaPosible = linternaUtil && !abierta;

  useEffect(() => {
    if (!linterna || !linternaUtil) {
      capa.current?.setAttribute('data-encendida', 'false');
      return;
    }
    let reloj = 0;
    const aplicar = () => {
      const el = capa.current;
      if (!el) return;
      const ahora = performance.now();
      const e = linterna.estado;
      const encendida = linternaPosible && alumbra(e, ahora);
      const [x, y] = puntoLinterna(e, ahora);
      el.style.setProperty('--linterna-x', `${(x * 100).toFixed(2)}%`);
      el.style.setProperty('--linterna-y', `${(y * 100).toFixed(2)}%`);
      const radio = radioGuia(e, ahora);
      if (radio !== null && lienzo.current)
        el.style.setProperty('--linterna-radio', `${(radio * lienzo.current.clientWidth).toFixed(0)}px`);
      else el.style.removeProperty('--linterna-radio');
      el.setAttribute('data-encendida', String(encendida));
      if (encendida) setPedirMasLuz(true);
      // Con el dedo recién levantado, otra comprobación cuando acabe el tiempo de cortesía.
      clearTimeout(reloj);
      if (e.origen === 'tactil' && e.soltadoEn !== null)
        reloj = window.setTimeout(aplicar, Math.max(0, e.soltadoEn + MANTENER_TACTIL_MS - ahora) + 16);
    };
    aplicar();
    const quitar = linterna.suscribir(aplicar);
    return () => {
      quitar();
      clearTimeout(reloj);
    };
  }, [linterna, linternaUtil, linternaPosible]);

  /** Evento de puntero → evento de linterna en coordenadas de la imagen (la caja ya incluye la transformación). */
  const enviar = (ev: PointerEvent<HTMLDivElement>, tipo: 'mover' | 'bajar' | 'subir' | 'salir') => {
    if (!linterna || !lienzo.current) return;
    const caja = lienzo.current.getBoundingClientRect();
    const origen = origenDe(ev.pointerType);
    const t = performance.now();
    const punto = [
      (ev.clientX - caja.left) / Math.max(1, caja.width),
      (ev.clientY - caja.top) / Math.max(1, caja.height),
    ] as const;
    const evento: EventoLinterna =
      tipo === 'mover' || tipo === 'bajar' ? { tipo, origen, punto, t } : { tipo, origen, t };
    linterna.enviar(evento);
  };

  // Variables de la apertura por CSSOM, no con el atributo `style`: la CSP de la portada (hashes, sin
  // 'unsafe-inline') bloquea los atributos de estilo que llegan en el HTML.
  const vista = apertura && !oculto ? apertura : null;
  useEffect(() => {
    const el = lienzo.current;
    if (!el) return;
    const t = transformacionPoster(vista ?? { centro: [0.5, 0.5], zoom: 1 });
    el.style.setProperty('--apertura-escala', t.escala.toFixed(4));
    el.style.setProperty('--apertura-dx', t.dx.toFixed(4));
    el.style.setProperty('--apertura-dy', t.dy.toFixed(4));
  }, [vista]);

  return (
    <div
      className="armeria-poster"
      data-oculto={oculto}
      data-hay-activa={activa !== null}
      aria-hidden={oculto || undefined}
    >
      <div
        ref={lienzo}
        className="armeria-poster__lienzo"
        data-abierta={Boolean(apertura) && !oculto}
        onPointerMove={(e) => enviar(e, 'mover')}
        onPointerDown={(e) => enviar(e, 'bajar')}
        onPointerUp={(e) => enviar(e, 'subir')}
        onPointerCancel={(e) => enviar(e, 'subir')}
        onPointerLeave={(e) => enviar(e, 'salir')}
      >
        <img
          className="armeria-poster__imagen"
          src={poster.src}
          srcSet={poster.srcSet}
          sizes="100vw"
          width={poster.ancho}
          height={poster.alto}
          alt={TEXTO_ALTERNATIVO}
          fetchPriority="high"
          decoding="async"
        />
        {/* Sala apagada de la intro de primera visita (solo con `data-armeria-intro`): se enciende cuerpo a cuerpo. */}
        <div className="armeria-poster__apagada" aria-hidden="true">
          {/* Respaldo de la sala apagada horneada: el mismo póster (misma petición) muy oscurecido. */}
          <img
            className="armeria-poster__apagada-filtro"
            src={poster.src}
            srcSet={poster.srcSet}
            sizes="100vw"
            width={poster.ancho}
            height={poster.alto}
            alt=""
            decoding="async"
          />
        </div>
        {/* Linterna del póster: la misma sala horneada con más luz, vista a través de un círculo suave. */}
        <div ref={capa} className="armeria-poster__linterna" data-encendida="false" aria-hidden="true">
          {pedirMasLuz ? (
            <img
              className="armeria-poster__imagen"
              src={masLuz.src}
              srcSet={masLuz.srcSet}
              sizes="100vw"
              width={masLuz.ancho}
              height={masLuz.alto}
              alt=""
              decoding="async"
            />
          ) : null}
        </div>
        {/* Zonas clicables para ratón: fuera del árbol de accesibilidad y del tabulador. El teclado y los
            lectores de pantalla usan los mismos enlaces, con su nombre, en la navegación. */}
        <div className="armeria-poster__zonas" aria-hidden="true">
          {ZONAS.map((zona) => (
            <a
              key={zona.id}
              href={zona.ruta}
              className="armeria-poster__zona"
              data-zona={zona.id}
              data-activa={zona.id === activa}
              data-foco={zona.id === foco && !abierta}
              tabIndex={-1}
              onPointerEnter={() => acciones.apuntar(zona.id)}
              onPointerLeave={() => acciones.apuntar(null)}
              onClick={(e) => {
                e.preventDefault();
                acciones.abrir(zona.id);
              }}
            >
              <span className="armeria-poster__zona-nombre">{zona.nombre}</span>
            </a>
          ))}
        </div>
        {/* Huecos de las réplicas: vacíos hasta que haya imágenes reales (sockets.ts). Sin siluetas de relleno. */}
        <div className="armeria-poster__sockets" aria-hidden="true">
          {SOCKETS.map((socket) => (
            <span
              key={socket.id}
              className="armeria-poster__socket"
              data-socket={socket.id}
              data-vacio={socket.replicaId === null}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
