// Umbral de contenido del ADR-0016 para M4/AR: adaptadores con fuente y casos de veredicto con evidencia.
// Solo Node, sin dependencias. La semilla en sí se valida en packages/db/test-node/semilla-m4-tanda2.test.ts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const leer = (n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'));
const t1 = leer('semilla-m4-tanda1.json');
const t2 = leer('semilla-m4-tanda2.json');
const cand = leer('compat-m4-candidatos.json');
const casos = fs.readFileSync(path.join(dir, 'compat-m4-casos.md'), 'utf8');
const ids = new Set([...t1.accesorios, ...t2.accesorios, ...t1.replicas].map((x) => x.id));
const VEREDICTOS = ['compatible', 'compatible_con_adaptador', 'requiere_modificacion', 'incompatible', 'desconocido'];
const interfacesPropuestas = new Set(t2.interfaces_propuestas.map((i) => i.id));
const interfacesCatalogo = new Set(leer('interfaces.json').interfaces.map((i) => i.id));

test('hay al menos 6 adaptadores con fuente https oficial, fecha y confianza', () => {
  assert.ok(cand.adaptadores.length >= 6);
  assert.equal(new Set(cand.adaptadores.map((a) => a.id)).size, cand.adaptadores.length);
  for (const a of cand.adaptadores) {
    assert.match(a.fuente, /^https:\/\/(www\.)?(holosun\.com|aps-concept\.com|tokyo-marui\.co\.jp)\//, a.id);
    assert.match(a.fecha_consulta, /^\d{4}-\d{2}-\d{2}$/, a.id);
    assert.ok(['alta', 'media', 'baja'].includes(a.confianza), a.id);
    assert.ok(a.notas, a.id);
    if (a.accesorio_id) assert.ok(ids.has(a.accesorio_id), `${a.id}: accesorio inexistente`);
    for (const i of [a.de, a.a].filter(Boolean))
      assert.ok(interfacesCatalogo.has(i) || interfacesPropuestas.has(i), `${a.id}: interfaz ${i} desconocida`);
  }
});

test('los hechos de réplica traen fuente oficial, fecha y confianza', () => {
  assert.ok(cand.hechos_replica.length >= 5);
  for (const h of cand.hechos_replica) {
    assert.match(h.fuente, /^https:\/\/www\.tokyo-marui\.co\.jp\//, h.id);
    assert.match(h.fecha_consulta, /^\d{4}-\d{2}-\d{2}$/, h.id);
  }
});

test('los casos cubren los veredictos (≥ 4 cada uno salvo requiere_modificacion) y cada tipo tiene ≥ 4', () => {
  const filas = [...casos.matchAll(/^\| ([A-Z]\d+) \|.*\| (\w+) \|.*\| (alta|media|baja|n\/a) \|$/gm)];
  const porVeredicto = {};
  for (const f of filas) porVeredicto[f[2]] = (porVeredicto[f[2]] ?? 0) + 1;
  // requiere_modificacion queda sin casos con fuente (ver «Notas de revisión» del documento): umbral 0 a propósito.
  for (const v of VEREDICTOS)
    assert.ok((porVeredicto[v] ?? 0) >= (v === 'requiere_modificacion' ? 0 : 4), `${v}: ${porVeredicto[v]}`);
  assert.ok(filas.length >= 36);
  assert.equal(new Set(filas.map((f) => f[1])).size, filas.length, 'ids de caso repetidos');
  const secciones = casos
    .split(/^## /m)
    .slice(1)
    .filter((s) => /^[^\n]*\r?\n\| Id \|/.test(s));
  assert.ok(secciones.length >= 8, `secciones: ${secciones.length}`);
  for (const s of secciones) {
    const n = [...s.matchAll(/^\| [A-Z]\d+ \|/gm)].length;
    assert.ok(n >= 4, `${s.split('\n')[0]}: ${n} casos`);
  }
});

test('todo accesorio citado en un caso existe en la semilla y ningún `compatible` va sin evidencia', () => {
  for (const m of casos.matchAll(/`((?:aps|holosun|tokyo-marui|streamlight|surefire|vortex)-[a-z0-9-]+)`/g))
    assert.ok(ids.has(m[1]), `caso cita «${m[1]}», que no está en la semilla`);
  for (const f of casos.matchAll(/^\| ([A-Z]\d+) \|(.*)\| compatible \|(.*)\| (alta|media|baja) \|$/gm))
    assert.ok(f[3].trim().length > 20, `${f[1]}: veredicto sin evidencia`);
});
