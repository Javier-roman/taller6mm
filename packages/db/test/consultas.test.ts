// Consultas de fichas y búsqueda contra D1 real (workerd) con las semillas de demostración.
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, test } from 'vitest';
import {
  type Bases,
  buscar,
  cargarPieza,
  cargarPlataforma,
  cargarReplica,
  expresionFts,
  leerParametros,
  opcionesFiltros,
  rutasDeFichas,
} from '../src/consultas.ts';

const bases = (): Bases => ({ core: env.CORE, busqueda: env.BUSQUEDA });
const params = (query: string) => {
  const r = leerParametros(new URLSearchParams(query));
  if (!r.success) throw new Error(r.error.message);
  return r.data;
};

beforeAll(async () => {
  await applyD1Migrations(env.CORE, env.CORE_MIGRATIONS);
  await applyD1Migrations(env.BUSQUEDA, env.BUSQUEDA_MIGRATIONS);
  await env.CORE.batch(env.CORE_SEED.map((s) => env.CORE.prepare(s)));
  await env.BUSQUEDA.batch(env.BUSQUEDA_SEED.map((s) => env.BUSQUEDA.prepare(s)));
});

describe('expresionFts', () => {
  test('solo palabras entre comillas y la última como prefijo', () => {
    expect(expresionFts('  M4A1 cañón ')).toBe('"m4a1" AND "cañón"*');
    expect(expresionFts('---')).toBeNull();
    expect(expresionFts('ak74')).toBe('("ak74"* OR ("ak" "74"*))');
    expect(expresionFts('')).toBeNull();
  });

  test('entradas hostiles no producen error de sintaxis en FTS5 real', async () => {
    const hostiles = [
      '"',
      '""',
      '-',
      '*',
      'NEAR(',
      'a OR',
      'AND',
      'name:',
      '{name}:x',
      '^m4',
      "'; DROP TABLE search_catalog;--",
      'm4 NOT',
      '(((',
      '\u0000',
      'ñ'.repeat(300),
      '🔫 m4',
    ];
    for (const q of hostiles) {
      const expr = expresionFts(q);
      if (expr === null) continue;
      await expect(
        env.BUSQUEDA.prepare('SELECT entity_id FROM search_catalog WHERE search_catalog MATCH ? LIMIT 5')
          .bind(expr)
          .all(),
      ).resolves.toBeDefined();
    }
    // La tabla sigue ahí.
    expect(await env.BUSQUEDA.prepare('SELECT count(*) AS n FROM search_catalog').first<number>('n')).toBeGreaterThan(
      0,
    );
  });
});

describe('leerParametros', () => {
  test('valores válidos y por defecto', () => {
    expect(params('')).toEqual({ q: '', pagina: 1 });
    expect(params('q=m4&tipo=part&pagina=2')).toMatchObject({ q: 'm4', tipo: 'part', pagina: 2 });
  });
  test('rechaza tipo desconocido, página fuera de rango y consulta enorme', () => {
    for (const q of ['tipo=brand', 'pagina=0', 'pagina=999', 'pagina=x', `q=${'a'.repeat(81)}`])
      expect(leerParametros(new URLSearchParams(q)).success).toBe(false);
  });
  test('un slug inválido de filtro se ignora (no llega a SQL)', () => {
    expect(params("marca=a'b&plataforma=A B")).toEqual({ q: '', pagina: 1 });
  });
});

describe('buscar', () => {
  test('encuentra una plataforma por nombre, sin acentos ni mayúsculas, con ficha enlazada', async () => {
    const r = await buscar(bases(), params('q=M4A1'));
    const m4 = r.resultados.find((x) => x.id === 'm4a1');
    expect(m4).toMatchObject({ tipo: 'platform', href: '/plataformas/m4a1', isDemo: true });
  });

  test('«ak74» encuentra «AK-74» y «ak-74» también', async () => {
    for (const q of ['ak74', 'ak-74', 'AK 74']) {
      const r = await buscar(bases(), params(`q=${encodeURIComponent(q)}`));
      expect(
        r.resultados.some((x) => x.id === 'ak74'),
        q,
      ).toBe(true);
    }
  });

  test('nunca devuelve marcas ni interfaces (no tienen ficha)', async () => {
    const r = await buscar(bases(), params('q=picatinny'));
    for (const x of r.resultados) expect(['platform', 'replica', 'part']).toContain(x.tipo);
  });

  test('filtra por tipo, pagina y acota', async () => {
    const todo = await buscar(bases(), params('tipo=part'));
    expect(todo.total).toBe(140);
    expect(todo.resultados).toHaveLength(20);
    expect(todo.paginas).toBe(7);
    const p7 = await buscar(bases(), params('tipo=part&pagina=7'));
    expect(p7.resultados).toHaveLength(20);
    const fuera = await buscar(bases(), params('tipo=part&pagina=25'));
    expect(fuera.resultados).toEqual([]);
  });

  test('filtra por marca y por familia de plataforma', async () => {
    const marca = await buscar(bases(), params('tipo=platform&marca=specna-arms'));
    expect(marca.total).toBeGreaterThan(0);
    expect(marca.total).toBeLessThan(101);
    const fam = await buscar(bases(), params('tipo=platform&plataforma=ak'));
    expect(fam.total).toBeGreaterThan(0);
    expect(fam.resultados.every((x) => x.tipo === 'platform')).toBe(true);
    // Las piezas no declaran plataforma: con el filtro puesto no se afirma nada de ellas.
    expect((await buscar(bases(), params('tipo=part&plataforma=ak'))).total).toBe(0);
    expect((await buscar(bases(), params('marca=no-existe'))).total).toBe(0);
  });

  test('sin coincidencias: lista vacía', async () => {
    expect((await buscar(bases(), params('q=zzzzzqx'))).resultados).toEqual([]);
  });

  test('la consulta inyectada no altera nada', async () => {
    const r = await buscar(bases(), params("q=' OR 1=1 --"));
    expect(r.total).toBe(0);
  });
});

