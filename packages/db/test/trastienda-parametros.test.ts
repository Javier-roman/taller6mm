import { describe, expect, test } from 'vitest';
import { leerIdCota, leerIdSlug, leerListado } from '../src/trastienda-parametros.ts';

const leer = (entidad: Parameters<typeof leerListado>[0], q: string) => leerListado(entidad, new URLSearchParams(q));

describe('leerListado', () => {
  test('sin parámetros: valores por defecto y ningún aviso', () => {
    const { consulta, avisos } = leer('replicas', '');
    expect(avisos).toEqual([]);
    expect(consulta).toMatchObject({ q: '', orden: 'nombre', descendente: false, pagina: 1, tam: 25, filtros: {} });
  });
  test('valores válidos', () => {
    const { consulta, avisos } = leer(
      'replicas',
      'q=%20m4%20&orden=nivel&dir=desc&pagina=3&tam=50&marca=marca-a&nivel=T2&publicacion=sin-modelo&demo=si',
    );
    expect(avisos).toEqual([]);
    expect(consulta).toMatchObject({ q: 'm4', orden: 'nivel', descendente: true, pagina: 3, tam: 50 });
    expect(consulta.filtros).toEqual({ marca: 'marca-a', nivel: 'T2', publicacion: 'sin-modelo', demo: 'si' });
  });
  test('inválidos, repetidos y desconocidos: se ignoran con aviso y nunca llegan a la consulta', () => {
    const { consulta, avisos } = leer(
      'plataformas',
      'q=a%00b&orden=%27%3B--&dir=up&pagina=0&tam=1000&familia=MAYUS&verificacion=x&demo=si&demo=no&zzz=1&pagina=2',
    );
    expect(consulta).toMatchObject({ q: '', orden: 'nombre', descendente: false, pagina: 1, tam: 25, filtros: {} });
    expect(avisos.length).toBeGreaterThanOrEqual(8);
    expect(avisos.join('\n')).toContain('1 parámetros que no existen');
    expect(avisos.join('\n')).not.toContain('zzz');
  });
  test('página enorme y filtros de otra entidad', () => {
    expect(leer('plataformas', 'pagina=99999999').consulta.pagina).toBe(1);
    const r = leer('plataformas', 'marca=x');
    expect(r.consulta.filtros).toEqual({});
    expect(r.avisos).toHaveLength(1);
  });
  test('texto largo o con control', () => {
    expect(leer('cotas', `q=${'a'.repeat(81)}`).avisos).toHaveLength(1);
    expect(leer('cotas', 'confianza=sin').consulta.filtros).toEqual({ confianza: 'sin' });
  });
});

describe('ids', () => {
  test('slug y cota', () => {
    expect(leerIdSlug('m4a1-demo')).toBe('m4a1-demo');
    for (const m of ['', 'A', '../x', 'a b', 'a'.repeat(81), undefined]) expect(leerIdSlug(m)).toBeNull();
    expect(leerIdCota('12')).toBe(12);
    for (const m of ['0', '-1', '1.5', 'a', '12345678901', '', undefined]) expect(leerIdCota(m)).toBeNull();
  });
});
