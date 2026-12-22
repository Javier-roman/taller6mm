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
  type Db,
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
    expect(expresionFts('  M4A1 cañón ')).toBe('"m4a1" AND ("cañón" OR "cañón"*)');
    expect(expresionFts('---')).toBeNull();
    expect(expresionFts('ak74')).toBe('("ak74" OR "ak74"* OR ("ak" "74") OR ("ak" "74"*))');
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
  test('un slug inválido de filtro se rechaza (no llega a SQL)', () => {
    expect(leerParametros(new URLSearchParams("marca=a'b")).success).toBe(false);
    expect(leerParametros(new URLSearchParams('plataforma=A B')).success).toBe(false);
  });
});

describe('buscar', () => {
  test('encuentra una plataforma por nombre, sin acentos ni mayúsculas, con ficha enlazada', async () => {
    const r = await buscar(bases(), params('q=M4A1'), 'local');
    const m4 = r.resultados.find((x) => x.id === 'm4a1');
    expect(m4).toMatchObject({ tipo: 'platform', href: '/plataformas/m4a1', isDemo: true });
  });

  test('«ak74» encuentra «AK-74» y «ak-74» también', async () => {
    for (const q of ['ak74', 'ak-74', 'AK 74']) {
      const r = await buscar(bases(), params(`q=${encodeURIComponent(q)}`), 'local');
      expect(
        r.resultados.some((x) => x.id === 'ak74'),
        q,
      ).toBe(true);
    }
  });

  test('nunca devuelve marcas ni interfaces (no tienen ficha)', async () => {
    const r = await buscar(bases(), params('q=picatinny'), 'local');
    for (const x of r.resultados) expect(['platform', 'replica', 'part']).toContain(x.tipo);
  });

  test('filtra por tipo, pagina y acota', async () => {
    const todo = await buscar(bases(), params('tipo=part'), 'local');
    expect(todo.total).toBe(317); // 322 piezas menos 5 poses (una sola ficha por pieza)
    expect(todo.resultados).toHaveLength(20);
    expect(todo.paginas).toBe(16);
    const p7 = await buscar(bases(), params('tipo=part&pagina=16'), 'local');
    expect(p7.resultados).toHaveLength(17);
    const fuera = await buscar(bases(), params('tipo=part&pagina=25'), 'local');
    expect(fuera.resultados).toEqual([]);
  });

  test('filtra por marca y por familia de plataforma', async () => {
    const marca = await buscar(bases(), params('tipo=platform&marca=specna-arms'), 'local');
    expect(marca.total).toBeGreaterThan(0);
    expect(marca.total).toBeLessThan(101);
    const fam = await buscar(bases(), params('tipo=platform&plataforma=ak'), 'local');
    expect(fam.total).toBeGreaterThan(0);
    expect(fam.resultados.every((x) => x.tipo === 'platform')).toBe(true);
    // Las piezas no declaran plataforma: salen las de familias que sirven a cualquiera (ópticas, linternas, monturas…) y
    // las propias de AK de todas las semillas de fichas citadas, no las específicas de AR.
    expect((await buscar(bases(), params('tipo=part&plataforma=ak'), 'local')).total).toBe(131);
    expect((await buscar(bases(), params('marca=no-existe'), 'local')).total).toBe(0);
  });

  test('relevancia: lo que un jugador espera sale el primero (bm25 ponderado)', async () => {
    for (const [q, id] of [
      ['m4', 'm4a1'],
      ['ak74', 'ak74'],
      ['glock', 'glock-17'],
      ['hicapa', 'hi-capa'],
      ['hi-capa', 'hi-capa'],
    ] as const) {
      const r = await buscar(bases(), params(`q=${q}&tipo=platform`), 'local');
      expect(r.resultados[0]?.id, q).toBe(id);
    }
  });

  test('la paginación se hace en SQL: la página 2 no repite la 1 y el total no cambia', async () => {
    const p1 = await buscar(bases(), params('tipo=platform'), 'local');
    const p2 = await buscar(bases(), params('tipo=platform&pagina=2'), 'local');
    expect(p1.total).toBe(p2.total);
    const ids1 = new Set(p1.resultados.map((r) => r.id));
    expect(p2.resultados.every((r) => !ids1.has(r.id))).toBe(true);
    expect(p1.resultados).toHaveLength(20);
  });

  test('las consultas repetidas salen de caché (A1) y caducan', async () => {
    let lecturas = 0;
    const contando = (db: D1Database): Db => ({
      prepare: (sql: string) => {
        lecturas++;
        return db.prepare(sql);
      },
    });
    const b = { core: contando(env.CORE), busqueda: contando(env.BUSQUEDA) };
    const p = params('q=cache-prueba-m4&tipo=platform');
    await buscar(b, p, 'local', 1_000);
    const tras1 = lecturas;
    await buscar(b, p, 'local', 2_000);
    expect(lecturas).toBe(tras1);
    await buscar(b, p, 'local', 1_000 + 61_000);
    expect(lecturas).toBeGreaterThan(tras1);
    const f1 = await opcionesFiltros(b.core, 5_000);
    const tras2 = lecturas;
    expect(await opcionesFiltros(b.core, 6_000)).toBe(f1);
    expect(lecturas).toBe(tras2);
  });

  test('accesorios: los de marca primero, con sus medidas con fuente contadas, y filtrables por marca', async () => {
    const holosun = await buscar(bases(), params('tipo=part&marca=holosun'), 'local');
    expect(holosun.total).toBeGreaterThan(0);
    expect(holosun.resultados.find((r) => r.id === 'holosun-hs507c-x2')?.medidas).toBe(5);
    expect((await opcionesFiltros(env.CORE, 9_999_999_999_999)).marcas.map((m) => m.valor)).toContain('holosun');
    const generico = await buscar(bases(), params('q=bipode&tipo=part'), 'local');
    expect(generico.resultados[0]?.medidas).toBe(0);
    // Los genéricos (sin marca) van detrás de todos los de marca.
    const { results } = await env.CORE.prepare('SELECT id FROM parts WHERE brand_id IS NULL').all<{ id: string }>();
    const genericos = new Set(results.map((r) => r.id));
    const orden: boolean[] = [];
    for (let pagina = 1; pagina <= 17; pagina++) {
      const r = await buscar(bases(), params(`tipo=part&pagina=${pagina}`), 'local');
      orden.push(...r.resultados.map((x) => genericos.has(x.id)));
    }
    expect(orden).toContain(true);
    expect(orden.lastIndexOf(false)).toBeLessThan(orden.indexOf(true));
  });

  test('si ninguna ficha tiene todas las palabras, salen las que tienen alguna y se avisa', async () => {
    const r = await buscar(bases(), params('q=mira+holografica'), 'local');
    expect(r.aproximada).toBe(true);
    expect(r.resultados.map((x) => x.titulo).join(' ')).toMatch(/Hologr[aá]fica/);
    expect((await buscar(bases(), params('q=m4a1'), 'local')).aproximada).toBeUndefined();
    expect(expresionFts('de m4', 'alguna')).toBeNull();
  });

  test('sin coincidencias: lista vacía', async () => {
    expect((await buscar(bases(), params('q=zzzzzqx'), 'local')).resultados).toEqual([]);
  });

  test('la consulta inyectada no altera nada', async () => {
    const r = await buscar(bases(), params("q=' OR 1=1 --"), 'local');
    expect(r.total).toBe(0);
  });
});

