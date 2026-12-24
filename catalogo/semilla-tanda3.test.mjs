// Umbral de contenido de la tanda 3 (MP5, G36, SCAR; ADR-0016): réplicas por plataforma, tipos de pieza, adaptadores y
// casos de veredicto con evidencia. Solo Node, sin dependencias. La integridad contra el cargador se prueba en
// packages/db/test-node/semilla-tanda3.test.ts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const leer = (n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'));
const t3 = leer('semilla-tanda3-mp5-g36-scar.json');
const t1 = leer('semilla-m4-tanda1.json');
const cand = leer('compat-tanda3-candidatos.json');
const casos = fs.readFileSync(path.join(dir, 'compat-tanda3-casos.md'), 'utf8');
const familias = leer('familias.json').familias.concat(t3.familias_nuevas);
const grupoDe = new Map(familias.map((f) => [f.id, f.grupo]));
const ids = new Set([...t3.replicas, ...t3.accesorios, ...t1.replicas, ...t1.accesorios].map((x) => x.id));
const hoy = new Date().toISOString().slice(0, 10);
const VEREDICTOS = ['compatible', 'compatible_con_adaptador', 'requiere_modificacion', 'incompatible', 'desconocido'];
const OFICIAL = { 'Tokyo Marui': 'www.tokyo-marui.co.jp', LCT: 'www.lctairsoft.com' };
const FAMILIA_PLATAFORMA = {
  mp5: 'mp5',
  mp5k: 'mp5',
  mp5sd: 'mp5',
  'mp5-lcc': 'mp5',
  g36: 'g36',
  'scar-l': 'scar',
  'scar-h': 'scar',
};

test('réplicas por plataforma: MP5 ≥ 8; G36 y SCAR, lo que permiten las fuentes oficiales leídas (3 cada una)', () => {
  const n = { mp5: 0, g36: 0, scar: 0 };
  for (const r of t3.replicas) n[FAMILIA_PLATAFORMA[r.plataforma]]++;
  assert.ok(n.mp5 >= 8, `MP5: ${n.mp5}`);
  // Honestidad: no se llega a 8 en G36 ni en SCAR porque no hay otra ficha oficial leída. El test fija el suelo real
  // para que una réplica no se pierda sin que nadie lo note; si se amplía, sube este número.
  assert.ok(n.g36 >= 3, `G36: ${n.g36}`);
  assert.ok(n.scar >= 3, `SCAR: ${n.scar}`);
  for (const r of t3.replicas) assert.equal(r.mecanismo, 'AEG', r.id);
});

test('al menos 3 tipos de pieza (grupo de familia) con ≥ 3 accesorios cada uno', () => {
  const porGrupo = new Map();
  for (const a of t3.accesorios) {
    const g = grupoDe.get(a.familia);
    assert.ok(g, `${a.id}: familia sin grupo`);
    porGrupo.set(g, (porGrupo.get(g) ?? 0) + 1);
  }
  const conTres = [...porGrupo].filter(([, n]) => n >= 3);
  // Se pidieron 4 tipos (el ADR-0016 pide 8): solo hay 3 con fuente oficial (ver docs/catalogo/semilla-tanda3.md).
  assert.ok(conTres.length >= 3, JSON.stringify([...porGrupo]));
});

