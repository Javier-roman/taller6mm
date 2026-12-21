// Validación de las entradas de edición (T3a): reglas de interfaces y cotas, texto hostil, fechas y URLs. Lógica pura.
import { describe, expect, test } from 'vitest';
import {
  fechaValida,
  leerCampos,
  leerVersion,
  limpiarTexto,
  slugDe,
  urlDeFuente,
  validarCotaAlta,
  validarCotaEdicion,
  validarInterfaz,
  validarInterfazAlta,
  validarMotivoPendiente,
} from '../src/trastienda-validacion.ts';

const HOY = '2026-12-16';
const interfazOk = {
  name: 'Picatinny',
  kind: 'raíl',
  description: '',
  status: 'pending',
  source_url: '',
  source_checked_on: '',
  confidence: '',
  notes: '',
};
const cotaOk = {
  value: '21,2',
  value_min: '',
  value_max: '',
  unit: 'mm',
  status: 'verified',
  sources: 'https://ejemplo.test/norma',
  confidence: 'high',
  checked_on: '2026-12-01',
  note: '',
};

describe('texto y URLs', () => {
  test('NFC, saltos de línea y espacios', () => {
    expect(limpiarTexto('  é \r\nx  ')).toBe('é \nx');
  });
  test('solo https, sin credenciales ni espacios ni dominios incompletos', () => {
    expect(urlDeFuente('https://ejemplo.test/a?b=1')).toEqual({ url: 'https://ejemplo.test/a?b=1' });
    for (const mala of [
      'http://ejemplo.test',
      'javascript:alert(1)',
      'data:text/html,x',
      'ftp://ejemplo.test',
      'https://user:pw@ejemplo.test',
      'https://localhost/x',
      'https://ejemplo.test/con espacio',
      'ejemplo.test',
      `https://ejemplo.test/${'a'.repeat(1100)}`,
    ])
      expect('error' in urlDeFuente(mala), mala).toBe(true);
  });
  test('fechas reales y no futuras', () => {
    expect(fechaValida('2026-12-16', HOY)).toBeNull();
    expect(fechaValida('2026-12-17', HOY)).toMatch(/futura/);
    expect(fechaValida('2026-02-31', HOY)).toMatch(/calendario/);
    expect(fechaValida('16/12/2026', HOY)).toMatch(/AAAA-MM-DD/);
    expect(fechaValida('1800-01-01', HOY)).toMatch(/antigua/);
  });
  test('versión: solo enteros', () => {
    expect(leerVersion('3')).toBe(3);
    for (const v of [undefined, '', '-1', '1.5', 'x', '1'.repeat(12)]) expect(leerVersion(v)).toBeNull();
  });
});

describe('leerCampos', () => {
  test('descarta csrf, rechaza desconocidos y repetidos, y no se deja engañar por __proto__', () => {
    const f = new URLSearchParams('csrf=x&name=a&is_demo=1&name=b&__proto__=x');
    const r = leerCampos(f, ['name', 'kind']);
    expect(r.valores).toEqual({ name: 'a', kind: '' }); // lo que no llega cuenta como vacío
    expect(r.rechazados).toEqual(['is_demo', 'name', '__proto__']);
  });
});