describe('fichas', () => {
  test('pieza: nombre legible, nivel, activo no publicable y cotas con fuente o desconocidas', async () => {
    const f = await cargarPieza(env.CORE, 'acc-bipode-desplegado', 'local');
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
    const f = await cargarPieza(env.CORE, 'bloque-gas-bajo-perfil', 'local');
    const pendiente = f?.cotas.find((c) => c.clave === 'altura_mira');
    expect(pendiente).toMatchObject({ conocida: false, texto: null });
  });

  test('plataforma: familia, marcas y réplicas con modelo o con ficha del fabricante citada, sin marca inventada', async () => {
    const f = await cargarPlataforma(env.CORE, 'm4a1', 'local');
    expect(f?.familia).toBe('M4 / AR-15 y derivados');
    expect(f?.marcas.length).toBeGreaterThan(3);
    const ids = f?.replicas.map((r) => r.id) ?? [];
    expect(ids).toContain('mk18-mrm0lten');
    expect(ids).toContain('tokyo-marui-m4a1-carbine-standard');
    for (const r of f?.replicas ?? []) {
      expect(r.nivel).toBe('T0');
      expect(r.titulo).not.toMatch(/desconocida/i);
    }
  });

  test('una réplica sin modelo se ve fuera de producción si cita la ficha del fabricante; sin fuente, nunca', async () => {
    const id = 'tokyo-marui-m4a1-carbine-standard';
    const f = await cargarReplica(env.CORE, id, 'preview');
    expect(f).toMatchObject({ marca: 'Tokyo Marui', activo: null, nivel: 'T0' });
    expect(f?.nombre).toBe('Tokyo Marui M4A1 Carbine (Standard Type)');
    expect(f?.nombreOriginal).toContain('スタンダードタイプ');
    expect(f?.fuente?.url).toMatch(/^https:\/\/www\.tokyo-marui\.co\.jp\//);
    expect(f?.cotas.some((c) => c.conocida && c.fuentes.length > 0)).toBe(true);
    for (const entorno of ['production', '']) expect(await cargarReplica(env.CORE, id, entorno)).toBeNull();
    await env.CORE.prepare(
      "INSERT INTO replicas (id, platform_id, brand_id, model, level, is_demo) VALUES ('t-sin-fuente', 'm4a1', 'cyma', 'SIN FUENTE', 'T0', 1)",
    ).run();
    try {
      expect(await cargarReplica(env.CORE, 't-sin-fuente', 'local')).toBeNull();
    } finally {
      await env.CORE.prepare("DELETE FROM replicas WHERE id = 't-sin-fuente'").run();
    }
  });

  test('slug inválido o inexistente: null', async () => {
    for (const s of ['no-existe', "x'--", '', 'A', '../x']) {
      expect(await cargarPieza(env.CORE, s, 'local')).toBeNull();
      expect(await cargarPlataforma(env.CORE, s, 'local')).toBeNull();
      expect(await cargarReplica(env.CORE, s, 'local')).toBeNull();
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
      env.CORE.prepare(
        "INSERT INTO assets (id, replica_id, view, level, license_status, is_demo, publication_state) VALUES ('t-cyma-m4--3d', 't-cyma-m4', '3d', 'T0', 'own', 1, 'preview')",
      ),
    ]);
    const f = await cargarReplica(env.CORE, 't-cyma-m4', 'local');
    expect(f).toMatchObject({ marca: 'Cyma', modelo: 'CM.TEST', mecanismo: 'AEG', nivel: 'T0' });
    expect(f?.plataforma.id).toBe('m4a1');
    expect(f?.cotas.map((c) => [c.clave, c.conocida, c.texto])).toEqual([
      ['longitud', true, '750 mm'],
      ['peso', false, null],
    ]);
    expect((await cargarPlataforma(env.CORE, 'm4a1', 'local'))?.replicas.map((r) => r.titulo)).toContain(
      'Cyma CM.TEST',
    );
    expect(await rutasDeFichas(env.CORE, 'local')).toContain('/replicas/t-cyma-m4');
  });
});

