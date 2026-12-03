// S3 · Interacción: lógica pura de la intro, la linterna, la apertura (cámara 2D) y el vigía de rendimiento.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DURATIONS, EASINGS } from '@taller6mm/ui/tokens';
import { describe, expect, it } from 'vitest';
import {
  CURVA_PESADA,
  curvaBezier,
  DURACION_VIAJE_MS,
  leerBezier,
  limitarVista,
  mezclarVista,
  milisegundos,
  mismaVista,
  puntoDelViaje,
  transformacionPoster,
  VISTA_SALA,
  vistaApertura,
  ZOOM_MAXIMO,
} from './apertura.ts';
import { ASPECTO_POSTER, ENCUADRE_POSTER, rectZona, ventanaVisible } from './camara.ts';
import { Director, INTRO } from './director.ts';
import { type Almacen, CLAVES, nivelInicial } from './estado.ts';
import {
  camaraIntro,
  enIntro,
  guionTelon,
  introAlHidratar,
  marcarIntroVista,
  puedeRecordar,
  quiereIntro,
  VISTA_INICIO_INTRO,
} from './intro.ts';
import {
  alumbra,
  crearControlLinterna,
  LINTERNA_INICIAL,
  MANTENER_TACTIL_MS,
  origenDe,
  puntoLinterna,
  reducirLinterna,
  seguir,
} from './linterna.ts';
import { tamanoSubida } from './pases.ts';
import { crearVigia, crearVigiaRapido, esRenderizadorSoftware } from './vigia.ts';
import { zonaPorId } from './zonas.ts';

const memoria = (): Almacen & { datos: Map<string, string> } => {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (c) => datos.get(c) ?? null,
    setItem: (c, v) => {
      datos.set(c, v);
    },
    removeItem: (c) => {
      datos.delete(c);
    },
  };
};
const bloqueado: Almacen = {
  getItem: () => {
    throw new DOMException('bloqueado', 'SecurityError');
  },
  setItem: () => {
    throw new DOMException('bloqueado', 'SecurityError');
  },
};
/** Safari privado antiguo: setItem no lanza pero no guarda. */
const desmemoriado: Almacen = { getItem: () => null, setItem: () => undefined };