describe('interfaz', () => {
  test('válida mínima', () => {
    const r = validarInterfaz(interfazOk, HOY);
    expect(r).toMatchObject({
      ok: true,
      valor: { name: 'Picatinny', kind: 'raíl', description: null, source_url: null },
    });
  });
  test('con un campo mal escrito, las reglas cruzadas también se enseñan: todos los errores de una vez', () => {
    const r = validarInterfaz(
      { ...interfazOk, status: 'verified', source_url: 'http://ejemplo.test/x', source_checked_on: '2999-01-01' },
      HOY,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errores).sort()).toEqual(['confidence', 'source_checked_on', 'source_url']);
  });
  test('verificada exige URL, fecha y confianza, campo a campo', () => {
    const r = validarInterfaz({ ...interfazOk, status: 'verified' }, HOY);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errores).sort()).toEqual(['confidence', 'source_checked_on', 'source_url']);
  });
  test('una fecha sin fuente no es un dato; la futura se rechaza', () => {
    const r = validarInterfaz({ ...interfazOk, source_checked_on: '2026-12-01' }, HOY);
    expect(r).toMatchObject({ ok: false, errores: { source_url: expect.any(String) } });
    const f = validarInterfaz(
      { ...interfazOk, source_url: 'https://ejemplo.test/x', source_checked_on: '2027-01-01' },
      HOY,
    );
    expect(f).toMatchObject({ ok: false, errores: { source_checked_on: expect.stringMatching(/futura/) } });
  });
  test('campos extra (is_demo, id) los rechaza el esquema estricto; el nombre vacío o con caracteres de control también', () => {
    expect(validarInterfaz({ ...interfazOk, is_demo: '0' }, HOY).ok).toBe(false);
    expect(validarInterfaz({ ...interfazOk, id: 'otro' }, HOY).ok).toBe(false);
    expect(validarInterfaz({ ...interfazOk, name: '   ' }, HOY).ok).toBe(false);
    expect(validarInterfaz({ ...interfazOk, name: 'a‮b' }, HOY).ok).toBe(false);
    expect(validarInterfaz({ ...interfazOk, name: 'a'.repeat(121) }, HOY).ok).toBe(false);
    expect(validarInterfaz({ ...interfazOk, status: 'publicada' }, HOY).ok).toBe(false);
  });
  test('texto hostil se acepta como texto (se escapa al pintar), pero no con saltos en campos de una línea', () => {
    expect(validarInterfaz({ ...interfazOk, name: '<img src=x onerror=alert(1)>' }, HOY).ok).toBe(true);
    expect(validarInterfaz({ ...interfazOk, name: 'a\nb' }, HOY).ok).toBe(false);
    expect(validarInterfaz({ ...interfazOk, notes: 'a\nb' }, HOY).ok).toBe(true);
  });
  test('alta: identificador con forma de slug y no reservado', () => {
    expect(validarInterfazAlta({ id: 'rail-nuevo', ...interfazOk }, HOY).ok).toBe(true);
    for (const id of ['Rail', 'nueva', 'editar', '-x', 'a b', 'a'.repeat(81), '../x'])
      expect(validarInterfazAlta({ id, ...interfazOk }, HOY).ok, id).toBe(false);
  });
});

describe('alta por listas', () => {
  test('el identificador de una interfaz se genera del nombre si se deja vacío', () => {
    const r = validarInterfazAlta({ id: '', ...interfazOk, name: 'Rosca de boca 14 mm (CCW)' }, HOY);
    expect(r).toMatchObject({ ok: true, valor: { id: 'rosca-de-boca-14-mm-ccw' } });
    expect(validarInterfazAlta({ id: '', ...interfazOk, name: '¿¿??' }, HOY)).toMatchObject({
      ok: false,
      errores: { id: expect.stringMatching(/a mano/) },
    });
  });
  test('la clave de una medida existente se respeta tal cual (con espacios y tildes); la nueva se genera del nombre', () => {
    const base = { subject: 'platform:m4a1', key: '', key_nueva: '', ...cotaOk };
    // «Otra medida nueva…» (aunque llegue con espacios) no es una clave: se usa el nombre escrito.
    expect(validarCotaAlta({ ...base, key: ' __nueva ', key_nueva: 'Largo total' }, HOY)).toMatchObject({
      ok: true,
      valor: { key: 'largo_total' },
    });
    expect(validarCotaAlta({ ...base, key: ' __nueva ', key_nueva: '' }, HOY)).toMatchObject({ ok: false });
    expect(validarCotaAlta({ ...base, key: 'diámetro nominal' }, HOY)).toMatchObject({
      ok: true,
      valor: { key: 'diámetro nominal', subject_type: 'platform' },
    });
    expect(validarCotaAlta({ ...base, key_nueva: 'Diámetro del cañón' }, HOY)).toMatchObject({
      ok: true,
      valor: { key: 'diametro_del_canon' },
    });
    expect(validarCotaAlta(base, HOY)).toMatchObject({
      ok: false,
      errores: { key: expect.stringMatching(/Elige la medida/) },
    });
  });
  test('slugDe quita tildes y signos', () => {
    expect(slugDe('Rosca de boca 14 mm')).toBe('rosca-de-boca-14-mm');
    expect(slugDe('  Ñandú / paso ', '_')).toBe('nandu_paso');
    expect(slugDe('???')).toBe('');
  });
});

