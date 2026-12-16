import { describe, expect, test } from 'vitest';
import {
  AVISOS,
  avisoDeUrl,
  exigirAdmin,
  exigirEscritura,
  hoyUtc,
  puedeEscribir,
  rutaAccion,
  rutaNueva,
  urlConAviso,
  valoresDeCota,
  valoresDeInterfaz,
} from './trastienda-escritura';

const staff = { id: 'u', email: 'a@b.c', rol: 'staff' as const };
const admin = { ...staff, rol: 'admin' as const };

describe('exigirEscritura / exigirAdmin', () => {
  test('staff y admin escriben; sin sesión o con un rol que no existe, 404 uniforme', async () => {
    expect(exigirEscritura({ usuario: staff })).toMatchObject({ rol: 'staff' });
    expect(exigirEscritura({ usuario: admin })).toMatchObject({ rol: 'admin' });
    for (const locals of [{}, { usuario: { ...staff, rol: 'lector' as 'staff' } }]) {
      const r = exigirEscritura(locals);
      expect(r).toBeInstanceOf(Response);
      expect((r as Response).status).toBe(404);
      expect(await (r as Response).text()).toBe('No encontrado');
    }
  });
  test('las acciones de admin excluyen a staff', () => {
    expect(exigirAdmin({ usuario: admin })).toMatchObject({ rol: 'admin' });
    expect((exigirAdmin({ usuario: staff }) as Response).status).toBe(404);
    expect((exigirAdmin({}) as Response).status).toBe(404);
  });
  test('los botones de editar siguen el mismo criterio', () => {
    expect(puedeEscribir(staff)).toBe(true);
    expect(puedeEscribir(admin)).toBe(true);
    expect(puedeEscribir(undefined)).toBe(false);
    expect(puedeEscribir({ ...staff, rol: 'lector' as 'staff' })).toBe(false);
  });
});

describe('avisos (lista cerrada)', () => {
  test('solo salen los códigos conocidos; nada de texto libre', () => {
    expect(avisoDeUrl(new URLSearchParams('aviso=interfaz-creada'))).toEqual({
      texto: AVISOS['interfaz-creada'],
      indicePendiente: false,
    });
    expect(avisoDeUrl(new URLSearchParams('aviso=interfaz-guardada&indice=pendiente'))?.indicePendiente).toBe(true);
    for (const malo of ['', 'x', '<script>alert(1)</script>', '__proto__', 'constructor', 'toString'])
      expect(avisoDeUrl(new URLSearchParams({ aviso: malo })), malo).toBeNull();
    expect(avisoDeUrl(new URLSearchParams())).toBeNull();
  });
  test('la URL de retorno lleva el código y, si procede, la marca de índice', () => {
    expect(urlConAviso('/trastienda/interfaces/x', 'interfaz-baja')).toBe(
      '/trastienda/interfaces/x?aviso=interfaz-baja',
    );
    expect(urlConAviso('/trastienda/interfaces/x', 'interfaz-baja', true)).toBe(
      '/trastienda/interfaces/x?aviso=interfaz-baja&indice=pendiente',
    );
  });
});

describe('rutas y fechas', () => {
  test('rutas de acción con el id codificado', () => {
    expect(rutaAccion('interfaces', 'a b', 'editar')).toBe('/trastienda/interfaces/a%20b/editar');
    expect(rutaAccion('cotas', 7, 'pendiente')).toBe('/trastienda/cotas/7/pendiente');
    expect(rutaNueva('cotas', { sujeto: 'interface:picatinny' })).toBe(
      '/trastienda/cotas/nueva?sujeto=interface%3Apicatinny',
    );
  });
  test('hoy en UTC (no en la hora local)', () => {
    expect(hoyUtc(Date.UTC(2026, 11, 16, 23, 59, 59))).toBe('2026-12-16');
    expect(hoyUtc(Date.UTC(2026, 11, 17, 0, 0, 0))).toBe('2026-12-17');
  });
});

describe('valores iniciales de los formularios', () => {
  test('una interfaz con nulos sale con campos vacíos, nunca «null»', () => {
    const v = valoresDeInterfaz({
      name: 'X',
      kind: null,
      description: null,
      status: 'pending',
      source_url: null,
      source_checked_on: null,
      confidence: null,
      notes: null,
    });
    expect(Object.values(v)).not.toContain('null');
    expect(v['kind']).toBe('');
  });
  test('una cota enseña decimales con coma, sus fuentes una por línea y una cota sin dato arranca en «verificada»', () => {
    const v = valoresDeCota({
      value: 5.23,
      value_min: null,
      value_max: null,
      unit: 'mm',
      status: 'cited',
      sources: '["https://a.test/x","https://b.test/y"]',
      confidence: 'high',
      checked_on: '2026-12-01',
      note: null,
    });
    expect(v).toMatchObject({
      value: '5,23',
      sources: 'https://a.test/x\nhttps://b.test/y',
      status: 'cited',
      note: '',
    });
    const p = valoresDeCota({
      value: null,
      value_min: null,
      value_max: null,
      unit: 'mm',
      status: 'pending',
      sources: '[]',
      confidence: null,
      checked_on: null,
      note: 'No publicada',
    });
    expect(p['status']).toBe('verified');
    expect(p['value']).toBe('');
    expect(
      valoresDeCota({
        ...{
          value: 1,
          value_min: null,
          value_max: null,
          unit: 'mm',
          status: 'cited',
          confidence: null,
          checked_on: null,
          note: null,
        },
        sources: '{roto',
      })['sources'],
    ).toBe('');
  });
});
