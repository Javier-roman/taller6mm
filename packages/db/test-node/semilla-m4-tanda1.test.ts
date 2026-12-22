// Integridad de la semilla de la Fase 2, tanda 1 (`catalogo/semilla-m4-tanda1.json`): fuente, fecha y confianza en cada
// cota conocida, lo desconocido sin valor, sin duplicados y con claves foráneas válidas. Corre en Node (lee el catálogo).
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildCoreSeed, buildSearchSeed, cotaSemilla, slugify } from '../src/seed/build.ts';
import { loadCatalog } from '../src/seed/load.ts';
import { esDominioOficial, SemillaM4Tanda1Schema } from '../src/seed/sources.ts';

const catalog = loadCatalog(path.join(import.meta.dirname, '..', '..', '..', 'catalogo'));
const semilla = SemillaM4Tanda1Schema.parse(catalog.semillaM4Tanda1);
const plataformas = new Set((catalog.plataformas as { plataformas: { id: string }[] }).plataformas.map((p) => p.id));
const familias = new Set((catalog.familias as { familias: { id: string }[] }).familias.map((f) => f.id));
const interfaces = new Set((catalog.interfaces as { interfaces: { id: string }[] }).interfaces.map((i) => i.id));
const sujetos = [
  ...semilla.replicas.map((r) => ({ tipo: 'replica' as const, ...r })),
  ...semilla.accesorios.map((a) => ({ tipo: 'part' as const, ...a })),
];
const hoy = new Date().toISOString().slice(0, 10);