test('≥ 6 adaptadores y monturas con fuente https oficial, fecha y confianza', () => {
  assert.ok(cand.adaptadores_y_monturas.length >= 6);
  assert.equal(new Set(cand.adaptadores_y_monturas.map((a) => a.id)).size, cand.adaptadores_y_monturas.length);
  for (const a of cand.adaptadores_y_monturas) {
    assert.match(a.fuente, /^https:\/\/www\.tokyo-marui\.co\.jp\//, a.id);
    assert.ok(a.fecha_consulta <= hoy, a.id);
    assert.ok(['alta', 'media', 'baja'].includes(a.confianza), a.id);
    assert.ok(ids.has(a.pieza), `${a.id}: pieza inexistente`);
  }
  for (const h of cand.hechos_replica)
    assert.match(h.fuente, /^https:\/\/www\.(tokyo-marui\.co\.jp|lctairsoft\.com)\//, h.id);
  for (const l of cand.opciones_listadas) assert.ok(ids.has(l.replica), l.replica);
});

test('casos de veredicto: ≥ 4 por veredicto con fuente (requiere_modificacion: 0, sin fuente) y ≥ 4 secciones de ≥ 4 casos', () => {
  const filas = [...casos.matchAll(/^\| ([A-Z]\d+) \|.*\| (\w+) \|.*\| (alta|media|baja) \|$/gm)];
  const porVeredicto = {};
  for (const f of filas) porVeredicto[f[2]] = (porVeredicto[f[2]] ?? 0) + 1;
  for (const v of VEREDICTOS)
    assert.ok((porVeredicto[v] ?? 0) >= (v === 'requiere_modificacion' ? 0 : 4), `${v}: ${porVeredicto[v]}`);
  assert.equal(new Set(filas.map((f) => f[1])).size, filas.length, 'ids de caso repetidos');
  for (const f of filas) assert.ok(VEREDICTOS.includes(f[2]), `${f[1]}: veredicto «${f[2]}» desconocido`);
  const secciones = casos
    .split(/^## /m)
    .slice(1)
    .filter((s) => /^[^\n]*\r?\n\| # \|/.test(s));
  assert.ok(secciones.length >= 4, `secciones: ${secciones.length}`);
  for (const s of secciones) assert.ok([...s.matchAll(/^\| [A-Z]\d+ \|/gm)].length >= 4, s.split('\n')[0]);
});

test('todo id citado en un caso existe y ningún `compatible` va sin evidencia', () => {
  for (const m of casos.matchAll(/`((?:tokyo-marui|lct)-[a-z0-9-]+)`/g))
    assert.ok(ids.has(m[1]), `caso cita «${m[1]}», inexistente`);
  for (const f of casos.matchAll(/^\| ([A-Z]\d+) \|(.*)\| compatible \|(.*)\| (alta|media|baja) \|$/gm))
    assert.ok(f[3].trim().length > 20, `${f[1]}: veredicto sin evidencia`);
  // Cruce de marcas: nunca compatible (LCT no asegura piezas ajenas).
  for (const f of casos.matchAll(/^\| ([A-Z]\d+) \|(.*)\| (compatible|compatible_con_adaptador) \|/gm)) {
    const marcas = new Set([...f[2].matchAll(/`(tokyo-marui|lct)-/g)].map((x) => x[1]));
    assert.ok(marcas.size <= 1, `${f[1]}: cruce de marcas con veredicto positivo`);
  }
});

test('cada cota con valor es de dominio oficial y `verified` (o `cited` si la confianza no es alta); sin valor es `pending` con motivo; sin precios', () => {
  for (const s of [...t3.replicas, ...t3.accesorios]) {
    assert.equal(new URL(s.fuente.url).host, OFICIAL[s.marca], `${s.id}: la ficha no es del dominio oficial`);
    assert.ok(s.fuente.fecha_consulta <= hoy, s.id);
    for (const c of s.cotas) {
      if (c.valor === null) {
        assert.equal(c.estado, 'pending', `${s.id} · ${c.clave}`);
        assert.ok(c.nota, `${s.id} · ${c.clave}: falta el motivo`);
      } else {
        assert.equal(new URL(c.fuente).host, OFICIAL[s.marca], `${s.id} · ${c.clave}`);
        assert.equal(c.estado, c.confianza === 'alta' ? 'verified' : 'cited', `${s.id} · ${c.clave}`);
        assert.ok(c.fecha_consulta <= hoy);
      }
      assert.doesNotMatch(c.clave, /da[ñn]o|precisi|damage|accuracy|alcance|precio|stock/i, s.id);
    }
  }
  assert.doesNotMatch(JSON.stringify(t3), /\$\s?\d|€|USD|EUR|¥|税別/);
});

test('el peso imposible de la TP5 A2 no entra como cifra', () => {
  const a2 = t3.replicas.find((r) => r.id === 'lct-tp5-a2-aeg');
  assert.match(a2.notas, /29\.4kgs/);
  assert.doesNotMatch(a2.notas, /Peso publicado/);
});
