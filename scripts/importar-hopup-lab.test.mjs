import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cargarZod, crearEsquemas, emparejar, normalizar, UMBRAL_EMPAREJADO } from './importar-hopup-lab.mjs';

const z = cargarZod();
const esquemas = crearEsquemas(z);
const ids = new Set(['m4a1', 'ak74', 'm16']);

const files = { black: 'weapons/x--black.svg', olive: 'weapons/x--olive.svg' };
const base = {
  title: 'T',
  category: 'barrels',
  brand: null,
  model: null,
  kind: 'k',
  view: 'right',
  length_mm: 100,
  height_mm: 20,
  files,
  default_finish: 'black',
  status: 'approved',
};
const catalogo = {
  version: 1,
  units: 'u',
  parts: [
    {
      ...base,
      slug: 'm4a1-ris',
      type: 'assembly',
      category: 'weapons',
      family: 'AR-15',
      components: [{ slug: 'pieza-a', z: 0, offset_mm: [1, 2], length_mm: 10, height_mm: 5, files, shared: false }],
    },
    {
      ...base,
      slug: 'pieza-a',
      type: 'part',
      families: ['AR-15'],
      used_in: ['m4a1-ris'],
      source: 'https://ejemplo.invalid/foto.jpg',
    },
    { ...base, slug: 'rota', type: 'part', length_mm: -1 },
  ],
};

test('normaliza modelos y piezas como T0, interno, demo y con fuente', () => {
  const n = normalizar({ catalogo, esquemas, plataformasIds: ids, fechaLectura: '2026-12-21', versionOrigen: 'v1' });
  assert.equal(n.modelos.length, 1);
  assert.equal(n.piezas.length, 1);
  assert.equal(n.descartes.length, 1, 'el registro inválido se descarta con motivo');
  for (const r of [...n.modelos, ...n.piezas]) {
    assert.equal(r.source, 'hopup-lab');
    assert.equal(r.nivel_fidelidad, 'T0');
    assert.equal(r.estado_publicacion, 'interno');
    assert.equal(r.is_demo, true);
    assert.match(r.id, /^hopup-lab:/);
    assert.equal(r.dimensiones.longitud.verificado, false);
    assert.equal(r.dimensiones.longitud.fuente, 'hopup-lab');
  }
});

test('no copia la URL de la foto ajena de referencia', () => {
  const n = normalizar({ catalogo, esquemas, plataformasIds: ids, fechaLectura: '2026-12-21', versionOrigen: 'v1' });
  assert.equal(n.piezas[0].declara_foto_de_referencia, true);
  assert.ok(!JSON.stringify(n).includes('ejemplo.invalid'));
});

test('la compatibilidad solo dice «aparece dibujada en», con confianza baja', () => {
  const n = normalizar({ catalogo, esquemas, plataformasIds: ids, fechaLectura: '2026-12-21', versionOrigen: 'v1' });
  assert.ok(n.compat.length >= 2);
  for (const c of n.compat) assert.equal(c.confianza, 'baja');
  assert.deepEqual(n.huerfanas, []);
});

test('el emparejado explica la puntuación y no acepta por debajo del umbral', () => {
  const ok = emparejar('m16a4', new Set(['m16']));
  assert.equal(ok.estado, 'propuesta');
  const flojo = emparejar('p229', new Set(['p226']));
  assert.ok(flojo.puntuacion < UMBRAL_EMPAREJADO);
  assert.equal(flojo.estado, 'candidata_a_revisar');
  assert.ok(flojo.motivo.length > 0);
  assert.equal(emparejar('vp9', new Set()).estado, 'sin_candidato');
});
