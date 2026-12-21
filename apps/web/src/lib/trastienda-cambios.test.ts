import { describe, expect, test } from 'vitest';
import {
  accionLegible,
  diferencias,
  entidadDeCambio,
  resolverConflicto,
  resumenCambios,
  textoDeCampo,
  valoresDeInstantanea,
} from './trastienda-cambios';
import { conRetorno, horaLocal, leerRetorno, queryRetorno } from './trastienda-lectura';

const cota = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    key: 'paso',
    value: 1,
    value_min: null,
    value_max: null,
    unit: 'mm',
    status: 'cited',
    sources: ['https://ejemplo.test/a'],
    confidence: 'medium',
    checked_on: '2026-11-11',
    note: null,
    version: 1,
    ...extra,
  });

describe('cambios legibles', () => {
  test('solo salen los campos modificados, con nombre en español y valores de usuario', () => {
    const a = valoresDeInstantanea('cota', cota());
    const d = valoresDeInstantanea(
      'cota',
      cota({ value: 1.25, confidence: 'high', checked_on: '2026-12-17', version: 2 }),
    );
    const c = diferencias('cota', a, d);
    expect(c.map((x) => x.campo)).toEqual(['value', 'confidence', 'checked_on']);
    expect(resumenCambios(c)).toBe(
      'Valor: 1 mm → 1,25 mm · Confianza: Media → Alta · Comprobada el: 11/11/2026 → 17/12/2026',
    );
  });
  test('sin antes (alta) no hay diferencias; un JSON roto no revienta', () => {
    expect(diferencias('cota', null, valoresDeInstantanea('cota', cota()))).toEqual([]);
    expect(valoresDeInstantanea('cota', '{no es json')).toBeNull();
    expect(valoresDeInstantanea('cota', '[1,2]')).toBeNull();
  });
  test('la baja se lee como «Dada de baja», no como un booleano', () => {
    const a = valoresDeInstantanea(
      'interfaz',
      JSON.stringify({ name: 'X', status: 'pending', baja: false, version: 1 }),
    );
    const d = valoresDeInstantanea(
      'interfaz',
      JSON.stringify({ name: 'X', status: 'pending', baja: true, version: 2 }),
    );
    expect(resumenCambios(diferencias('interfaz', a, d))).toBe('Situación: Vigente → Dada de baja');
  });
  test('vocabulario único de estados y vacíos legibles', () => {
    expect(textoDeCampo('cota', 'status', 'cited')).toBe('Citada');
    expect(textoDeCampo('interfaz', 'status', 'proposed')).toBe('Propuesta');
    expect(textoDeCampo('cota', 'value', '')).toBe('Sin dato');
    expect(textoDeCampo('cota', 'note', '')).toBe('Sin texto');
  });
  test('las acciones salen en lenguaje natural; una desconocida se enseña tal cual', () => {
    expect(accionLegible('cota.editar')).toBe('Editó la cota');
    expect(accionLegible('catalogo.crear')).toBe('catalogo.crear');
  });
  test('21,2 y 21.2 no son una diferencia', () => {
    const a = valoresDeInstantanea('cota', cota({ value: 21.2 }));
    expect(diferencias('cota', a, { ...(a ?? {}), value: '21.2' })).toEqual([]);
  });
});

describe('conflicto de edición: fusión de tres vías', () => {
  const base = { name: 'Rosca', kind: 'rosca', notes: '' };
  test('lo que no tocaste se queda con lo de la otra persona; lo que tocaste, lo tuyo', () => {
    const actual = { name: 'Rosca 14', kind: 'rosca', notes: 'nota de otra persona' };
    const mio = { name: 'Rosca', kind: 'Rosca ccw', notes: '' };
    const r = resolverConflicto('interfaz', base, actual, mio);
    expect(r.valores).toEqual({ name: 'Rosca 14', kind: 'Rosca ccw', notes: 'nota de otra persona' });
    expect(r.deLaOtraPersona.sort()).toEqual(['name', 'notes']);
    expect(r.filas.map((f) => f.campo)).toEqual(['kind']);
  });
  test('sin base se respeta todo lo tuyo y se enseña cada diferencia', () => {
    const r = resolverConflicto(
      'interfaz',
      null,
      { name: 'A', kind: 'x', notes: '' },
      { name: 'B', kind: 'x', notes: '' },
    );
    expect(r.valores['name']).toBe('B');
    expect(r.filas).toEqual([expect.objectContaining({ campo: 'name', ahora: 'A', tuyo: 'B' })]);
  });
});

