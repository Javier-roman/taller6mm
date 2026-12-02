// La Armería (inicio). Isla de Astro: el servidor pinta el póster y la navegación en el HTML inicial; el
// navegador la hidrata en reposo (`client:idle`). En escritorio con WebGL2, el nivel B (2,5D re-iluminable) se
// carga con import() por encima del póster y cae a él si algo falla (ADR-0002). El nivel A (3D) llegará después
// con la misma interfaz: intro, linterna y apertura ya hablan en términos de vista, director y linterna comunes.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { type Hueco, transformacionPoster, type Vista, vistaApertura } from './apertura.ts';
import { ASPECTO_POSTER, ENCUADRE_POSTER, rectZona } from './camara.ts';
import { INTRO } from './director.ts';
import { zonaActiva } from './estado.ts';
import { InterfazArmeria } from './Interfaz.tsx';
import { enIntro, VISTA_INICIO_INTRO } from './intro.ts';
import { Poster } from './Poster.tsx';
import { useArmeria } from './useArmeria.ts';
import { zonaPorId } from './zonas.ts';

const EscenaB = lazy(() => import('./EscenaB.tsx'));

/** Qué parte de la pantalla tapan la cabecera, la barra de zonas y la hoja abierta (fracciones 0–1). */
function medirHueco(raiz: HTMLElement): Hueco {
  const caja = raiz.getBoundingClientRect();
  const ancho = Math.max(1, caja.width);
  const alto = Math.max(1, caja.height);
  const cabecera = raiz.querySelector('.armeria__cabecera')?.getBoundingClientRect();
  const nav = raiz.querySelector('.armeria__nav')?.getBoundingClientRect();
  const hoja = raiz.querySelector('.armeria__hoja')?.getBoundingClientRect();
  let izquierda = 0;
  let derecha = 0;
  if (hoja) {
    const centroHoja = hoja.left + hoja.width / 2 - caja.left;
    if (centroHoja > ancho / 2) derecha = (caja.right - hoja.left) / ancho;
    else izquierda = (hoja.right - caja.left) / ancho;
  }
  // En pantallas estrechas la hoja va abajo y tapa casi todo: no hay hueco al lado, solo se queda el plano general.
  if (hoja && hoja.width > ancho * 0.8) return { izquierda: 0, derecha: 0, arriba: 0, abajo: 1 };
  return {
    izquierda,
    derecha,
    arriba: cabecera ? (cabecera.bottom - caja.top) / alto : 0,
    abajo: nav ? (caja.bottom - nav.top) / alto : 0,
  };
}

export default function Armeria() {
  const { estado, acciones, linterna } = useArmeria();
  const raiz = useRef<HTMLDivElement>(null);
  const [vistaAbierta, setVistaAbierta] = useState<Vista | null>(null);
  const activa = zonaActiva(estado);

  // Vista de la zona abierta: se mide después de pintar la hoja (su lado y su ancho mandan) y al cambiar el tamaño.
  useEffect(() => {
    const zona = zonaPorId(estado.abierta);
    const el = raiz.current;
    if (!zona || !el || estado.reducido) {
      setVistaAbierta(null);
      return;
    }
    const calcular = () => {
      const hueco = medirHueco(el);
      if (hueco.abajo >= 1) {
        setVistaAbierta(null);
        return;
      }
      setVistaAbierta(
        vistaApertura(rectZona(zona, ENCUADRE_POSTER, ASPECTO_POSTER), el.clientWidth, el.clientHeight, hueco),
      );
    };
    calcular();
    addEventListener('resize', calcular);
    return () => removeEventListener('resize', calcular);
  }, [estado.abierta, estado.reducido]);

  // Momentos y cámara de la intro para su versión CSS (póster): una sola fuente (director.ts e intro.ts). Por CSSOM: la
  // CSP de la portada bloquea los atributos `style` del HTML.
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const camara = transformacionPoster(VISTA_INICIO_INTRO);
    const variables: Record<string, string> = {
      '--intro-duracion': `${INTRO.fin}s`,
      '--intro-izquierda': `${INTRO.inicioTubos}s`,
      '--intro-centro': `${INTRO.inicioTubos + INTRO.separacion}s`,
      '--intro-derecha': `${INTRO.inicioTubos + 2 * INTRO.separacion}s`,
      '--intro-escala': camara.escala.toFixed(4),
      '--intro-dx': camara.dx.toFixed(4),
      '--intro-dy': camara.dy.toFixed(4),
    };
    for (const [nombre, valor] of Object.entries(variables)) el.style.setProperty(nombre, valor);
  }, []);

  const conB = estado.nivel === 'b';
  // Durante la intro del póster, el nivel B (si llega tarde) espera oculto para no taparla.
  const bVisible = conB && estado.escenaLista && estado.intro !== 'poster';
  return (
    <InterfazArmeria estado={estado} acciones={acciones} escenaActiva={bVisible} raizRef={raiz}>
      <Poster
        acciones={acciones}
        luz={estado.luz}
        activa={activa}
        oculto={bVisible}
        linterna={linterna}
        apertura={vistaAbierta}
        abierta={estado.abierta !== null}
      />
      {conB ? (
        <Suspense fallback={null}>
          <EscenaB
            luz={estado.luz}
            reducido={estado.reducido}
            activa={activa}
            abierta={estado.abierta}
            vistaAbierta={vistaAbierta}
            intro={estado.intro === 'esperando' || estado.intro === 'escena'}
            linterna={linterna}
            vigilar={!new URLSearchParams(location.search).has('nivel')}
            visible={bVisible}
            onListo={acciones.escenaLista}
            onFallo={acciones.escenaFallo}
            onIntroFin={acciones.introTerminada}
            onApuntar={acciones.apuntar}
            onElegir={acciones.abrir}
          />
        </Suspense>
      ) : null}
      {/* Telón de la intro: negro hasta que se encienden los tubos. Solo decorado: no tapa la interfaz ni el foco. */}
      <div className="armeria__telon" aria-hidden="true" data-activo={enIntro(estado.intro)} />
    </InterfazArmeria>
  );
}
