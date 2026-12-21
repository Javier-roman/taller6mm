// Integridad de la semilla de la tanda 3 (`catalogo/semilla-tanda3-mp5-g36-scar.json`, B5) contra el catálogo y el
// cargador: plataformas, familias, interfaces, marcas, ids y siembra. Corre en Node.
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildCoreSeed, buildSearchSeed, slugify } from '../src/seed/build.ts';
import { loadCatalog } from '../src/seed/load.ts';
import { SemillaM4Tanda1Schema } from '../src/seed/sources.ts';
import { SemillaTanda3Schema } from '../src/seed/tanda3.ts';

const catalog = loadCatalog(path.join(import.meta.dirname, '..', '..', '..', 'catalogo'));
const t3 = SemillaTanda3Schema.parse(catalog.semillaTanda3);
const t1 = SemillaM4Tanda1Schema.parse(catalog.semillaM4Tanda1);
const plataformas = new Set((catalog.plataformas as { plataformas: { id: string }[] }).plataformas.map((p) => p.id));
const familias = new Set([
  ...(catalog.familias as { familias: { id: string }[] }).familias.map((f) => f.id),
  ...t3.familias_nuevas.map((f) => f.id),
]);
const interfaces = new Set([
  ...(catalog.interfaces as { interfaces: { id: string }[] }).interfaces.map((i) => i.id),
  ...t3.interfaces_propuestas.map((i) => i.id),
]);
const sujetos = [...t3.replicas, ...t3.accesorios];

describe('semilla tanda 3: integridad', () => {
  test('ids únicos y sin colisión con piezas, réplicas web ni la semilla M4', () => {
    const ids = sujetos.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const web = (catalog.replicasWeb as { replicas: { slug: string }[] }).replicas.map((r) => r.slug);
    const piezas = Object.values(catalog.piezas).flatMap((f) =>
      (f as { piezas: { id: string }[] }).piezas.map((p) => p.id),
    );
    const otros = [...web, ...piezas, ...t1.replicas.map((r) => r.id), ...t1.accesorios.map((a) => a.id)];
    for (const id of ids) expect(otros).not.toContain(id);
  });

  test('marca + modelo únicos y marcas declaradas', () => {
    const pares = [...t1.replicas, ...t3.replicas].map((r) => `${slugify(r.marca)}|${r.modelo}`);
    expect(new Set(pares).size).toBe(pares.length);
    const declaradas = new Set(t3.marcas.map(slugify));
    for (const s of sujetos) expect(declaradas.has(slugify(s.marca)), s.id).toBe(true);
  });

  test('claves foráneas: plataforma, familia e interfaces existen; las propuestas no duplican el catálogo', () => {
    for (const r of t3.replicas) expect(plataformas.has(r.plataforma), r.id).toBe(true);
    for (const a of t3.accesorios) {
      expect(familias.has(a.familia), a.id).toBe(true);
      for (const i of [...a.requiere, ...a.ofrece]) expect(interfaces.has(i), `${a.id} → ${i}`).toBe(true);
    }
    const catalogo = new Set((catalog.interfaces as { interfaces: { id: string }[] }).interfaces.map((i) => i.id));
    for (const p of t3.interfaces_propuestas) expect(catalogo.has(p.id), `${p.id} ya existe`).toBe(false);
    const ya = new Set((catalog.familias as { familias: { id: string }[] }).familias.map((f) => f.id));
    for (const f of t3.familias_nuevas) expect(ya.has(f.id), `${f.id} ya existe`).toBe(false);
  });

  test('se siembra todo con is_demo, las cotas oficiales llegan verificadas y las propuestas como pending', () => {
    const core = buildCoreSeed(catalog);
    const sql = core.statements.join('\n');
    for (const s of sujetos) expect(sql, s.id).toContain(`'${s.id}'`);
    for (const p of t3.interfaces_propuestas) expect(sql, p.id).toContain(`'${p.id}'`);
    expect(sql).toContain("'verified'");
    const parts = core.statements.filter((s) => /^INSERT INTO `parts`/.test(s));
    expect(parts.length).toBeGreaterThan(0);
    for (const st of parts) expect(st).not.toMatch(/,\s*0\)(,|$)/m);
    expect(buildSearchSeed(catalog).statements.join('\n')).toContain(`'${t3.accesorios[0]?.id}'`);
  });

  test('la tanda 3 es opcional: sin ella la semilla de la tanda 1 sigue construyéndose', () => {
    const { semillaTanda3: _omitida, ...sinTanda3 } = catalog;
    const sql = buildCoreSeed(sinTanda3).statements.join('\n');
    expect(sql).toContain(`'${t1.accesorios[0]?.id}'`);
    expect(sql).not.toContain(`'${t3.accesorios[0]?.id}'`);
  });
});