describe('intro de primera visita', () => {
  it('se reproduce una sola vez por visitante', () => {
    const a = memoria();
    expect(quiereIntro({ parametro: null, reducido: false, almacen: a })).toBe(true);
    marcarIntroVista(a);
    expect(a.datos.get(CLAVES.intro)).toBe('1');
    expect(quiereIntro({ parametro: null, reducido: false, almacen: a })).toBe(false);
  });

  it('la prueba de escritura no deja rastro en el almacenamiento', () => {
    const a = memoria();
    expect(puedeRecordar(a)).toBe(true);
    expect([...a.datos.keys()]).toEqual([]);
  });

  it('con movimiento reducido no hay intro, ni forzándola', () => {
    expect(quiereIntro({ parametro: null, reducido: true, almacen: memoria() })).toBe(false);
    expect(quiereIntro({ parametro: '1', reducido: true, almacen: memoria() })).toBe(false);
  });

  it('sin almacenamiento (bloqueado o que no guarda) no se repite en cada visita: no hay intro', () => {
    expect(quiereIntro({ parametro: null, reducido: false, almacen: null })).toBe(false);
    expect(quiereIntro({ parametro: null, reducido: false, almacen: bloqueado })).toBe(false);
    expect(quiereIntro({ parametro: null, reducido: false, almacen: desmemoriado })).toBe(false);
    expect(() => marcarIntroVista(bloqueado)).not.toThrow();
  });

  it('?intro=1 la fuerza y ?intro=0 la quita', () => {
    const vista = memoria();
    marcarIntroVista(vista);
    expect(quiereIntro({ parametro: '1', reducido: false, almacen: vista })).toBe(true);
    expect(quiereIntro({ parametro: '0', reducido: false, almacen: memoria() })).toBe(false);
  });

  it('el guion previo al pintado decide igual que quiereIntro', () => {
    const guion = guionTelon('/assets/armeria/abc/poster-apagada-1920.webp');
    const casos = [
      { parametro: null, reducido: false, vista: false, almacen: true },
      { parametro: null, reducido: false, vista: true, almacen: true },
      { parametro: '1', reducido: false, vista: true, almacen: true },
      { parametro: '0', reducido: false, vista: false, almacen: true },
      { parametro: null, reducido: true, vista: false, almacen: true },
      { parametro: '1', reducido: true, vista: false, almacen: true },
      { parametro: null, reducido: false, vista: false, almacen: false },
    ];
    for (const c of casos) {
      const a = memoria();
      if (c.vista) marcarIntroVista(a);
      const atributos = new Map<string, string>();
      const entorno = {
        location: { search: c.parametro === null ? '' : `?intro=${c.parametro}` },
        URLSearchParams,
        matchMedia: () => ({ matches: c.reducido }),
        localStorage: c.almacen ? a : bloqueado,
        performance: { now: () => 123 },
        document: {
          documentElement: {
            setAttribute: (k: string, v: string) => atributos.set(k, v),
            style: { setProperty: (k: string, v: string) => atributos.set(k, v) },
          },
        },
      };
      new Function(...Object.keys(entorno), guion)(...Object.values(entorno));
      const esperado = quiereIntro({
        parametro: c.parametro,
        reducido: c.reducido,
        almacen: c.almacen ? a : bloqueado,
      });
      expect(atributos.get('data-armeria-intro') === 'telon', JSON.stringify(c)).toBe(esperado);
      if (esperado) {
        expect(atributos.get('data-armeria-intro-t0')).toBe('123');
        expect(atributos.get('--armeria-sala-apagada')).toBe('url("/assets/armeria/abc/poster-apagada-1920.webp")');
      }
    }
  });

  it('sin sala apagada horneada, el guion no apunta ninguna imagen (el póster oscurecido hace de ella)', () => {
    const atributos = new Map<string, string>();
    const entorno = {
      location: { search: '?intro=1' },
      URLSearchParams,
      matchMedia: () => ({ matches: false }),
      localStorage: memoria(),
      performance: { now: () => 1 },
      document: {
        documentElement: {
          setAttribute: (k: string, v: string) => atributos.set(k, v),
          style: { setProperty: (k: string, v: string) => atributos.set(k, v) },
        },
      },
    };
    new Function(...Object.keys(entorno), guionTelon(null))(...Object.values(entorno));
    expect(atributos.get('data-armeria-intro')).toBe('telon');
    expect(atributos.has('--armeria-sala-apagada')).toBe(false);
    expect(atributos.has('data-armeria-apagada')).toBe(false);
  });

  it('un solo reloj: al hidratar, la intro sigue donde va o ya ha terminado', () => {
    expect(introAlHidratar(null, 500)).toEqual({ fase: 'ninguna', restanteMs: 0 });
    const enCurso = introAlHidratar(100, 1100);
    expect(enCurso.fase).toBe('poster');
    expect(enCurso.restanteMs).toBeCloseTo(INTRO.fin * 1000 - 1000);
    expect(introAlHidratar(100, 100 + INTRO.fin * 1000 + 1).fase).toBe('hecha');
  });

  it('los tiempos y la cámara de la intro del póster (armeria.css) son los de director.ts e intro.ts', () => {
    const css = readFileSync(fileURLToPath(new URL('./armeria.css', import.meta.url)), 'utf8');
    const propiedades = new Map<string, string>();
    for (const m of css.matchAll(/--([a-z-]+):\s*([-\d.]+)/g)) propiedades.set(m[1] ?? '', m[2] ?? '');
    const valor = (nombre: string) => Number.parseFloat(propiedades.get(nombre) ?? 'NaN');
    expect(valor('intro-izquierda')).toBeCloseTo(INTRO.inicioTubos);
    expect(valor('intro-centro')).toBeCloseTo(INTRO.inicioTubos + INTRO.separacion);
    expect(valor('intro-derecha')).toBeCloseTo(INTRO.inicioTubos + 2 * INTRO.separacion);
    expect(valor('intro-camara')).toBeCloseTo(INTRO.fin - INTRO.inicioTubos);
    expect(valor('intro-marca')).toBeCloseTo(INTRO.marca);
    const camara = transformacionPoster(VISTA_INICIO_INTRO);
    expect(valor('intro-escala')).toBeCloseTo(camara.escala, 3);
    expect(valor('intro-dy')).toBeCloseTo(camara.dy, 3);
    expect(camara.dx).toBeCloseTo(0);
  });

  it('las fases que tapan la sala son las de la intro', () => {
    expect(['escena', 'poster'].every((f) => enIntro(f as never))).toBe(true);
    expect(enIntro('ninguna')).toBe(false);
    expect(enIntro('hecha')).toBe(false);
  });

  it('dura 3 s como máximo y la cámara acaba en el plano general', () => {
    expect(INTRO.fin).toBeLessThanOrEqual(3);
    expect(mismaVista(camaraIntro(0).vista, VISTA_INICIO_INTRO)).toBe(true);
    expect(mismaVista(camaraIntro(INTRO.fin).vista, VISTA_SALA)).toBe(true);
    expect(camaraIntro(INTRO.fin).parallax).toEqual([0, 0]);
    // Siempre se retira (el zoom nunca sube) y nunca se acerca más de lo que aguantan los pases.
    let anterior = Number.POSITIVE_INFINITY;
    for (let t = 0; t <= INTRO.fin; t += 0.05) {
      const { zoom } = camaraIntro(t).vista;
      expect(zoom).toBeLessThanOrEqual(anterior + 1e-9);
      expect(zoom).toBeLessThanOrEqual(ZOOM_MAXIMO);
      anterior = zoom;
    }
  });

  it('el director: la intro arranca a oscuras, se puede saltar y sin ella la sala ya está encendida', () => {
    const entrada = { estanteriaActiva: null, zonaActiva: false, linterna: false };
    const d = new Director({ intro: true, reducido: false, variante: 'penumbra' });
    const inicio = d.actualizar(0.01, entrada);
    expect(inicio.tubos.izquierda + inicio.tubos.centro + inicio.tubos.derecha).toBe(0);
    expect(d.enIntro).toBe(true);
    d.saltarIntro();
    expect(d.enIntro).toBe(false);
    expect(d.progresoIntro).toBe(1);
    const reducido = new Director({ intro: true, reducido: true, variante: 'penumbra' });
    expect(reducido.enIntro).toBe(false);
    expect(reducido.luz.tubos.centro).toBeGreaterThan(0);
  });

  it('los tubos se encienden fila a fila: izquierda, centro y derecha', () => {
    const d = new Director({ intro: true, reducido: false, variante: 'penumbra' });
    const entrada = { estanteriaActiva: null, zonaActiva: false, linterna: false };
    const encendidos: string[] = [];
    for (let i = 0; i < 300 && d.enIntro; i++) {
      const luz = d.actualizar(0.01, entrada);
      for (const e of ['izquierda', 'centro', 'derecha'] as const)
        if (luz.tubos[e] > 0 && !encendidos.includes(e)) encendidos.push(e);
    }
    expect(encendidos).toEqual(['izquierda', 'centro', 'derecha']);
  });
});