describe('nombres editoriales y poses (B4)', () => {
  test('toda pieza tiene nombre es-ES revisado, sin prefijos del generador ni palabras repetidas', async () => {
    const { results } = await env.CORE.prepare('SELECT id, display_name FROM parts').all<{
      id: string;
      display_name: string | null;
    }>();
    expect(results).toHaveLength(322);
    for (const p of results) {
      expect(p.display_name, p.id).toBeTruthy();
      const nombre = p.display_name ?? '';
      expect(nombre, p.id).not.toMatch(/^(?:gm|inf|sup|opt|acc|pist|carg)\b/i);
      expect(nombre, p.id).not.toMatch(/\b(\p{L}{3,}) \1\b/iu);
      expect(nombre, p.id).not.toMatch(/-[a-z]+-[a-z]+-/);
      expect(nombre.charAt(0), p.id).toBe(nombre.charAt(0).toUpperCase());
    }
    // Palabras que antes salían sin tilde ni eñe.
    const todos = results.map((p) => p.display_name).join('\n');
    expect(todos).toMatch(/Cañón exterior/);
    expect(todos).toMatch(/Empuñadura/);
    expect(todos).not.toMatch(/\bCanon\b|Empunadura|telescopica/);
  });

  test('una sola ficha por pieza: las poses apuntan a su pieza y no se listan', async () => {
    const poses = await env.CORE.prepare('SELECT id, pose_of FROM parts WHERE pose_of IS NOT NULL').all<{
      id: string;
      pose_of: string;
    }>();
    expect(poses.results.length).toBe(5);
    for (const p of poses.results) {
      const canon = await env.CORE.prepare('SELECT pose_of FROM parts WHERE id = ?')
        .bind(p.pose_of)
        .first<string>('pose_of');
      expect(canon, p.id).toBeNull(); // la pieza no es a su vez una pose
    }
    const plegado = await cargarPieza(env.CORE, 'acc-bipode-plegado', 'local');
    expect(plegado?.poseDe).toBe('acc-bipode-desplegado');
    const bipode = await cargarPieza(env.CORE, 'acc-bipode-desplegado', 'local');
    expect(bipode?.poses).toEqual([{ id: 'acc-bipode-plegado', etiqueta: 'Plegado' }]);
    const rutas = await rutasDeFichas(env.CORE, 'local');
    expect(rutas).not.toContain('/accesorios/acc-bipode-plegado');
    const r = await buscar(bases(), params('q=bipode&tipo=part'), 'local');
    expect(r.resultados.map((x) => x.id)).not.toContain('acc-bipode-plegado');
    expect(r.resultados.map((x) => x.titulo)).toContain('Bípode de patas abatibles');
  });
});

