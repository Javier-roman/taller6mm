import { describe, expect, test } from 'vitest';
import {
  type CotaFila,
  cotaDesdeFila,
  etiquetaCota,
  isSlug,
  jsonLdProducto,
  nombrePieza,
  serializarJsonLd,
} from './index.ts';

const fila: CotaFila = {
  subject_type: 'part',
  subject_id: 'acc-bipode-desplegado',
  key: 'picatinny.ancho_ranura',
  value: 5.2324,
  value_min: null,
  value_max: null,
  unit: 'mm',
  status: 'cited',
  sources: '["https://en.wikipedia.org/wiki/Picatinny_rail"]',
  confidence: 'medium',
  checked_on: '2026-11-15',
  note: null,
};

describe('slugs', () => {
  test('acepta slugs del catálogo y rechaza todo lo demás', () => {
    for (const ok of ['m4a1', 'acc-bipode-desplegado', 'a1']) expect(isSlug(ok)).toBe(true);
    for (const mal of ['', '-x', 'M4', 'a b', "a'; DROP TABLE x;--", '../etc', 'a'.repeat(81), 'ñ', null, 3])
      expect(isSlug(mal)).toBe(false);
  });
});

describe('nombrePieza', () => {
  test('quita el prefijo interno, los guiones y recompone los decimales', () => {
    expect(nombrePieza('opt-mira-telescopica-3-9x-tubo-de-25-4-mm')).toBe('Mira telescopica 3 9x tubo de 25,4 mm');
    expect(nombrePieza('acc-linterna-de-mano-cuerpo-cilindrico')).toBe('Linterna de mano cuerpo cilindrico');
  });
  test('respeta lo que no es un prefijo interno', () => {
    expect(nombrePieza('bloque-gas-bajo-perfil')).toBe('Bloque gas bajo perfil');
  });
});

describe('cotaDesdeFila', () => {
  test('una cota con fuente conserva el valor publicado sin redondear', () => {
    const c = cotaDesdeFila(fila);
    expect(c.conocida).toBe(true);
    expect(c.texto).toBe('5,2324 mm');
    expect(c.fuentes).toEqual(['https://en.wikipedia.org/wiki/Picatinny_rail']);
    expect(c.confianza).toBe('medium');
    expect(c.consultadaEl).toBe('2026-11-15');
    expect(c.etiqueta).toBe('Picatinny · ancho ranura');
  });

  test('una cota pendiente es desconocida y no lleva número', () => {
    const c = cotaDesdeFila({
      ...fila,
      value: null,
      status: 'pending',
      sources: '[]',
      confidence: null,
      checked_on: null,
      note: 'Desconocida.',
    });
    expect(c).toMatchObject({ conocida: false, texto: null, estado: 'pending', fuentes: [], nota: 'Desconocida.' });
  });

  test('una fila con valor pero sin fuente se descarta: nunca se muestra su número', () => {
    for (const rota of [
      { ...fila, sources: '[]' },
      { ...fila, sources: 'no es json' },
      { ...fila, sources: '["http://insegura.example/x"]' },
      { ...fila, confidence: null },
      { ...fila, checked_on: null },
      { ...fila, unit: 'furlong' },
    ]) {
      const c = cotaDesdeFila(rota);
      expect(c.conocida).toBe(false);
      expect(c.texto).toBeNull();
      expect(c.fuentes).toEqual([]);
    }
  });

  test('rangos y recuentos', () => {
    const rango = cotaDesdeFila({ ...fila, value: null, value_min: 10, value_max: 12.5 });
    expect(rango.texto).toBe('de 10 a 12,5 mm');
    const cuenta = cotaDesdeFila({ ...fila, value: 13, unit: 'count' });
    expect(cuenta.texto).toBe('13');
  });
});

describe('etiquetaCota', () => {
  test('humaniza claves del catálogo y respeta las ya redactadas', () => {
    expect(etiquetaCota('rosca_boca.paso')).toBe('Rosca boca · paso');
    expect(etiquetaCota('armazon.largo_total_referencia')).toBe('Largo total del arma completa (referencia)');
    expect(etiquetaCota('longitud real · Guardamanos M-LOK')).toBe('Longitud real · Guardamanos M-LOK');
  });
});

describe('JSON-LD', () => {
  const verificada = cotaDesdeFila({ ...fila, status: 'verified' });
  const citada = cotaDesdeFila(fila);

  test('solo nombre y url si no hay datos verificados ni marca', () => {
    expect(jsonLdProducto({ nombre: 'X', url: 'https://x.test/a', marca: null, cotas: [citada] })).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'X',
      url: 'https://x.test/a',
    });
  });

  test('incluye marca conocida y solo cotas verified', () => {
    const ld = jsonLdProducto({ nombre: 'X', url: 'https://x.test/a', marca: 'Cyma', cotas: [citada, verificada] });
    expect(ld['brand']).toEqual({ '@type': 'Brand', name: 'Cyma' });
    expect(ld['additionalProperty']).toEqual([
      { '@type': 'PropertyValue', name: 'Picatinny · ancho ranura', value: 5.2324, unitCode: 'MMT' },
    ]);
    expect(ld).not.toHaveProperty('offers');
    expect(ld).not.toHaveProperty('image');
  });

  test('escapa < para no cerrar el script', () => {
    const out = serializarJsonLd(jsonLdProducto({ nombre: '</script><b>', url: 'https://x.test', cotas: [] }));
    expect(out).not.toContain('<');
    expect(JSON.parse(out).name).toBe('</script><b>');
  });
});
