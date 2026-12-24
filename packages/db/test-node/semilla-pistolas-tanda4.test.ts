// Integridad de la semilla de pistolas (tanda 4, `catalogo/semilla-pistolas-tanda4.json`) contra el cargador.
// El umbral de contenido y los casos de veredicto se prueban en `catalogo/semilla-pistolas-tanda4.test.mjs`.
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildCoreSeed, buildSearchSeed, slugify } from '../src/seed/build.ts';
import { loadCatalog } from '../src/seed/load.ts';
import { SemillaPistolasTanda4Schema } from '../src/seed/tanda4.ts';

const dir = path.join(import.meta.dirname, '..', '..', '..', 'catalogo');
const catalog = loadCatalog(dir);
const semilla = SemillaPistolasTanda4Schema.parse(catalog.semillaPistolasTanda4);
const plataformas = new Set((catalog.plataformas as { plataformas: { id: string }[] }).plataformas.map((p) => p.id));
const familias = new Set([
  ...(catalog.familias as { familias: { id: string }[] }).familias.map((f) => f.id),
  ...semilla.familias_nuevas.map((f) => f.id),
]);
const interfaces = new Set([
  ...(catalog.interfaces as { interfaces: { id: string }[] }).interfaces.map((i) => i.id),
  ...semilla.interfaces_nuevas.map((i) => i.id),
]);
const sujetos = [...semilla.replicas, ...semilla.accesorios];

describe('semilla de pistolas, tanda 4: integridad', () => {
  test('ids únicos y sin colisión con piezas, réplicas web ni la semilla M4', () => {
    const ids = sujetos.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const m4 = catalog.semillaM4Tanda1 as { replicas: { id: string }[]; accesorios: { id: string }[] };
    const web = (catalog.replicasWeb as { replicas: { slug: string }[] }).replicas.map((r) => r.slug);
    const piezas = Object.values(catalog.piezas).flatMap((f) =>
      (f as { piezas: { id: string }[] }).piezas.map((p) => p.id),
    );
    const otros = [...web, ...piezas, ...m4.replicas.map((r) => r.id), ...m4.accesorios.map((a) => a.id)];
    for (const id of ids) expect(otros).not.toContain(id);
  });

  test('marca + modelo únicos y marcas declaradas', () => {
    const pares = semilla.replicas.map((r) => `${slugify(r.marca)}|${r.modelo}`);
    expect(new Set(pares).size).toBe(pares.length);
    const declaradas = new Set(semilla.marcas.map(slugify));
    for (const s of sujetos) expect(declaradas.has(slugify(s.marca)), s.id).toBe(true);
  });

  test('claves foráneas: plataforma, familia e interfaces existen', () => {
    for (const r of semilla.replicas) expect(plataformas.has(r.plataforma), r.id).toBe(true);
    for (const a of semilla.accesorios) {
      expect(familias.has(a.familia), a.id).toBe(true);
      for (const i of [...a.requiere, ...a.ofrece]) expect(interfaces.has(i), `${a.id} → ${i}`).toBe(true);
    }
  });

  test('el pozo de cada cargador es el de su plataforma', () => {
    const pozos = new Map(
      (catalog.plataformas as { plataformas: { id: string; pozo_cargador: string | null }[] }).plataformas.map((p) => [
        p.id,
        p.pozo_cargador,
      ]),
    );
    const esperado = ['pozo-hi-capa', 'pozo-glock-gbb', 'pozo-p226'];
    for (const p of ['hi-capa', 'glock-17', 'p226']) expect(esperado).toContain(pozos.get(p));
    for (const a of semilla.accesorios.filter((x) => x.familia === 'cargador-pistola-gbb'))
      expect(a.requiere.length, a.id).toBe(1);
  });

  test('se siembra: todo demo, cotas verified solo las marcadas y búsqueda indexada', () => {
    const core = buildCoreSeed(catalog);
    const sql = core.statements.join('\n');
    for (const s of sujetos) expect(sql, s.id).toContain(`'${s.id}'`);
    expect(sql).toContain("'rail-20mm-tm'");
    const insertsDemo = core.statements.filter((st) => /^INSERT INTO `(replicas|parts|dimensions)`/.test(st));
    for (const st of insertsDemo) expect(st).not.toMatch(/,\s*0\)(,|$)/m);
    const busqueda = buildSearchSeed(catalog).statements.join('\n');
    for (const s of sujetos) expect(busqueda, s.id).toContain(`'${s.id}'`);
  });
});