describe('linterna: una sola abstracción para ratón, dedo y teclado', () => {
  const p = (x: number, y: number) => [x, y] as const;

  it('traduce pointerType', () => {
    expect(origenDe('mouse')).toBe('raton');
    expect(origenDe('touch')).toBe('tactil');
    expect(origenDe('pen')).toBe('lapiz');
    expect(origenDe('')).toBe('raton');
  });

  it('ratón: alumbra mientras está encima y sigue al puntero', () => {
    let e = reducirLinterna(LINTERNA_INICIAL, { tipo: 'mover', origen: 'raton', punto: p(0.2, 0.3), t: 0 });
    expect(alumbra(e, 0)).toBe(true);
    expect(puntoLinterna(e, 0)).toEqual([0.2, 0.3]);
    e = reducirLinterna(e, { tipo: 'subir', origen: 'raton', t: 10 });
    expect(alumbra(e, 10)).toBe(true);
    e = reducirLinterna(e, { tipo: 'salir', origen: 'raton', t: 20 });
    expect(alumbra(e, 20)).toBe(false);
  });

  it('dedo: solo cuenta tocando, y la luz se queda un momento al soltar', () => {
    let e = reducirLinterna(LINTERNA_INICIAL, { tipo: 'mover', origen: 'tactil', punto: p(0.9, 0.9), t: 0 });
    expect(alumbra(e, 0)).toBe(false);
    e = reducirLinterna(e, { tipo: 'bajar', origen: 'tactil', punto: p(0.4, 0.5), t: 100 });
    e = reducirLinterna(e, { tipo: 'mover', origen: 'tactil', punto: p(0.45, 0.55), t: 150 });
    expect(puntoLinterna(e, 150)).toEqual([0.45, 0.55]);
    e = reducirLinterna(e, { tipo: 'subir', origen: 'tactil', t: 200 });
    expect(alumbra(e, 200 + MANTENER_TACTIL_MS - 1)).toBe(true);
    expect(puntoLinterna(e, 300)).toEqual([0.45, 0.55]);
    expect(alumbra(e, 200 + MANTENER_TACTIL_MS + 1)).toBe(false);
  });

  it('un gesto cancelado (salir con el dedo) también mantiene la luz un momento', () => {
    let e = reducirLinterna(LINTERNA_INICIAL, { tipo: 'bajar', origen: 'tactil', punto: p(0.4, 0.5), t: 0 });
    e = reducirLinterna(e, { tipo: 'salir', origen: 'tactil', t: 50 });
    expect(alumbra(e, 60)).toBe(true);
    expect(alumbra(e, 50 + MANTENER_TACTIL_MS + 1)).toBe(false);
  });

  it('teclado: alumbra la zona enfocada; el puntero manda mientras está dentro', () => {
    let e = reducirLinterna(LINTERNA_INICIAL, { tipo: 'guiar', punto: p(0.7, 0.4) });
    expect(alumbra(e, 0)).toBe(true);
    expect(puntoLinterna(e, 0)).toEqual([0.7, 0.4]);
    e = reducirLinterna(e, { tipo: 'mover', origen: 'raton', punto: p(0.1, 0.1), t: 1 });
    expect(puntoLinterna(e, 1)).toEqual([0.1, 0.1]);
    e = reducirLinterna(e, { tipo: 'salir', origen: 'raton', t: 2 });
    expect(puntoLinterna(e, 2)).toEqual([0.7, 0.4]);
    e = reducirLinterna(e, { tipo: 'guiar', punto: null });
    expect(alumbra(e, 3)).toBe(false);
  });

  it('el interruptor la apaga para todos los orígenes y la vuelve a encender', () => {
    let e = reducirLinterna(LINTERNA_INICIAL, { tipo: 'activar', activa: false });
    e = reducirLinterna(e, { tipo: 'mover', origen: 'raton', punto: p(0.5, 0.5), t: 0 });
    e = reducirLinterna(e, { tipo: 'guiar', punto: p(0.5, 0.5) });
    expect(alumbra(e, 0)).toBe(false);
    e = reducirLinterna(e, { tipo: 'activar', activa: true });
    expect(alumbra(e, 0)).toBe(true);
  });

  it('el control avisa a sus oyentes solo cuando algo cambia', () => {
    const control = crearControlLinterna();
    const avisos: boolean[] = [];
    const quitar = control.suscribir((e) => avisos.push(e.activa));
    control.enviar({ tipo: 'activar', activa: true });
    control.enviar({ tipo: 'activar', activa: false });
    quitar();
    control.enviar({ tipo: 'activar', activa: true });
    expect(avisos).toEqual([false]);
    expect(control.estado.activa).toBe(true);
  });

  it('sigue al objetivo con retardo (k < 1) o al instante (k = 1)', () => {
    expect(seguir([0, 0], [1, 1], 1)).toEqual([1, 1]);
    expect(seguir([0, 0], [1, 1], 0.25)).toEqual([0.25, 0.25]);
  });
});

