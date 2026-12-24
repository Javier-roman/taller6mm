// Integridad de la semilla de la tanda 2 (`catalogo/semilla-m4-tanda2.json`, B5 del plan del MVP) y del umbral de
// contenido del ADR-0016: ≥ 8 tipos de pieza, ≥ 45 accesorios con ficha citada (≥ 3 por tipo). Corre en Node.
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildCoreSeed, buildSearchSeed } from '../src/seed/build.ts';
import { loadCatalog } from '../src/seed/load.ts';
import { SemillaM4Tanda1Schema, SemillaM4Tanda2Schema } from '../src/seed/sources.ts';

const catalog = loadCatalog(path.join(import.meta.dirname, '..', '..', '..', 'catalogo'));
const t1 = SemillaM4Tanda1Schema.parse(catalog.semillaM4Tanda1);
const t2 = SemillaM4Tanda2Schema.parse(catalog.semillaM4Tanda2);
const familias = (catalog.familias as { familias: { id: string; grupo: string }[] }).familias;
const grupoDe = new Map(familias.map((f) => [f.id, f.grupo]));
const interfaces = new Set((catalog.interfaces as { interfaces: { id: string }[] }).interfaces.map((i) => i.id));
const propuestas = new Set(t2.interfaces_propuestas.map((i) => i.id));
const hoy = new Date().toISOString().slice(0, 10);
/** Dominios oficiales por marca: una cota solo es `verified` si su fuente cuelga de uno de ellos y su confianza es alta. */
const OFICIALES: Record<string, string[]> = {
  APS: ['aps-concept.com', 'www.aps-concept.com'],
  Holosun: ['www.holosun.com'],
  'Tokyo Marui': ['www.tokyo-marui.co.jp'],
};

describe('semilla M4 tanda 2', () => {
  const todos = [...t1.accesorios, ...t2.accesorios];

  test('umbral del ADR-0016: ≥ 45 accesorios y ≥ 8 tipos (grupos de familia) con ≥ 3 cada uno', () => {
    expect(todos.length).toBeGreaterThanOrEqual(45);
    const porGrupo = new Map<string, number>();
    for (const a of todos) {
      const g = grupoDe.get(a.familia);
      expect(g, `${a.id}: familia sin grupo`).toBeTruthy();
      porGrupo.set(g as string, (porGrupo.get(g as string) ?? 0) + 1);
    }
    const conTres = [...porGrupo].filter(([, n]) => n >= 3);
    expect(conTres.length, JSON.stringify([...porGrupo])).toBeGreaterThanOrEqual(8);
  });

  test('ids únicos entre ambas tandas y sin colisión con réplicas ni piezas generadas', () => {
    const ids = [...t1.replicas.map((r) => r.id), ...todos.map((a) => a.id)];
    expect(new Set(ids).size).toBe(ids.length);
    const web = (catalog.replicasWeb as { replicas: { slug: string }[] }).replicas.map((r) => r.slug);
    const piezas = Object.values(catalog.piezas).flatMap((f) =>
      (f as { piezas: { id: string }[] }).piezas.map((p) => p.id),
    );
    for (const a of t2.accesorios) expect([...web, ...piezas]).not.toContain(a.id);
  });

  test('claves foráneas: familia, marca declarada e interfaces (del catálogo o propuestas con fuente)', () => {
    const marcas = new Set(t2.marcas);
    for (const a of t2.accesorios) {
      expect(grupoDe.has(a.familia), a.id).toBe(true);
      expect(marcas.has(a.marca), `${a.id}: marca sin declarar`).toBe(true);
      for (const i of [...a.requiere, ...a.ofrece])
        expect(interfaces.has(i) || propuestas.has(i), `${a.id} → ${i}`).toBe(true);
    }
    for (const p of t2.interfaces_propuestas) {
      expect(interfaces.has(p.id), `${p.id}: ya existe, no se propone`).toBe(false);
      expect(p.fuente.fecha_consulta <= hoy).toBe(true);
    }
  });

  test('cada cota: con valor lleva fuente https, fecha y confianza; sin valor, nada y `pending`; `verified` solo en dominio oficial y con confianza alta', () => {
    for (const a of t2.accesorios) {
      expect(a.fuente.fecha_consulta <= hoy, a.id).toBe(true);
      expect(a.cotas.length, a.id).toBeGreaterThan(0);
      const claves = a.cotas.map((c) => c.clave);
      expect(new Set(claves).size, `${a.id}: claves repetidas`).toBe(claves.length);
      const dominios = OFICIALES[a.marca] ?? [];
      expect(dominios.length, `${a.id}: marca sin dominio oficial registrado`).toBeGreaterThan(0);
      expect(dominios, `${a.id}: la ficha no es del dominio oficial`).toContain(new URL(a.fuente.url).host);
      for (const c of a.cotas) {
        if (c.valor === null) {
          expect(c.estado, `${a.id} · ${c.clave}`).toBe('pending');
          expect(c.nota, `${a.id} · ${c.clave}: el motivo de «desconocido»`).toBeTruthy();
        } else {
          expect(c.fuente, `${a.id} · ${c.clave}`).toMatch(/^https:\/\//);
          const host = new URL(c.fuente ?? '').host;
          expect(c.estado, `${a.id} · ${c.clave}`).toBe(
            dominios.includes(host) && c.confianza === 'alta' ? 'verified' : 'cited',
          );
        }
      }
    }
  });

  test('sin estadísticas de videojuego, precios ni stock en las cotas', () => {
    for (const a of t2.accesorios)
      for (const c of a.cotas)
        expect(c.clave, a.id).not.toMatch(/da[ñn]o|precisi|damage|accuracy|alcance|precio|stock/i);
    expect(JSON.stringify(t2)).not.toMatch(/\$\s?\d|€|USD|EUR/);
  });

  test('se siembra todo con is_demo, las cotas `verified` llegan verificadas y las interfaces propuestas como `pending` con su fuente', () => {
    const core = buildCoreSeed(catalog);
    const sql = core.statements.join('\n');
    for (const a of t2.accesorios) expect(sql, a.id).toContain(`'${a.id}'`);
    const parts = core.statements.filter((s) => /^INSERT INTO `parts`/.test(s));
    expect(parts.length).toBeGreaterThan(0);
    for (const st of parts) expect(st).not.toMatch(/,\s*0\)(,|$)/m);
    for (const p of t2.interfaces_propuestas) expect(sql, p.id).toContain(`'${p.id}'`);
    expect(sql).toContain("'verified'");
    expect(buildSearchSeed(catalog).statements.join('\n')).toContain(`'${t2.accesorios[0]?.id}'`);
  });

  test('la tanda 2 es opcional: sin ella la semilla de la tanda 1 sigue construyéndose', () => {
    const { semillaM4Tanda2: _omitida, ...sinTanda2 } = catalog;
    const core = buildCoreSeed(sinTanda2);
    const sql = core.statements.join('\n');
    expect(sql).toContain(`'${t1.accesorios[0]?.id}'`);
    expect(sql).not.toContain(`'${t2.accesorios[0]?.id}'`);
  });
});
