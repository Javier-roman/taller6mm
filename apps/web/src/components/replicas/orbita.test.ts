import { describe, expect, it } from 'vitest';
import {
  accionDeTecla,
  ampliar,
  anuncio,
  aplicar,
  FACTOR_ZOOM,
  girar,
  LIMITES,
  ORBITA_INICIAL,
  PASO_GIRO,
  posicion,
} from './orbita';

describe('órbita', () => {
  it('la vista inicial mira desde el lado izquierdo del arma (−Z) y algo por encima', () => {
    const [x, y, z] = posicion(ORBITA_INICIAL, 1);
    expect(z).toBeLessThan(0);
    expect(y).toBeGreaterThan(0);
    expect(x).toBeGreaterThan(0);
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 6);
  });

  it('girar acota el ángulo polar (nunca pasa por los polos) y da la vuelta al azimut', () => {
    expect(girar(ORBITA_INICIAL, 0, 100).polar).toBe(LIMITES.polarMax);
    expect(girar(ORBITA_INICIAL, 0, -100).polar).toBe(LIMITES.polarMin);
    const a = girar({ ...ORBITA_INICIAL, azimut: Math.PI - 0.1 }, 0.3, 0).azimut;
    expect(a).toBeGreaterThanOrEqual(-Math.PI);
    expect(a).toBeLessThanOrEqual(Math.PI);
  });

  it('ampliar acota el zoom', () => {
    expect(ampliar(ORBITA_INICIAL, 1000).zoom).toBe(LIMITES.zoomMax);
    expect(ampliar(ORBITA_INICIAL, 0.0001).zoom).toBe(LIMITES.zoomMin);
  });

  it('la distancia es el radio entre el zoom', () => {
    const d = (o: typeof ORBITA_INICIAL) => Math.hypot(...posicion(o, 2));
    expect(d(ampliar(ORBITA_INICIAL, 2))).toBeCloseTo(1, 6);
  });
});

describe('teclado', () => {
  it('las flechas giran, más y menos amplían, 0 restablece', () => {
    expect(accionDeTecla('ArrowLeft')).toEqual({ tipo: 'girar', dAzimut: -PASO_GIRO, dPolar: 0 });
    expect(accionDeTecla('ArrowRight')).toEqual({ tipo: 'girar', dAzimut: PASO_GIRO, dPolar: 0 });
    expect(accionDeTecla('ArrowUp')).toEqual({ tipo: 'girar', dAzimut: 0, dPolar: -PASO_GIRO });
    expect(accionDeTecla('ArrowDown')).toEqual({ tipo: 'girar', dAzimut: 0, dPolar: PASO_GIRO });
    expect(accionDeTecla('+')).toEqual({ tipo: 'zoom', factor: FACTOR_ZOOM });
    expect(accionDeTecla('=')).toEqual({ tipo: 'zoom', factor: FACTOR_ZOOM });
    expect(accionDeTecla('-')).toEqual({ tipo: 'zoom', factor: 1 / FACTOR_ZOOM });
    expect(accionDeTecla('0')).toEqual({ tipo: 'reiniciar' });
  });

  it('no secuestra otras teclas ni combinaciones con Ctrl, Alt o Meta (Tab, Ctrl+, del navegador…)', () => {
    for (const t of ['Tab', 'Enter', ' ', 'a', 'Escape', 'PageDown']) expect(accionDeTecla(t), t).toBeNull();
    expect(accionDeTecla('+', true)).toBeNull();
    expect(accionDeTecla('ArrowLeft', true)).toBeNull();
  });

  it('cada acción se aplica y tiene un anuncio para el lector de pantalla', () => {
    const girada = aplicar(ORBITA_INICIAL, { tipo: 'girar', dAzimut: PASO_GIRO, dPolar: 0 });
    expect(girada.azimut).not.toBe(ORBITA_INICIAL.azimut);
    expect(aplicar(girada, { tipo: 'reiniciar' })).toEqual(ORBITA_INICIAL);
    expect(anuncio({ tipo: 'girar', dAzimut: -PASO_GIRO, dPolar: 0 }, girada)).toBe('Vista girada a la izquierda.');
    expect(anuncio({ tipo: 'zoom', factor: 2 }, { ...ORBITA_INICIAL, zoom: 2 })).toBe('Ampliación 200 %.');
  });
});
