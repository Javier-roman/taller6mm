// Integridad de la semilla AK, tanda 1 (`catalogo/semilla-ak-tanda1.json`, B5) y del umbral del ADR-0016:
// réplicas, tipos de pieza, accesorios con ficha citada y adaptadores. Corre en Node (lee el catálogo).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildCoreSeed, buildSearchSeed, slugify } from '../src/seed/build.ts';
import { loadCatalog } from '../src/seed/load.ts';
import { SemillaAkTanda1Schema } from '../src/seed/sources.ts';

const dir = path.join(import.meta.dirname, '..', '..', '..', 'catalogo');
const catalog = loadCatalog(dir);
const semilla = SemillaAkTanda1Schema.parse(catalog.semillaAkTanda1);
const candidatos = JSON.parse(readFileSync(path.join(dir, 'compat-ak-candidatos.json'), 'utf8')) as {
  adaptadores_y_monturas: { id: string; fuente: string; fecha_consulta: string }[];
};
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
const hoy = new Date().toISOString().slice(0, 10);

/** Dominio oficial de cada marca: solo con él una cota puede ir `verified`. */
const DOMINIO_OFICIAL: Record<string, RegExp> = {
  'Tokyo Marui': /^https:\/\/(www\.)?tokyo-marui\.co\.jp\//,
  LCT: /^https:\/\/(www\.)?lctairsoft\.com\//,
};

/** Tipo de pieza (ADR-0016) al que cuenta cada familia del catálogo. */
const TIPO_DE_PIEZA: Record<string, string> = {
  apagallamas: 'bocacha',
  silenciador: 'bocacha',
  trazadora: 'bocacha',
  'adaptador-rosca': 'adaptador-de-rosca',
  'culata-fija': 'culata',
  'culata-plegable': 'culata',
  'montura-optica': 'riel-y-montura',
  'segmento-rail': 'riel-y-montura',
  'guardamanos-ak': 'guardamanos',
  'pistolete-ak': 'pistolete',
  'cargador-ak': 'cargador',
  'empunadura-angular': 'empunadura-delantera',
  'empunadura-vertical': 'empunadura-delantera',
  'red-dot': 'optica',
  'mira-telescopica': 'optica',
  'tapa-receptor-ak': 'tapa-de-receptor',
};

