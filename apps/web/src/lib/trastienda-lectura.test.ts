import type { ConsultaLista } from '@taller6mm/db/trastienda';
import { describe, expect, test } from 'vitest';
import {
  enlaceSeguro,
  etiquetaPublicacion,
  exigirLectura,
  fechaLegible,
  jsonLegible,
  rutaDeSujeto,
  rutaFicha,
  urlLista,
} from './trastienda-lectura';

const base: ConsultaLista = {
  entidad: 'replicas',
  q: '',
  orden: 'nombre',
  descendente: false,
  pagina: 1,
  tam: 25,
  filtros: {},
};

describe('exigirLectura', () => {
  test('staff y admin pasan; sin sesión o con un rol raro, 404 uniforme', () => {
    expect(exigirLectura({ usuario: { id: 'u', email: 'a@b.c', rol: 'staff' } })).toMatchObject({ rol: 'staff' });
    expect(exigirLectura({ usuario: { id: 'u', email: 'a@b.c', rol: 'admin' } })).toMatchObject({ rol: 'admin' });
    for (const locals of [{}, { usuario: { id: 'u', email: 'a@b.c', rol: 'lector' as 'staff' } }]) {
      const r = exigirLectura(locals);
      expect(r).toBeInstanceOf(Response);
      expect((r as Response).status).toBe(404);
    }
  });
});

describe('urlLista', () => {
  test('sin cambios: la ruta limpia', () => {
    expect(urlLista('replicas', base)).toBe('/trastienda/replicas');
  });
  test('un cambio vuelve a la página 1 y no repite los valores por defecto', () => {
    const c = { ...base, pagina: 4, filtros: { marca: 'marca-a' } };
    expect(urlLista('replicas', c, { nivel: 'T2' })).toBe('/trastienda/replicas?marca=marca-a&nivel=T2');
    expect(urlLista('replicas', c, { pagina: 5 })).toBe('/trastienda/replicas?pagina=5&marca=marca-a');
    expect(urlLista('replicas', c, { marca: null })).toBe('/trastienda/replicas');
    expect(urlLista('replicas', { ...base, q: 'm&4 "x"' })).toBe('/trastienda/replicas?q=m%264+%22x%22');
  });
});

describe('formato honesto', () => {
  test('solo https es un enlace', () => {
    expect(enlaceSeguro('https://ejemplo.test/a')).toBe('https://ejemplo.test/a');
    for (const m of [
      'javascript:alert(1)',
      'http://x.test',
      'data:text/html,x',
      '//x.test',
      'https://u:p@x.test',
      '',
      null,
    ]) {
      expect(enlaceSeguro(m), String(m)).toBeNull();
    }
  });
  test('fechas en es-ES y UTC; lo raro se devuelve como texto', () => {
    expect(fechaLegible('2026-12-01')).toBe('1 de diciembre de 2026');
    expect(fechaLegible('2026-12-01T23:30:00.000Z')).toContain('23:30');
    expect(fechaLegible('<b>x</b>')).toBe('<b>x</b>');
    expect(fechaLegible(null)).toBeNull();
  });
  test('JSON de columnas', () => {
    expect(jsonLegible('[]')).toBeNull();
    expect(jsonLegible('["AEG","GBBR"]')).toEqual([
      { clave: '1', valor: 'AEG' },
      { clave: '2', valor: 'GBBR' },
    ]);
    expect(jsonLegible('{"a":1}')).toEqual([{ clave: 'a', valor: '1' }]);
    expect(jsonLegible('<script>')).toBe('<script>');
  });
  test('etiquetas y rutas', () => {
    expect(etiquetaPublicacion(null)).toEqual({ texto: 'Sin modelo', tono: 'desconocido' });
    expect(etiquetaPublicacion('raro')).toEqual({ texto: 'raro', tono: 'desconocido' });
    expect(rutaDeSujeto('part', 'x')).toBe('/trastienda/piezas/x');
    expect(rutaDeSujeto('part_family', 'x')).toBeNull();
    expect(rutaFicha('cotas', 12)).toBe('/trastienda/cotas/12');
  });
});