describe('interfaces sin afirmar lo que no se sabe (B1, B2 del diseño)', () => {
  test('las cotas de la norma van dentro de su interfaz, con su fuente y la cifra original, no en la tabla de la pieza', async () => {
    const f = await cargarPieza(env.CORE, 'acc-bipode-desplegado', 'local');
    expect(f?.cotas.some((c) => c.clave.startsWith('picatinny.'))).toBe(false);
    const picatinny = f?.interfaces.find((i) => i.id.startsWith('picatinny'));
    expect(picatinny?.cotas.length).toBeGreaterThanOrEqual(3);
    for (const c of picatinny?.cotas ?? []) {
      if (c.conocida) expect(c.fuentes.length).toBeGreaterThan(0);
    }
    expect(picatinny?.cotas.some((c) => /\bin\b/.test(c.nota ?? ''))).toBe(true);
  });

  test('una interfaz propuesta sin ficha no enseña su id en bruto', async () => {
    const f = await cargarPieza(env.CORE, 'receptor-superior-a3-forjado', 'local');
    const propuestas = f?.interfaces.filter((i) => i.estado === 'proposed') ?? [];
    expect(propuestas.length).toBeGreaterThan(0);
    for (const i of propuestas) expect(i.nombre, i.id).not.toMatch(/-/);
  });

  test('las cotas esperadas que faltan salen como desconocidas, sin número', async () => {
    const f = await cargarPieza(env.CORE, 'acc-bipode-desplegado', 'local');
    const faltan = f?.cotas.filter((c) => !c.conocida) ?? [];
    expect(faltan.map((c) => c.etiqueta)).toEqual(expect.arrayContaining(['Longitud', 'Altura', 'Peso']));
    for (const c of faltan) expect(c.texto).toBeNull();
    const m4 = await cargarPlataforma(env.CORE, 'm4a1', 'local');
    expect(m4?.cotas.map((c) => c.etiqueta)).toEqual(expect.arrayContaining(['Longitud total', 'Peso']));
    expect(m4?.cotas.every((c) => !c.conocida)).toBe(true);
  });
});

