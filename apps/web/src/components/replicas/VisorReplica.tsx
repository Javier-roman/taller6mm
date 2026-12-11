// Visor de la ficha de réplica (isla React, `client:visible`). Muestra UNA sola cosa a la vez (ADR-0009: 2D y 3D nunca se
// mezclan): las vistas 2D (WebP, alternativa ligera y lo que sale en el HTML del servidor) o el modelo 3D, que se carga con
// `import()` perezoso (three.js y Meshopt no pesan en la página hasta que hacen falta). Vuelve a 2D si el navegador no admite
// WebGL2, si la carga falla o si la persona lo prefiere. Teclado: flechas giran, +/− amplían, 0 restablece.
import { Boton, InsigniaFidelidad } from '@taller6mm/ui/componentes';
import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import { ESCENARIO } from './escenario';
import './escenario.css';
import {
  Ampliar,
  Cubo,
  FlechaAbajo,
  FlechaArriba,
  FlechaDerecha,
  FlechaIzquierda,
  Imagen,
  Reducir,
  Restablecer,
} from './iconos-visor';
import { type Accion, accionDeTecla, anuncio, FACTOR_ZOOM, ORBITA_INICIAL, type Orbita, PASO_GIRO } from './orbita';
import type { VisorHandle } from './visor3d';

export interface VistaVisor {
  id: 'lateral' | 'tres-cuartos' | 'frontal';
  etiqueta: string;
  url: string;
  ancho: number;
  alto: number;
}

export interface VisorReplicaProps {
  nombre: string;
  /** Proporción del escenario: fusil 2:1, pistola 3:2. */
  forma: 'fusil' | 'pistola';
  /** Nivel de fidelidad (T0…), superpuesto en el escenario: la honestidad se dice una vez y a la vista. */
  nivel: 'T0' | 'T1' | 'T2' | 'T3';
  /** Rutas del modelo: completa (escritorio) y reducida (pantallas pequeñas). */
  modelo: { lod0: string; lod1: string };
  /** Vistas 2D en el orden en que se ofrecen; la primera es la inicial. */
  vistas: VistaVisor[];
  /** Carga el 3D por sí solo al hidratarse (si el navegador y las preferencias lo permiten). */
  auto3d?: boolean;
}

type Carga = 'inactiva' | 'cargando' | 'lista' | 'error';
const CLAVE_PREFERENCIA = 't6-visor-modo';

const prefiereMenosMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const pantallaPequena = () => window.matchMedia('(max-width: 767px)').matches;
/** ¿Hay WebGL2? Comprobación barata en un canvas desechable, ANTES de descargar three.js. */
function hayWebGL2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}
const ahorroDeDatos = () => {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return c?.saveData === true;
};