describe('cota', () => {
  const alta = { subject: 'interface:picatinny', key: 'slot_width', key_nueva: '', ...cotaOk };
  test('un valor y un rango a la vez, cero y recuentos decimales se rechazan', () => {
    const mala = (extra: Record<string, string>) => validarCotaAlta({ ...alta, ...extra }, HOY);
    expect(mala({ value_min: '1', value_max: '2' }).ok).toBe(false);
    expect(mala({ value: '0' }).ok).toBe(false);
    expect(mala({ unit: 'count', value: '2,5' }).ok).toBe(false);
    expect(mala({ unit: 'count', value: '2' }).ok).toBe(true);
  });
  test('válida con decimales con coma', () => {
    const r = validarCotaAlta(alta, HOY);
    expect(r).toMatchObject({
      ok: true,
      valor: {
        subject_type: 'interface',
        subject_id: 'picatinny',
        value: 21.2,
        sources: ['https://ejemplo.test/norma'],
      },
    });
  });
  test('sin fuente, con fuente http, sin confianza o con fecha futura: rechazada', () => {
    expect(validarCotaAlta({ ...alta, sources: '' }, HOY)).toMatchObject({
      ok: false,
      errores: { sources: expect.any(String) },
    });
    expect(validarCotaAlta({ ...alta, sources: 'http://ejemplo.test/x' }, HOY)).toMatchObject({
      ok: false,
      errores: { sources: expect.stringMatching(/https/) },
    });
    expect(validarCotaAlta({ ...alta, confidence: '' }, HOY)).toMatchObject({
      ok: false,
      errores: { confidence: expect.any(String) },
    });
    expect(validarCotaAlta({ ...alta, checked_on: '2027-01-01' }, HOY)).toMatchObject({
      ok: false,
      errores: { checked_on: expect.stringMatching(/futura/) },
    });
    expect(validarCotaAlta({ ...alta, checked_on: '' }, HOY)).toMatchObject({
      ok: false,
      errores: { checked_on: expect.any(String) },
    });
  });
  test('sin valor, valor negativo, NaN, con unidad o rango invertido: rechazada', () => {
    for (const v of ['-1', 'NaN', 'Infinity', '21 mm', '1e3', '1.2345', '1,2,3', '9999999'])
      expect(validarCotaAlta({ ...alta, value: v }, HOY).ok, v).toBe(false);
    expect(validarCotaAlta({ ...alta, value: '' }, HOY)).toMatchObject({
      ok: false,
      errores: { value: expect.any(String) },
    });
    expect(validarCotaAlta({ ...alta, value: '', value_min: '5', value_max: '3' }, HOY)).toMatchObject({
      ok: false,
      errores: { value_min: expect.stringMatching(/mayor/) },
    });
    expect(validarCotaAlta({ ...alta, value: '', value_min: '3', value_max: '5' }, HOY).ok).toBe(true);
  });
  test('sin dato: exige motivo y prohíbe valor, fuente, confianza y fecha', () => {
    const vacio = { ...alta, value: '', sources: '', confidence: '', checked_on: '', status: 'pending' };
    expect(validarCotaAlta(vacio, HOY)).toMatchObject({ ok: false, errores: { note: expect.any(String) } });
    expect(validarCotaAlta({ ...vacio, note: 'No publicada' }, HOY).ok).toBe(true);
    expect(validarCotaAlta({ ...vacio, note: 'x', value: '3' }, HOY).ok).toBe(false);
    expect(validarCotaAlta({ ...vacio, note: 'x', sources: 'https://ejemplo.test/a' }, HOY).ok).toBe(false);
  });
  test('sujeto y clave: solo interfaz o plataforma, con forma de slug', () => {
    for (const subject of ['part:x', 'interface:', 'interface:A', 'interface:x:y', 'x', 'replica:r'])
      expect(validarCotaAlta({ ...alta, subject }, HOY).ok, subject).toBe(false);
    // La clave elegida de la lista puede llevar tildes y mayúsculas; que exista en el catálogo lo comprueba quien llama (con la base).
    expect(validarCotaAlta({ ...alta, key: '' }, HOY).ok).toBe(false);
    expect(validarCotaAlta({ ...alta, key: 'a\u202eb' }, HOY).ok).toBe(false);
  });
  test('edición: no admite sujeto ni clave (inmutables) ni el estado «pending»', () => {
    expect(validarCotaEdicion(cotaOk, HOY).ok).toBe(true);
    expect(validarCotaEdicion({ ...cotaOk, key: 'otra' }, HOY).ok).toBe(false);
    expect(validarCotaEdicion({ ...cotaOk, status: 'pending' }, HOY).ok).toBe(false);
  });
  test('motivo de pendiente obligatorio', () => {
    expect(validarMotivoPendiente({ note: '' }).ok).toBe(false);
    expect(validarMotivoPendiente({ note: 'Falta la norma' }).ok).toBe(true);
  });
});