describe('revisión de fidelidad: lo que ya no se afirma (R1, R3, R4, R6, R7, R10, D1, N4)', () => {
  const ids = async (slug: string) =>
    (await cargarPlataforma(env.CORE, slug, 'local'))?.interfaces.map((i) => i.id) ?? [];

  test('M4A1 sin Gearbox Ver. 7 ni KeyMod; AK-74 sin Picatinny ni 14 mm CCW; Hi-Capa sin raíl ni corte «tipo Glock»', async () => {
    const m4 = await ids('m4a1');
    expect(m4).not.toContain('gearbox-ver7');
    expect(m4).not.toContain('kmod');
    expect(m4).toContain('gearbox-ver2');
    const ak = await ids('ak74');
    expect(ak).not.toContain('picatinny-mil-std-1913');
    expect(ak).not.toContain('rosca-m14x1-ccw');
    const hicapa = await ids('hi-capa');
    for (const falsa of ['rail-pistola-glock-universal', 'corredera-glock-rmr', 'rosca-m11-ccw'])
      expect(hicapa).not.toContain(falsa);
  });

  test('las correderas no ofrecen rosca de boca y la AK-74 no la requiere en sus cañones', async () => {
    for (const slug of [
      'corredera-glock',
      'corredera-hicapa',
      'canon-glock',
      'canon-hicapa',
      'canon-ak74',
      'boca-embudo-aks74u',
    ]) {
      const f = await cargarPieza(env.CORE, slug, 'local');
      expect(
        f?.interfaces.map((i) => i.id),
        slug,
      ).not.toContain('rosca-m14x1-ccw');
    }
  });

  test('lo dudoso queda acotado con su matiz, no afirmado: M-LOK en la M4A1 y corte MOS en la Glock', async () => {
    const m4 = (await cargarPlataforma(env.CORE, 'm4a1', 'local'))?.interfaces.find((i) => i.id === 'mlok');
    expect(m4?.nota).toMatch(/Según guardamanos o variante/);
    const glock = (await cargarPlataforma(env.CORE, 'glock-17', 'local'))?.interfaces.find(
      (i) => i.id === 'corredera-glock-rmr',
    );
    expect(glock?.nota).toMatch(/MOS/);
  });

  test('los 222 mm son del arma completa: la pieza no los muestra y conserva la aclaración', async () => {
    const f = await cargarPieza(env.CORE, 'armazon-hicapa', 'local');
    const cota = f?.cotas.find((c) => c.clave === 'armazon.largo_total_referencia');
    expect(cota).toMatchObject({ conocida: false, texto: null });
    expect(cota?.nota).toMatch(/ARMA COMPLETA/);
  });

  test('las cotas de norma con solo Wikipedia son «citadas», M-LOK usa «intervalo de posicionamiento» y confianza baja', async () => {
    const p = (await cargarPlataforma(env.CORE, 'm4a1', 'local'))?.interfaces;
    const picatinny = p?.find((i) => i.id === 'picatinny-mil-std-1913');
    expect(picatinny?.estado).toBe('pending');
    for (const c of picatinny?.cotas ?? []) {
      expect(c.estado).toBe('cited');
      expect(c.nota).toMatch(/Pendiente de fuente primaria MIL-STD-1913/);
    }
    const mlok = p?.find((i) => i.id === 'mlok')?.cotas ?? [];
    const paso = mlok.find((c) => c.etiqueta.toLowerCase().includes('posicionamiento'));
    expect(paso?.confianza).toBe('low');
    expect(mlok.some((c) => c.etiqueta.toLowerCase().includes('paso'))).toBe(false);
  });
});