export function VisorReplica({ nombre, forma, nivel, modelo, vistas, auto3d = true }: VisorReplicaProps) {
  const [vista, setVista] = useState(0);
  const [carga, setCarga] = useState<Carga>('inactiva');
  const [aviso, setAviso] = useState<string | null>(null);
  const [anunciado, setAnunciado] = useState('');
  const [autogiro, setAutogiro] = useState(false);
  const [sinWebGL, setSinWebGL] = useState(false);
  const [reducido, setReducido] = useState(false);
  const contenedor = useRef<HTMLDivElement>(null);
  const visor = useRef<VisorHandle | null>(null);
  const orbita = useRef<Orbita>({ ...ORBITA_INICIAL });
  const quiere3d = useRef(false);

  const cerrar3d = useCallback(() => {
    visor.current?.destruir();
    visor.current = null;
    quiere3d.current = false;
  }, []);

  const abrir3d = useCallback(async () => {
    if (visor.current || carga === 'cargando' || !contenedor.current) return;
    setAviso(null);
    setCarga('cargando');
    quiere3d.current = true;
    try {
      if (!hayWebGL2()) {
        setSinWebGL(true);
        setCarga('inactiva');
        quiere3d.current = false;
        setAviso('Tu navegador no admite WebGL2, así que te enseñamos las vistas 2D.');
        return;
      }
      const { crearVisor } = await import('./visor3d');
      const reducir = prefiereMenosMovimiento();
      const handle = await crearVisor({
        contenedor: contenedor.current,
        url: pantallaPequena() ? modelo.lod1 : modelo.lod0,
        movimientoReducido: reducir,
        escenario: ESCENARIO,
        forma,
        alListo: () => undefined,
        alError: () => undefined,
        alDetenerGiro: () => setAutogiro(false),
      });
      // Si mientras tanto se cerró el visor (cambio a 2D), se libera.
      if (!quiere3d.current) {
        handle.destruir();
        return;
      }
      visor.current = handle;
      orbita.current = { ...ORBITA_INICIAL };
      setAutogiro(!reducir);
      setCarga('lista');
      try {
        localStorage.removeItem(CLAVE_PREFERENCIA);
      } catch {
        // Sin almacenamiento: no pasa nada.
      }
    } catch {
      quiere3d.current = false;
      setCarga('error');
      setAviso('No se ha podido cargar el modelo 3D. Te enseñamos las vistas 2D.');
    }
  }, [carga, modelo.lod0, modelo.lod1]);

  // Tras hidratar: preferencias del usuario y, si procede, carga automática del 3D cuando el navegador está libre.
  useEffect(() => {
    setReducido(prefiereMenosMovimiento());
    let prefiere2d = false;
    try {
      prefiere2d = localStorage.getItem(CLAVE_PREFERENCIA) === '2d';
    } catch {
      // Sin almacenamiento.
    }
    if (!auto3d || prefiere2d || ahorroDeDatos()) return;
    const arrancar = () => void abrir3d();
    // Safari no tiene requestIdleCallback: se sustituye por un plazo corto.
    const ric = (window as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number })
      .requestIdleCallback;
    if (ric) {
      const id = ric(arrancar, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(arrancar, 300);
    return () => clearTimeout(id);
    // Solo al montar: `abrir3d` cambia con `carga` y no debe relanzar la carga automática.
  }, []);

  useEffect(() => cerrar3d, [cerrar3d]);

  const en3d = carga === 'lista';

  function activar2d() {
    cerrar3d();
    setCarga('inactiva');
    setAutogiro(false);
    try {
      localStorage.setItem(CLAVE_PREFERENCIA, '2d');
    } catch {
      // Sin almacenamiento.
    }
  }

  function accion(a: Accion) {
    const h = visor.current;
    if (!h) return;
    orbita.current = h.aplicarAccion(a);
    setAnunciado(anuncio(a, orbita.current));
  }

  function alTeclado(e: KeyboardEvent<HTMLDivElement>) {
    const a = accionDeTecla(e.key, e.ctrlKey || e.altKey || e.metaKey);
    if (!a) return;
    e.preventDefault();
    accion(a);
  }

  function alternarGiro() {
    const nuevo = !autogiro;
    visor.current?.girarAutomatico(nuevo);
    setAutogiro(nuevo);
    setAnunciado(nuevo ? 'Giro automático activado.' : 'Giro automático detenido.');
  }

  const actual = vistas[vista] ?? vistas[0];
  const cargando = carga === 'cargando';
  const solo = 't6-boton--solo-icono';
  // Las pistolas son más altas que anchas: su lienzo empieza bajo el nivel y el conmutador 3D|2D (así nada las tapa).
  const arriba = forma === 'pistola' ? 'top-[3.75rem]' : 'top-[0]';
  const alto = forma === 'pistola' ? 'h-[calc(100%-8rem)]' : 'h-[calc(100%-4.25rem)]';
  // Un solo grupo de controles visible por modo; el otro no está en el árbol (no se mezclan los dos modos).
  return (
    <div className="flex flex-col gap-3" data-visor={en3d ? '3d' : '2d'} data-carga={carga}>
      <div className="t6-escenario" data-escenario={ESCENARIO} data-forma={forma} data-visor-modo={en3d ? '3d' : '2d'}>
        {actual ? (
          <img
            src={actual.url}
            width={actual.ancho}
            height={actual.alto}
            alt={`${nombre}: vista ${actual.etiqueta.toLowerCase()}, imagen ilustrativa sin medidas`}
            className={
              en3d ? 'hidden' : `absolute inset-x-[0] ${arriba} bottom-[4.25rem] w-full object-contain p-[2%] ${alto}`
            }
            decoding="async"
            data-vista2d={actual.id}
          />
        ) : null}
        {/* El contenedor 3D existe mientras se carga (necesita tamaño) pero no se ve ni se enfoca hasta estar listo. */}
        <div
          ref={contenedor}
          tabIndex={en3d ? 0 : -1}
          role="application"
          aria-roledescription="visor 3D"
          aria-label={`Modelo 3D ilustrativo de ${nombre}. Con el visor enfocado, las flechas giran el modelo, más y menos lo amplían y cero restablece la vista.`}
          aria-hidden={en3d ? undefined : true}
          onKeyDown={alTeclado}
          className={
            en3d
              ? `absolute inset-x-[0] ${arriba} bottom-[4.25rem] touch-pan-y cursor-grab`
              : `invisible pointer-events-none absolute inset-x-[0] ${arriba} bottom-[4.25rem]`
          }
          data-visor-3d={en3d ? 'listo' : 'oculto'}
        />

        <div className="t6-escenario__nivel">
          <InsigniaFidelidad nivel={nivel} />
        </div>

        <fieldset className="t6-escenario__modo">
          <legend className="t6-sr">Modo de visualización</legend>
          <Boton
            variante="fantasma"
            icono={<Cubo />}
            aria-label="Ver en 3D"
            aria-pressed={en3d || cargando}
            aria-disabled={sinWebGL || undefined}
            title={sinWebGL ? 'Tu navegador no admite WebGL2' : undefined}
            onClick={() => {
              if (!sinWebGL && !en3d) void abrir3d();
            }}
          >
            3D
          </Boton>
          <Boton variante="fantasma" icono={<Imagen />} aria-label="Ver en 2D" aria-pressed={!en3d} onClick={activar2d}>
            2D
          </Boton>
        </fieldset>

        {cargando ? (
          <p className="absolute inset-x-[0] bottom-16 text-center text-s text-niebla" role="status">
            Cargando el modelo 3D…
          </p>
        ) : null}

        {en3d ? (
          <fieldset className="t6-escenario__barra">
            <legend className="t6-sr">Controles del visor 3D</legend>
            <Boton
              className={solo}
              icono={<FlechaIzquierda />}
              aria-label="Girar a la izquierda"
              onClick={() => accion({ tipo: 'girar', dAzimut: -PASO_GIRO, dPolar: 0 })}
            >
              <span className="t6-sr">Girar a la izquierda</span>
            </Boton>
            <Boton
              className={solo}
              icono={<FlechaDerecha />}
              aria-label="Girar a la derecha"
              onClick={() => accion({ tipo: 'girar', dAzimut: PASO_GIRO, dPolar: 0 })}
            >
              <span className="t6-sr">Girar a la derecha</span>
            </Boton>
            <Boton
              className={solo}
              icono={<FlechaArriba />}
              aria-label="Girar hacia arriba"
              onClick={() => accion({ tipo: 'girar', dAzimut: 0, dPolar: -PASO_GIRO })}
            >
              <span className="t6-sr">Girar hacia arriba</span>
            </Boton>
            <Boton
              className={solo}
              icono={<FlechaAbajo />}
              aria-label="Girar hacia abajo"
              onClick={() => accion({ tipo: 'girar', dAzimut: 0, dPolar: PASO_GIRO })}
            >
              <span className="t6-sr">Girar hacia abajo</span>
            </Boton>
            <span className="t6-escenario__sep" aria-hidden="true" />
            <Boton
              className={solo}
              icono={<Ampliar />}
              aria-label="Ampliar"
              onClick={() => accion({ tipo: 'zoom', factor: FACTOR_ZOOM })}
            >
              <span className="t6-sr">Ampliar</span>
            </Boton>
            <Boton
              className={solo}
              icono={<Reducir />}
              aria-label="Reducir"
              onClick={() => accion({ tipo: 'zoom', factor: 1 / FACTOR_ZOOM })}
            >
              <span className="t6-sr">Reducir</span>
            </Boton>
            <Boton
              className={solo}
              icono={<Restablecer />}
              aria-label="Restablecer la vista"
              onClick={() => accion({ tipo: 'reiniciar' })}
            >
              <span className="t6-sr">Restablecer la vista</span>
            </Boton>
            {!reducido ? (
              <>
                <span className="t6-escenario__sep" aria-hidden="true" />
                {/* Etiqueta fija: lo que cambia es el interruptor, no el texto. */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={autogiro}
                  className="t6-interruptor"
                  onClick={alternarGiro}
                >
                  <span className="t6-interruptor__pista" aria-hidden="true" />
                  Giro automático
                </button>
              </>
            ) : null}
          </fieldset>
        ) : (
          <fieldset className="t6-escenario__barra">
            <legend className="t6-sr">Vistas 2D</legend>
            {vistas.map((v, i) => (
              <Boton key={v.id} aria-pressed={i === vista} onClick={() => setVista(i)}>
                {v.etiqueta}
              </Boton>
            ))}
          </fieldset>
        )}
      </div>

      {aviso ? (
        <p className="t6-mensaje t6-mensaje--desconocido" role="status" data-visor-aviso>
          {aviso}
        </p>
      ) : null}
      <p className="t6-sr" role="status" aria-live="polite">
        {anunciado}
      </p>
    </div>
  );
}