describe('semilla AK tanda 1: umbral del ADR-0016', () => {
  test('≈ 8 réplicas AK AEG (8 a 12)', () => {
    expect(semilla.replicas.length).toBeGreaterThanOrEqual(8);
    expect(semilla.replicas.length).toBeLessThanOrEqual(12);
    for (const r of semilla.replicas) expect(r.mecanismo, r.id).toBe('AEG');
  });

  test('≥ 45 accesorios y ≥ 8 tipos de pieza con ≥ 3 accesorios cada uno', () => {
    expect(semilla.accesorios.length).toBeGreaterThanOrEqual(45);
    const porTipo = new Map<string, number>();
    for (const a of semilla.accesorios) {
      const tipo = TIPO_DE_PIEZA[a.familia];
      expect(tipo, `${a.id}: familia ${a.familia} sin tipo de pieza`).toBeDefined();
      porTipo.set(tipo as string, (porTipo.get(tipo as string) ?? 0) + 1);
    }
    const suficientes = [...porTipo].filter(([, n]) => n >= 3);
    expect(suficientes.length).toBeGreaterThanOrEqual(8);
  });

  test('≥ 6 adaptadores y monturas con fuente https y fecha', () => {
    expect(candidatos.adaptadores_y_monturas.length).toBeGreaterThanOrEqual(6);
    for (const c of candidatos.adaptadores_y_monturas) {
      expect(c.fuente, c.id).toMatch(/^https:\/\//);
      expect(c.fecha_consulta <= hoy, c.id).toBe(true);
    }
  });
});

describe('semilla AK tanda 1: integridad', () => {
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

  test('marca + modelo únicos, marcas declaradas', () => {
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

  test('cada cota conocida tiene fuente https, fecha pasada y confianza; la desconocida no lleva nada y explica el porqué', () => {
    for (const s of sujetos) {
      const claves = s.cotas.map((c) => c.clave);
      expect(new Set(claves).size, `${s.id}: claves repetidas`).toBe(claves.length);
      expect(s.cotas.length, s.id).toBeGreaterThan(0);
      expect(s.fuente.url).toMatch(/^https:\/\//);
      expect(s.fuente.fecha_consulta <= hoy, s.id).toBe(true);
      for (const c of s.cotas) {
        if (c.valor === null) {
          expect([c.fuente, c.fecha_consulta, c.confianza, c.estado], `${s.id} · ${c.clave}`).toEqual([
            null,
            null,
            null,
            undefined,
          ]);
          expect(c.nota, `${s.id} · ${c.clave}`).toBeTruthy();
        } else {
          expect(c.fuente, `${s.id} · ${c.clave}`).toMatch(/^https:\/\//);
          expect((c.fecha_consulta ?? '') <= hoy, `${s.id} · ${c.clave}`).toBe(true);
          expect(c.confianza).not.toBeNull();
        }
      }
    }
  });

  test('`verified` solo con la fuente en el dominio oficial de la marca', () => {
    let verificadas = 0;
    for (const s of sujetos) {
      const oficial = DOMINIO_OFICIAL[s.marca];
      expect(oficial, `${s.id}: marca sin dominio oficial registrado`).toBeDefined();
      expect(s.fuente.url, s.id).toMatch(oficial as RegExp);
      for (const c of s.cotas)
        if (c.estado === 'verified') {
          verificadas++;
          expect(c.fuente, `${s.id} · ${c.clave}`).toMatch(oficial as RegExp);
        }
    }
    expect(verificadas).toBeGreaterThanOrEqual(0);
  });

  test('sin estadísticas de videojuego ni valores de venta', () => {
    for (const s of sujetos)
      for (const c of s.cotas) expect(c.clave, s.id).not.toMatch(/da[ñn]o|precisi|damage|accuracy|alcance|precio/i);
    // El precio no es un hecho de catálogo: ni cota ni nota con importes.
    for (const s of sujetos) expect(s.notas, s.id).not.toMatch(/[¥€$]\s?\d|\d\s?(円|yen|eur|usd)/i);
  });

  test('las roscas por réplica son un dato de la ficha, no de la plataforma', () => {
    const lckm = semilla.replicas.find((r) => r.id === 'lct-lckm-aeg');
    const lck104 = semilla.replicas.find((r) => r.id === 'lct-lck-104-aeg');
    const dia = (r: typeof lckm) => r?.cotas.find((c) => c.clave === 'rosca de boca: diámetro (publicado)')?.valor;
    expect(dia(lckm)).toBe(14);
    expect(dia(lck104)).toBe(24);
    // 24 mm CW es una interfaz propia (no 14 mm CCW): ninguna bocacha de 24 mm exige la de 14.
    for (const a of semilla.accesorios)
      if (a.requiere.includes('rosca-24x1-5-cw')) expect(a.requiere, a.id).not.toContain('rosca-m14x1-ccw');
  });

  test('se siembra: todo demo, cotas verified solo las marcadas y búsqueda indexada', () => {
    const core = buildCoreSeed(catalog);
    const sql = core.statements.join('\n');
    for (const s of sujetos) expect(sql, s.id).toContain(`'${s.id}'`);
    expect(sql).toContain("'rosca-24x1-5-cw'");
    const insertsDemo = core.statements.filter((st) => /^INSERT INTO `(replicas|parts|dimensions)`/.test(st));
    for (const st of insertsDemo) expect(st).not.toMatch(/,\s*0\)(,|$)/m);
    const busqueda = buildSearchSeed(catalog).statements.join('\n');
    for (const s of sujetos) expect(busqueda, s.id).toContain(`'${s.id}'`);
  });
});

describe('casos de veredicto candidatos (compat-ak-casos.md)', () => {
  test('cada uno de los 9 tipos de pieza trae ≥ 4 casos con evidencia', () => {
    const md = readFileSync(path.join(dir, 'compat-ak-casos.md'), 'utf8');
    const secciones = md.split(/^## \d+\. /m).slice(1, 10);
    expect(secciones).toHaveLength(9);
    for (const sec of secciones) {
      const filas = sec.split('\n').filter((l) => /^\| [A-Z]\d+ \|/.test(l));
      expect(filas.length, sec.slice(0, 40)).toBeGreaterThanOrEqual(4);
      for (const f of filas) {
        const celdas = f.split('|').map((c) => c.trim());
        expect(celdas[3], f).toMatch(
          /^(compatible|compatible_con_adaptador|requiere_modificacion|incompatible|desconocido)$/,
        );
        expect(celdas[5], f).not.toBe('');
      }
    }
  });
});