describe('semilla M4 tanda 1', () => {
  test('el tamaño es el de la tanda pequeña', () => {
    expect(semilla.replicas.length).toBeGreaterThanOrEqual(6);
    expect(semilla.replicas.length).toBeLessThanOrEqual(10);
    expect(semilla.accesorios.length).toBeGreaterThanOrEqual(15);
  });

  test('ids únicos y sin colisión con piezas ni réplicas ya sembradas', () => {
    const ids = sujetos.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const web = (catalog.replicasWeb as { replicas: { slug: string }[] }).replicas.map((r) => r.slug);
    const piezas = Object.values(catalog.piezas).flatMap((f) =>
      (f as { piezas: { id: string }[] }).piezas.map((p) => p.id),
    );
    for (const id of ids) expect([...web, ...piezas]).not.toContain(id);
  });

  test('marca + modelo no se repiten (índice único de réplicas) y las marcas están declaradas', () => {
    const pares = semilla.replicas.map((r) => `${slugify(r.marca)}|${r.modelo}`);
    expect(new Set(pares).size).toBe(pares.length);
    const declaradas = new Set(semilla.marcas.map(slugify));
    for (const s of sujetos) expect(declaradas.has(slugify(s.marca)), s.id).toBe(true);
  });

  test('claves foráneas: plataforma, familia de piezas e interfaces existen', () => {
    for (const r of semilla.replicas) expect(plataformas.has(r.plataforma), r.id).toBe(true);
    for (const a of semilla.accesorios) {
      expect(familias.has(a.familia), a.id).toBe(true);
      for (const i of [...a.requiere, ...a.ofrece]) expect(interfaces.has(i), `${a.id} → ${i}`).toBe(true);
    }
  });

  test('cada cota conocida tiene fuente https, fecha pasada y confianza; la desconocida no lleva nada', () => {
    for (const s of sujetos) {
      const claves = s.cotas.map((c) => c.clave);
      expect(new Set(claves).size, `${s.id}: claves repetidas`).toBe(claves.length);
      expect(s.fuente.fecha_consulta <= hoy, s.id).toBe(true);
      for (const c of s.cotas) {
        if (c.valor === null) {
          expect([c.fuente, c.fecha_consulta, c.confianza], `${s.id} · ${c.clave}`).toEqual([null, null, null]);
          expect(c.nota, `${s.id} · ${c.clave}: la bandera de «desconocido» necesita su motivo`).toBeTruthy();
        } else {
          expect(c.fuente, `${s.id} · ${c.clave}`).toMatch(/^https:\/\//);
          expect(c.fecha_consulta, `${s.id} · ${c.clave}`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
          expect((c.fecha_consulta ?? '') <= hoy).toBe(true);
          expect(c.confianza).not.toBeNull();
        }
      }
    }
  });

  test('toda réplica y accesorio cita la fuente oficial del fabricante y al menos una cota', () => {
    for (const s of sujetos) {
      expect(s.fuente.url).toMatch(/^https:\/\//);
      expect(s.cotas.length, s.id).toBeGreaterThan(0);
    }
  });

  test('sin estadísticas de videojuego (daño, precisión…) ni valores de venta', () => {
    for (const s of sujetos)
      for (const c of s.cotas) expect(c.clave, s.id).not.toMatch(/da[ñn]o|precisi|damage|accuracy|alcance|precio/i);
  });

  test('las pulgadas se convierten a mm y conservan la cifra publicada en la nota', () => {
    const fila = cotaSemilla('part', 'x', {
      clave: 'largo',
      valor: 1.6,
      unidad: 'in',
      estado: 'cited',
      fuente: 'https://example.com/ficha',
      fecha_consulta: '2026-12-15',
      confianza: 'alta',
      nota: null,
    });
    expect(fila.value).toBe(40.64);
    expect(fila.unit).toBe('mm');
    expect(fila.note).toBe('Publicado como 1.6 in.');
  });

  test('cada cota conocida declara su estado; verified solo con dominio oficial de la marca y confianza alta (principio 2)', () => {
    for (const s of sujetos)
      for (const c of s.cotas) {
        if (c.valor === null) {
          expect(c.estado, `${s.id} · ${c.clave}`).toBeNull();
          continue;
        }
        expect(['verified', 'cited'], `${s.id} · ${c.clave}`).toContain(c.estado);
        if (c.estado === 'verified') {
          expect(esDominioOficial(s.marca, c.fuente ?? ''), `${s.id} · ${c.clave}: ${c.fuente}`).toBe(true);
          expect(c.confianza).toBe('alta');
        }
      }
  });

  test('una cota verified con fuente de otro dominio se rechaza', () => {
    const copia = structuredClone(catalog.semillaM4Tanda1) as {
      accesorios: { cotas: { estado: string | null; fuente: string | null }[] }[];
    };
    const cota = copia.accesorios.flatMap((a) => a.cotas).find((c) => c.estado === 'verified');
    if (!cota) throw new Error('la semilla debería tener alguna cota verified');
    cota.fuente = 'https://www.evike.com/products/1';
    expect(() => SemillaM4Tanda1Schema.parse(copia)).toThrow(/dominio oficial/);
  });

  test('los ejes sin etiquetar de Holosun quedan desconocidos y el resto no pasa de citada/media', () => {
    const holosun = semilla.accesorios.filter((a) => a.marca === 'Holosun');
    expect(holosun.length).toBe(5);
    for (const a of holosun)
      for (const c of a.cotas) {
        if (/del cuerpo$|^ventana · (alto|ancho)$/.test(c.clave)) expect(c.valor, `${a.id} · ${c.clave}`).toBeNull();
        else if (c.valor !== null && c.estado === 'cited') expect(c.confianza).toBe('media');
      }
  });

  test('construye la semilla: todo is_demo, cotas en la tabla y búsqueda indexada', () => {
    const core = buildCoreSeed(catalog);
    const sql = core.statements.join('\n');
    for (const s of sujetos) expect(sql, s.id).toContain(`'${s.id}'`);
    // Ninguna fila de replicas/parts/dimensions de la semilla con is_demo distinto de 1.
    const insertsDemo = core.statements.filter((st) => /^INSERT INTO `(replicas|parts|dimensions)`/.test(st));
    expect(insertsDemo.length).toBeGreaterThan(0);
    for (const st of insertsDemo) expect(st).not.toMatch(/,\s*0\)(,|$)/m);
    const busqueda = buildSearchSeed(catalog).statements.join('\n');
    for (const s of sujetos) expect(busqueda, s.id).toContain(`'${s.id}'`);
  });
});