describe('seguridad de las fichas (M2, B1)', () => {
  test('un asset de referencia de terceros no aparece en la ficha ni filtra su licencia', async () => {
    await env.CORE.batch([
      env.CORE.prepare(
        "INSERT INTO parts (id, name, kind, level, is_demo) VALUES ('t-pieza-tp', 'pieza-de-prueba', 'part', 'T2', 1)",
      ),
      env.CORE.prepare(
        "INSERT INTO assets (id, part_id, view, level, license_status, license_text, publishable, is_demo) VALUES ('t-pieza-tp--3d', 't-pieza-tp', '3d', 'T2', 'third-party-reference', 'fotos de TIENDA-X, solo referencia', 0, 1)",
      ),
    ]);
    const f = await cargarPieza(env.CORE, 't-pieza-tp', 'local');
    expect(f?.activo).toBeNull();
    expect(JSON.stringify(f)).not.toMatch(/TIENDA-X|third-party/);
    // Una pieza con asset propio sigue mostrando que hay un modelo interno, pero sin su licencia.
    const propia = await cargarPieza(env.CORE, 'acc-bipode-desplegado', 'local');
    expect(propia?.activo).toMatchObject({ vista: '3d', publicable: false });
    expect(Object.keys(propia?.activo ?? {})).not.toContain('licencia');
    expect(Object.keys(propia?.activo ?? {})).not.toContain('textoLicencia');
  });

  test('una source_url que no es https no llega a la ficha', async () => {
    await env.CORE.batch([
      env.CORE.prepare(
        "INSERT INTO replicas (id, platform_id, brand_id, model, level, source_url, is_demo) VALUES ('t-r-js', 'm4a1', 'cyma', 'JS', 'T0', 'javascript:alert(1)', 1)",
      ),
      env.CORE.prepare(
        "INSERT INTO replicas (id, platform_id, brand_id, model, level, source_url, source_checked_on, is_demo) VALUES ('t-r-ok', 'm4a1', 'cyma', 'OK', 'T0', 'https://example.com/ficha', '2026-12-01', 1)",
      ),
      env.CORE.prepare(
        "INSERT INTO assets (id, replica_id, view, level, license_status, is_demo, publication_state) VALUES ('t-r-js--3d', 't-r-js', '3d', 'T0', 'own', 1, 'preview')",
      ),
      env.CORE.prepare(
        "INSERT INTO assets (id, replica_id, view, level, license_status, is_demo, publication_state) VALUES ('t-r-ok--3d', 't-r-ok', '3d', 'T0', 'own', 1, 'preview')",
      ),
    ]);
    expect((await cargarReplica(env.CORE, 't-r-js', 'local'))?.fuente).toBeNull();
    expect((await cargarReplica(env.CORE, 't-r-ok', 'local'))?.fuente).toEqual({
      url: 'https://example.com/ficha',
      consultadaEl: '2026-12-01',
    });
  });
});

describe('filtros y sitemap', () => {
  test('opciones de marca y familia, ordenadas', async () => {
    const o = await opcionesFiltros(env.CORE);
    expect(o.marcas.length).toBeGreaterThan(20);
    expect(o.plataformas.map((p) => p.valor)).toContain('ak');
    // La misma marca escrita de dos formas se unifica (KJW = KJ Works…).
    const ids = o.marcas.map((m) => m.valor);
    for (const duplicada of ['kjw', 'wolverine-airsoft', 'jing-gong']) expect(ids).not.toContain(duplicada);
    for (const canonica of ['kj-works', 'wolverine', 'jg']) expect(ids).toContain(canonica);
  });
  test('rutas del sitemap cubren plataformas y piezas', async () => {
    const rutas = await rutasDeFichas(env.CORE, 'local');
    expect(rutas.filter((r) => r.startsWith('/plataformas/'))).toHaveLength(101);
    expect(rutas.filter((r) => r.startsWith('/accesorios/'))).toHaveLength(317);
  });
});