describe('apertura: la cámara avanza hacia la zona abierta', () => {
  it('lee las curvas y duraciones de los tokens', () => {
    expect(leerBezier(EASINGS.pesada)).toEqual([0.7, 0, 0.2, 1]);
    expect(leerBezier('ease')).toBeNull();
    expect(milisegundos(DURATIONS.escena)).toBe(700);
    expect(milisegundos('0.32s')).toBeCloseTo(320);
    expect(milisegundos('rápido')).toBe(0);
    expect(DURACION_VIAJE_MS).toBe(700);
  });

  it('la curva bezier va de 0 a 1, es monótona y coincide con una lineal', () => {
    expect(CURVA_PESADA(0)).toBeCloseTo(0, 5);
    expect(CURVA_PESADA(1)).toBeCloseTo(1, 5);
    let anterior = -1;
    for (let x = 0; x <= 1; x += 0.02) {
      const y = CURVA_PESADA(x);
      expect(y).toBeGreaterThanOrEqual(anterior - 1e-9);
      anterior = y;
    }
    // «Pesada» arranca despacio: a un cuarto del tiempo apenas se ha movido.
    expect(CURVA_PESADA(0.25)).toBeLessThan(0.15);
    const lineal = curvaBezier(0, 0, 1, 1);
    expect(lineal(0.37)).toBeCloseTo(0.37, 4);
  });

  it('acerca la zona sin pasar del zoom máximo y la deja en el centro del hueco libre', () => {
    const [ancho, alto] = [1440, 900];
    const hueco = { izquierda: 0, derecha: 0.49, arriba: 0.11, abajo: 0.17 };
    const zona = zonaPorId('replicas');
    if (!zona) throw new Error('falta la zona');
    const rect = rectZona(zona, ENCUADRE_POSTER, ASPECTO_POSTER);
    const v = vistaApertura(rect, ancho, alto, hueco);
    expect(v.zoom).toBeGreaterThan(1);
    expect(v.zoom).toBeLessThanOrEqual(ZOOM_MAXIMO);
    // Dónde cae el centro de la zona en la pantalla (0–1).
    const [vw, vh] = ventanaVisible(ancho, alto, v.zoom);
    const sx = 0.5 + (rect.x + rect.ancho / 2 - v.centro[0]) / vw;
    const sy = 0.5 + (rect.y + rect.alto / 2 - v.centro[1]) / vh;
    // Si el límite de la imagen no lo impide, en el centro del hueco; siempre a la izquierda de la hoja.
    expect(sx).toBeLessThan(1 - hueco.derecha);
    expect(sy).toBeGreaterThan(hueco.arriba);
    expect(sy).toBeLessThan(1 - hueco.abajo);
    // Nunca enseña nada fuera de la imagen.
    expect(v.centro[0] - vw / 2).toBeGreaterThanOrEqual(-1e-9);
    expect(v.centro[0] + vw / 2).toBeLessThanOrEqual(1 + 1e-9);
  });

  it('una zona que ya llena el hueco no se acerca (el banco con la hoja abierta)', () => {
    const zona = zonaPorId('banco');
    if (!zona) throw new Error('falta la zona');
    const rect = rectZona(zona, ENCUADRE_POSTER, ASPECTO_POSTER);
    const v = vistaApertura(rect, 1440, 900, { izquierda: 0, derecha: 0.49, arriba: 0.11, abajo: 0.17 });
    expect(v.zoom).toBe(1);
  });

  it('limita la vista a la imagen', () => {
    const v = limitarVista({ centro: [0, 0], zoom: 1.5 }, 1440, 900);
    const [vw, vh] = ventanaVisible(1440, 900, 1.5);
    expect(v.centro[0]).toBeCloseTo(vw / 2);
    expect(v.centro[1]).toBeCloseTo(vh / 2);
  });

  it('el viaje usa la duración del token, empieza donde estaba y llega a su destino', () => {
    const hasta = { centro: [0.3, 0.45] as const, zoom: 1.4 };
    const viaje = { desde: VISTA_SALA, hasta, inicio: 1000, duracion: DURACION_VIAJE_MS };
    expect(mismaVista(puntoDelViaje(viaje, 1000).vista, VISTA_SALA)).toBe(true);
    const medio = puntoDelViaje(viaje, 1350);
    expect(medio.terminado).toBe(false);
    expect(medio.vista.zoom).toBeGreaterThan(1);
    expect(medio.vista.zoom).toBeLessThan(1.4);
    expect(puntoDelViaje(viaje, 1700)).toEqual({ vista: hasta, terminado: true });
    // Sin duración (movimiento reducido): corte directo.
    expect(puntoDelViaje({ ...viaje, duracion: 0 }, 1000).terminado).toBe(true);
  });

  it('mezcla el zoom en escala logarítmica', () => {
    const m = mezclarVista({ centro: [0.5, 0.5], zoom: 1 }, { centro: [0.5, 0.5], zoom: 4 }, 0.5);
    expect(m.zoom).toBeCloseTo(2);
  });

  it('el póster traduce la vista a escala y desplazamiento', () => {
    expect(transformacionPoster(VISTA_SALA)).toEqual({ escala: 1, dx: -0, dy: -0 });
    const t = transformacionPoster({ centro: [0.3, 0.5], zoom: 1.5 });
    expect(t.escala).toBe(1.5);
    expect(t.dx).toBeCloseTo(0.3);
  });
});

