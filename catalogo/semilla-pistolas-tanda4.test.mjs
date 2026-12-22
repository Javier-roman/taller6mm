// Umbral de contenido de la tanda 4 (pistolas de gas: Hi-Capa, Glock 17/19 y P226; ADR-0016) y casos de veredicto.
// Solo Node, sin dependencias. La integridad contra el cargador se prueba en
// packages/db/test-node/semilla-pistolas-tanda4.test.ts.
//
// Honestidad: el ADR-0016 pide 8 réplicas por plataforma, 45 accesorios, 8 tipos de pieza y 4 casos por veredicto.
// Con las fuentes oficiales leídas se llega a lo que dicen los umbrales de abajo; lo que falta está en
// docs/fuentes/pistolas-tanda4-2026-12-21.md. Estos números son el suelo real: si bajan, se pierde algo sin que nadie lo note.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const leer = (n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'));
const t4 = leer('semilla-pistolas-tanda4.json');
const cand = leer('compat-pistolas-candidatos.json');
const casos = fs.readFileSync(path.join(dir, 'compat-pistolas-casos.md'), 'utf8');
const hoy = new Date().toISOString().slice(0, 10);
const VEREDICTOS = ['compatible', 'compatible_con_adaptador', 'requiere_modificacion', 'incompatible', 'desconocido'];
const OFICIAL = { 'Tokyo Marui': 'www.tokyo-marui.co.jp' };

test('réplicas por plataforma: Hi-Capa y Glock llegan a 8; P226 se queda en 3 (única fuente oficial leída)', () => {
  const n = {};
  for (const r of t4.replicas) n[r.plataforma] = (n[r.plataforma] ?? 0) + 1;
  assert.ok(n['hi-capa'] >= 8, `Hi-Capa: ${n['hi-capa']}`);
  assert.ok(n['glock-17'] >= 8, `Glock: ${n['glock-17']}`);
  assert.ok(n.p226 >= 3, `P226: ${n.p226}`);
  assert.equal(n.p226 < 8, true, 'si la P226 llega a 8, sube el suelo de este test y quita la nota de falta');
  for (const r of t4.replicas) assert.equal(['GBB', 'CO2'].includes(r.mecanismo), true, r.id);
});

test('accesorios: suelo real de 35 y al menos 5 tipos con ≥ 3 (el umbral de 45 y 8 tipos no se alcanza)', () => {
  assert.ok(t4.accesorios.length >= 35, `accesorios: ${t4.accesorios.length}`);
  const por = new Map();
  for (const a of t4.accesorios) por.set(a.familia, (por.get(a.familia) ?? 0) + 1);
  const conTres = [...por].filter(([, c]) => c >= 3);
  assert.ok(conTres.length >= 5, JSON.stringify([...por]));
});

test('≥ 6 adaptadores y monturas con fuente https oficial y fecha', () => {
  assert.ok(cand.adaptadores_y_monturas.length >= 6);
  const ids = cand.adaptadores_y_monturas.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const a of cand.adaptadores_y_monturas) {
    assert.match(a.fuente, /^https:\/\/(www\.tokyo-marui\.co\.jp|www\.umarexusa\.com)\//, a.id);
    assert.ok(a.fecha_consulta <= hoy, a.id);
  }
});

test('casos de veredicto: ≥ 4 por veredicto, cada uno con evidencia y confianza', () => {
  const filas = casos.split('\n').filter((l) => /^\| [A-Z]\d+ \|/.test(l));
  const cuenta = Object.fromEntries(VEREDICTOS.map((v) => [v, 0]));
  for (const f of filas) {
    const c = f.split('|').map((x) => x.trim());
    assert.ok(VEREDICTOS.includes(c[4]), f);
    assert.notEqual(c[6], '', f);
    assert.match(c[7], /^(alta|media|baja)$/, f);
    cuenta[c[4]]++;
  }
  for (const v of VEREDICTOS) assert.ok(cuenta[v] >= 4, `${v}: ${cuenta[v]}`);
  // Un cruce de marca solo es «compatible» si una ficha lo dice: aquí ninguna fila Umarex-TM lo es.
  for (const f of filas) if (/Umarex/.test(f) && /\| TM|TM /.test(f)) assert.ok(!/\| compatible \|/.test(f), f);
});

test('cada cota conocida: fuente https, fecha pasada, confianza; `verified` solo en el dominio oficial de la marca', () => {
  for (const s of [...t4.replicas, ...t4.accesorios]) {
    assert.ok(s.cotas.length > 0, s.id);
    assert.ok(s.fuente.fecha_consulta <= hoy, s.id);
    for (const c of s.cotas) {
      if (c.valor === null) {
        assert.equal(c.fuente, null, s.id);
        assert.equal(c.fecha_consulta, null, s.id);
        assert.equal(c.confianza, null, s.id);
        assert.ok(c.nota, `${s.id} · ${c.clave}: sin porqué`);
      } else {
        assert.match(c.fuente, /^https:\/\//, s.id);
        assert.ok(c.fecha_consulta <= hoy, s.id);
        assert.ok(c.confianza, s.id);
      }
      if (c.estado === 'verified') {
        assert.ok(OFICIAL[s.marca], `${s.id}: marca sin dominio oficial`);
        assert.ok(
          new URL(c.fuente).host === OFICIAL[s.marca],
          `${s.id} · ${c.clave}: verified fuera del dominio oficial`,
        );
      }
    }
  }
  // Las de Umarex nunca son verified (página de tienda).
  for (const r of t4.replicas.filter((x) => x.marca === 'Umarex'))
    for (const c of r.cotas) assert.notEqual(c.estado, 'verified', r.id);
});

test('sin logos, precios ni estadísticas de videojuego', () => {
  for (const s of [...t4.replicas, ...t4.accesorios]) {
    assert.doesNotMatch(s.notas, /[¥€$]\s?\d|\d\s?(円|yen|eur|usd)/i, s.id);
    for (const c of s.cotas) assert.doesNotMatch(c.clave, /da[ñn]o|precisi|damage|accuracy|alcance|precio|fps/i, s.id);
  }
});