describe('fichas', () => {
  test('pieza: nombre legible, nivel, activo no publicable y cotas con fuente o desconocidas', async () => {
    const f = await cargarPieza(env.CORE, 'acc-bipode-desplegado');
    expect(f).not.toBeNull();
    if (!f) return;
    expect(f.isDemo).toBe(true);
    expect(f.nivel).toBe('T0');
    expect(f.marca).toBeNull();
    expect(f.activo).toMatchObject({ vista: '3d', publicable: false, subido: false });
    expect(f.cotas.length).toBeGreaterThan(0);
    for (const c of f.cotas) {
      if (c.conocida) expect(c.fuentes.length).toBeGreaterThan(0);
      else expect(c.texto).toBeNull();
    }
  });

  test('cotas pendientes de una pieza salen desconocidas', async () => {
    const f = await cargarPieza(env.CORE, 'bloque-gas-bajo-perfil');
    const pendiente = f?.cotas.find((c) => c.clave === 'altura_mira');
    expect(pendiente).toMatchObject({ conocida: false, texto: null });
  });

  test('plataforma: familia, marcas y ninguna réplica inventada', async () => {
    const f = await cargarPlataforma(env.CORE, 'm4a1');
    expect(f?.familia).toBe('M4 / AR-15 y derivados');
    expect(f?.marcas.length).toBeGreaterThan(3);
    expect(f?.replicas).toEqual([]);
  });

  test('slug inválido o inexistente: null', async () => {
    for (const s of ['no-existe', "x'--", '', 'A', '../x']) {
      expect(await cargarPieza(env.CORE, s)).toBeNull();
      expect(await cargarPlataforma(env.CORE, s)).toBeNull();
      expect(await cargarReplica(env.CORE, s)).toBeNull();
    }
  });

  test('réplica (fila de prueba solo en este test): marca, plataforma, nivel y cota con fuente', async () => {
    await env.CORE.batch([
      env.CORE.prepare(
        "INSERT INTO replicas (id, platform_id, brand_id, model, mechanism, level, is_demo) VALUES ('t-cyma-m4', 'm4a1', 'cyma', 'CM.TEST', 'AEG', 'T0', 1)",
      ),
      env.CORE.prepare(
        `INSERT INTO dimensions (subject_type, subject_id, key, value, unit, status, sources, confidence, checked_on, is_demo)
         VALUES ('replica', 't-cyma-m4', 'longitud', 750, 'mm', 'cited', '["https://example.com/ficha"]', 'low', '2026-12-01', 1),
                ('replica', 't-cyma-m4', 'peso', NULL, 'mm', 'pending', '[]', NULL, NULL, 1)`,
      ),
    ]);
    const f = await cargarReplica(env.CORE, 't-cyma-m4');
    expect(f).toMatchObject({ marca: 'Cyma', modelo: 'CM.TEST', mecanismo: 'AEG', nivel: 'T0' });
    expect(f?.plataforma.id).toBe('m4a1');
    expect(f?.cotas.map((c) => [c.clave, c.conocida, c.texto])).toEqual([
      ['longitud', true, '750 mm'],
      ['peso', false, null],
    ]);
    expect((await cargarPlataforma(env.CORE, 'm4a1'))?.replicas).toEqual([{ id: 't-cyma-m4', titulo: 'Cyma CM.TEST' }]);
    expect(await rutasDeFichas(env.CORE)).toContain('/replicas/t-cyma-m4');
  });
});

describe('filtros y sitemap', () => {
  test('opciones de marca y familia, ordenadas', async () => {
    const o = await opcionesFiltros(env.CORE);
    expect(o.marcas.length).toBeGreaterThan(20);
    expect(o.plataformas.map((p) => p.valor)).toContain('ak');
  });
  test('rutas del sitemap cubren plataformas y piezas', async () => {
    const rutas = await rutasDeFichas(env.CORE);
    expect(rutas.filter((r) => r.startsWith('/plataformas/'))).toHaveLength(101);
    expect(rutas.filter((r) => r.startsWith('/accesorios/'))).toHaveLength(140);
  });
});