describe('volver a la lista (sin redirección abierta)', () => {
  test('desde solo puede producir una lista interna con parámetros válidos', () => {
    const r = leerRetorno('interfaces', new URLSearchParams({ desde: 'pagina=2&verificacion=pending' }));
    expect(r.desde).toBe('pagina=2&verificacion=pending');
    expect(conRetorno('/trastienda/interfaces/x', r)).toBe(
      '/trastienda/interfaces/x?desde=pagina%3D2%26verificacion%3Dpending',
    );
  });
  test('una URL, una ruta o parámetros hostiles se descartan', () => {
    for (const malo of [
      'https://evil.test/',
      '//evil.test',
      '/trastienda/../x',
      'javascript:alert(1)',
      'pagina=0&orden=zzz',
    ]) {
      const r = leerRetorno('interfaces', new URLSearchParams({ desde: malo }));
      expect(r.desde, malo).not.toMatch(/evil|javascript|\//);
    }
    expect(leerRetorno('cotas', new URLSearchParams({ desde: 'a'.repeat(400) })).desde).toBe('');
  });
  test('«de=sujeto» es lo único que admite como destino alternativo', () => {
    expect(queryRetorno(leerRetorno('cotas', new URLSearchParams('de=sujeto')))).toBe('?de=sujeto');
    expect(queryRetorno(leerRetorno('cotas', new URLSearchParams('de=https://evil.test')))).toBe('');
  });
});

describe('hora local', () => {
  test('se enseña en la hora de España y el UTC exacto va aparte', () => {
    const h = horaLocal('2026-12-17T09:56:00.000Z');
    expect(h.utc).toBe('2026-12-17T09:56:00.000Z');
    expect(h.texto).toContain('10:56');
  });
});

describe('plataformas y piezas (T3b)', () => {
  const nombres = {
    family_id: { ar15: 'AR-15' },
    magazine_well_interface_id: { pozo: 'Pozo STANAG' },
    brand_id: { cyma: 'Cyma' },
  };
  test('las referencias se cuentan por nombre, nunca por identificador, y las listas por elementos', () => {
    const antes = valoresDeInstantanea(
      'plataforma',
      JSON.stringify({
        name: 'M4',
        family_id: 'ar15',
        mechanisms: ['AEG'],
        variants: ['CQB'],
        magazine_well_interface_id: null,
        status: 'pending',
        baja: false,
      }),
    );
    const despues = valoresDeInstantanea(
      'plataforma',
      JSON.stringify({
        name: 'M4',
        family_id: 'ar15',
        mechanisms: ['AEG', 'GBBR'],
        variants: ['CQB'],
        magazine_well_interface_id: 'pozo',
        status: 'pending',
        baja: false,
      }),
    );
    const c = diferencias('plataforma', antes, despues, nombres);
    expect(c.map((x) => [x.etiqueta, x.antes, x.despues])).toEqual([
      ['Mecanismos', 'AEG', 'AEG · GBBR'],
      ['Pozo de cargador', 'Sin dato', 'Pozo STANAG'],
    ]);
    expect(JSON.stringify(c)).not.toContain('pozo"');
  });
  test('una referencia que ya no está en las listas no enseña su identificador', () => {
    const c = diferencias('pieza', { brand_id: 'cyma' }, { brand_id: 'borrada' }, nombres);
    expect(c[0]).toMatchObject({ antes: 'Cyma', despues: 'Un registro que ya no está en la lista' });
  });
  test('el tipo de pieza se lee en español y la acción auditada en lenguaje natural', () => {
    expect(diferencias('pieza', { kind: 'part' }, { kind: 'accessory' })[0]).toMatchObject({
      antes: 'Pieza',
      despues: 'Accesorio',
    });
    expect(accionLegible('plataforma.baja')).toBe('Dio de baja la plataforma');
    expect(accionLegible('pieza.restaurar')).toBe('Restauró la pieza');
    expect(entidadDeCambio('plataforma')).toBe('plataforma');
    expect(entidadDeCambio('pieza')).toBe('pieza');
    expect(entidadDeCambio('replica')).toBeNull();
  });
  test('conflicto: lo que cambió la otra persona y no tocaste se conserva (listas incluidas)', () => {
    const base = { name: 'M4', mechanisms: 'AEG', family_id: 'ar15' };
    const actual = { name: 'M4', mechanisms: 'AEG\nGBBR', family_id: 'ar15' };
    const mio = { name: 'M4 CQB', mechanisms: 'AEG', family_id: 'ar15' };
    const r = resolverConflicto('plataforma', base, actual, mio, nombres);
    expect(r.valores).toMatchObject({ name: 'M4 CQB', mechanisms: 'AEG\nGBBR' });
    expect(r.deLaOtraPersona).toEqual(['mechanisms']);
  });
});