describe('vigía de rendimiento', () => {
  const fotogramas = (fps: number, segundos: number) => Array.from({ length: fps * segundos }, () => 1 / fps);

  it('no avisa a 60 FPS', () => {
    const vigia = crearVigia(30);
    const f = fotogramas(60, 3);
    for (let t = 0; t < 5000; t += 100) expect(vigia(f, true, t)).toBe(false);
  });

  it('avisa una vez si se queda por debajo de 30 FPS durante 2,5 s', () => {
    const vigia = crearVigia(30);
    const f = fotogramas(20, 3);
    const avisos = [0, 1000, 2000, 2600, 3000, 4000].map((t) => vigia(f, true, t));
    expect(avisos).toEqual([false, false, false, true, false, false]);
  });

  it('durante la intro no vigila y el reposo no cuenta como fotograma lento', () => {
    const vigia = crearVigia(30);
    expect(vigia(fotogramas(10, 3), false, 0)).toBe(false);
    expect(vigia([...fotogramas(60, 1), 5, 1 / 60], true, 3000)).toBe(false);
  });
});

describe('rendimiento del nivel B (auditoría S3)', () => {
  it('sube los pases al tamaño que pide la pantalla y los ligeros a la mitad', () => {
    expect(tamanoSubida('albedo', 1440)).toEqual({ ancho: 1920, alto: 1080 });
    expect(tamanoSubida('albedo', 2880)).toEqual({ ancho: 2560, alto: 1440 });
    expect(tamanoSubida('base', 1440)).toEqual({ ancho: 960, alto: 540 });
    expect(tamanoSubida('profundidad', 2880)).toEqual({ ancho: 1280, alto: 720 });
  });

  it('reconoce los renderizadores por software y sin GPU se queda el póster (salvo que se fuerce B)', () => {
    expect(
      esRenderizadorSoftware('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'),
    ).toBe(true);
    expect(esRenderizadorSoftware('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
    expect(esRenderizadorSoftware('ANGLE (Intel, Intel(R) Arc(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(
      false,
    );
    const entorno = { webgl2: true, software: true, escritorio: true, ahorroDatos: false };
    expect(nivelInicial(null, entorno)).toBe('poster');
    expect(nivelInicial('b', entorno)).toBe('b');
    expect(nivelInicial(null, { ...entorno, software: false })).toBe('b');
  });

  it('el vigía rápido cae en el primer segundo si la escena no llega a 15 FPS', () => {
    const vigia = crearVigiaRapido();
    const lentos = Array.from({ length: 8 }, () => 0.125);
    expect(vigia(lentos, true, 1000)).toBe(true);
    const otro = crearVigiaRapido();
    expect(
      otro(
        Array.from({ length: 60 }, () => 1 / 60),
        true,
        1000,
      ),
    ).toBe(false);
  });
});