describe('réplicas ilustrativas con modelo 3D web (estado de publicación)', () => {
  const cinco = ['ak105-lamoot', 'akm-lamoot', 'glock-locarem', 'mk18-mrm0lten', 'pistola-1911-solid3ddd'];
  // Tercera tanda (revisor-fidelidad): AK-105 y la pistola tipo Glock se retiran de la preview («interno») hasta corregirlas.
  const visibles = ['akm-lamoot', 'mk18-mrm0lten', 'pistola-1911-solid3ddd'];
  const retiradas = ['ak105-lamoot', 'glock-locarem'];

  test('AK-105 y la pistola tipo Glock (internas) no se ven en ningún entorno: ficha, plataforma, búsqueda ni sitemap', async () => {
    for (const entorno of ['local', 'preview', 'production']) {
      for (const slug of retiradas)
        expect(await cargarReplica(env.CORE, slug, entorno), `${slug}/${entorno}`).toBeNull();
    }
    const r = await buscar(bases(), params('tipo=replica&q=ak'), 'preview', Date.now() + 200_000);
    expect(r.resultados.map((x) => x.id)).not.toContain('ak105-lamoot');
    const rutas = await rutasDeFichas(env.CORE, 'preview', Date.now() + 1_500_000);
    const delCatalogo = rutas.filter((x) => cinco.some((c) => x === `/replicas/${c}`)).sort(); // otros tests insertan filas propias
    expect(delCatalogo).toEqual(visibles.map((v) => `/replicas/${v}`).sort());
  });

  test('los nombres cortos son honestos: «Carabina AR corta con RIS» (no «Mk18») y ninguno cita un modelo comercial', async () => {
    const nombres = await Promise.all(
      visibles.map(async (slug) => (await cargarReplica(env.CORE, slug, 'preview'))?.nombre),
    );
    expect(nombres).toEqual(['AKM', 'Carabina AR corta con RIS', '1911']);
    const mk = await cargarReplica(env.CORE, 'mk18-mrm0lten', 'preview');
    expect(JSON.stringify(mk)).not.toMatch(/Mk18/);
  });

  test('las tres visibles están sembradas como T0, de demostración y en «preview», con su marca desconocida', async () => {
    for (const slug of visibles) {
      const f = await cargarReplica(env.CORE, slug, 'preview');
      expect(f, slug).toMatchObject({ nivel: 'T0', isDemo: true, marca: null, mecanismo: null });
      expect(
        f?.cotas.filter((c) => c.conocida),
        `${slug} sin cotas inventadas`,
      ).toEqual([]);
      expect(f?.activo, slug).toMatchObject({ vista: '3d', estado: 'preview', visible: true, publicable: false });
    }
  });

  test('la marca centinela nunca sale en el nombre, en la ficha ni en los listados', async () => {
    for (const slug of visibles) {
      const f = await cargarReplica(env.CORE, slug, 'local');
      expect(JSON.stringify(f), slug).not.toMatch(/sin-marca|Marca desconocida/);
    }
    const r = await buscar(bases(), params('tipo=replica'), 'preview');
    expect(r.total).toBe(69); // 3 con modelo visible y 66 con ficha del fabricante citada (8 M4, 11 AK, 19 de la tanda 3 y 28 pistolas)
    expect(JSON.stringify(r.resultados)).not.toMatch(/sin-marca|Marca desconocida/);
  });

  test('la atribución exacta de las CC BY y el «derivada de» viajan con el activo visible', async () => {
    const mk = await cargarReplica(env.CORE, 'mk18-mrm0lten', 'preview');
    expect(mk?.activo?.licenciaModelo).toBe('cc-by');
    expect(mk?.activo?.atribucion).toContain('MrM0lten');
    expect(mk?.activo?.atribucion).toContain('CC BY 4.0');
    expect(mk?.activo?.atribucion).toContain('Modificado');
    expect(mk?.activo?.derivada).toMatch(/^Derivada de/);
    const akm = await cargarReplica(env.CORE, 'akm-lamoot', 'preview');
    expect(akm?.activo?.licenciaModelo).toBe('cc0');
  });

  test('en producción (o con un entorno desconocido) nada que no sea «publico» se ve: ficha, listados, búsqueda y sitemap', async () => {
    for (const entorno of ['production', '', 'otra-cosa']) {
      for (const slug of cinco) expect(await cargarReplica(env.CORE, slug, entorno), `${slug}/${entorno}`).toBeNull();
      expect((await cargarPlataforma(env.CORE, 'm4a1', entorno))?.replicas).toEqual([]);
      const rutas = await rutasDeFichas(env.CORE, entorno);
      expect(rutas.filter((r) => r.startsWith('/replicas/'))).toEqual([]);
      expect((await buscar(bases(), params('tipo=replica'), entorno)).total).toBe(0);
      expect((await buscar(bases(), params('q=akm'), entorno)).resultados.map((x) => x.tipo)).not.toContain('replica');
    }
    expect(await rutasDeFichas(env.CORE, 'preview')).toContain('/replicas/akm-lamoot');
  });

  test('una réplica solo con asset «interno» no se lista ni se abre en ningún entorno (ficha, plataforma, búsqueda, sitemap)', async () => {
    await env.CORE.prepare("UPDATE assets SET publication_state = 'interno' WHERE id = 'glock-locarem--3d'").run();
    try {
      for (const entorno of ['local', 'preview', 'production']) {
        expect(await cargarReplica(env.CORE, 'glock-locarem', entorno), entorno).toBeNull();
        const ids = (await cargarPlataforma(env.CORE, 'm4a1', entorno))?.replicas.map((r) => r.id) ?? [];
        expect(ids, entorno).not.toContain('glock-locarem');
      }
      // Una sola consulta de rutas por clave de caché (la caché compartida haría ruido en los demás tests).
      expect((await rutasDeFichas(env.CORE, 'preview', Date.now() + 700_000)).join(' ')).not.toContain('glock-locarem');
      const r = await buscar(bases(), params('tipo=replica&q=glock'), 'preview');
      expect(r.total).toBeGreaterThan(0); // las Glock con ficha del fabricante sí salen
      expect(r.resultados.map((x) => x.id)).not.toContain('glock-locarem');
    } finally {
      await env.CORE.prepare("UPDATE assets SET publication_state = 'preview' WHERE id = 'glock-locarem--3d'").run();
    }
  });

  test('con varios assets, la ficha elige el que se puede enseñar en este entorno y no filtra los datos del interno', async () => {
    await env.CORE.batch([
      env.CORE.prepare(
        `INSERT INTO assets (id, replica_id, view, level, license_status, is_demo, publication_state, attribution)
         VALUES ('akm-lamoot--interno', 'akm-lamoot', '3d', 'T1', 'own', 1, 'interno', 'SECRETO INTERNO')`,
      ),
    ]);
    try {
      const f = await cargarReplica(env.CORE, 'akm-lamoot', 'preview');
      expect(f?.activo).toMatchObject({ estado: 'preview', visible: true, nivel: 'T0' });
      expect(JSON.stringify(f)).not.toContain('SECRETO INTERNO');
    } finally {
      await env.CORE.prepare("DELETE FROM assets WHERE id = 'akm-lamoot--interno'").run();
    }
  });

  test('«publico» (con revisión humana y sin demo) sí se ve en producción', async () => {
    await env.CORE.batch([
      env.CORE.prepare("INSERT INTO brands (id, name, is_demo) VALUES ('marca-real-t', 'Marca real T', 0)"),
      env.CORE.prepare(
        "INSERT INTO replicas (id, platform_id, brand_id, model, level, is_demo) VALUES ('t-publica', 'm4a1', 'marca-real-t', 'Modelo T', 'T0', 0)",
      ),
      env.CORE.prepare(
        `INSERT INTO assets (id, replica_id, view, level, license_status, publishable, is_demo, publication_state, provenance_reviewed_by, provenance_reviewed_on, attribution)
         VALUES ('t-publica--3d', 't-publica', '3d', 'T0', 'cc0', 1, 0, 'publico', 'Javi', '2026-12-11', 'Modelo propio')`,
      ),
    ]);
    const f = await cargarReplica(env.CORE, 't-publica', 'production');
    expect(f).toMatchObject({ nombre: 'Marca real T Modelo T', activo: { estado: 'publico', visible: true } });
    expect(
      (await rutasDeFichas(env.CORE, 'production', Date.now() + 700_000)).filter((r) => r.startsWith('/replicas/')),
    ).toEqual(['/replicas/t-publica']);
    expect((await cargarPlataforma(env.CORE, 'm4a1', 'production'))?.replicas.map((r) => r.id)).toEqual(['t-publica']);
  });
});
