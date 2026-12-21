// Consultas de lectura de la Trastienda (T2) contra D1 (workerd) y SQLite de Node, con datos de ejemplo `is_demo = 1`
// generados aquí: filtro, orden y paginación en SQL, cotas honestas, relaciones, historial y entradas hostiles.
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, test } from 'vitest';
import {
  type ConsultaLista,
  cotasDe,
  ENTIDAD_AUDITORIA,
  type Entidad,
  fichaInterfaz,
  fichaPieza,
  fichaPlataforma,
  fichaRelacion,
  fichaReplica,
  historial,
  idRelacion,
  leerIdRelacion,
  listar,
  opcionesFiltros,
  palabrasDeBusqueda,
  patronLike,
} from '../src/trastienda.ts';

const db = env.CORE;
const run = (sql: string, ...v: unknown[]) =>
  db
    .prepare(sql)
    .bind(...v)
    .run();

// Genérico en la entidad: así `listar` devuelve la fila concreta de cada una (sin estrechar a mano en los tests).
const consulta = <E extends Entidad>(
  entidad: E,
  resto: Partial<Omit<ConsultaLista, 'entidad'>> = {},
): ConsultaLista & { entidad: E } => ({
  entidad,
  q: '',
  orden: entidad === 'relaciones' ? 'tipo' : entidad === 'cotas' ? 'clave' : 'nombre',
  descendente: false,
  pagina: 1,
  tam: 25,
  filtros: {},
  ...resto,
});

beforeAll(async () => {
  await applyD1Migrations(db, env.CORE_MIGRATIONS);
  await run("INSERT INTO platform_families (id, name, is_demo) VALUES ('fam-x', 'Familia X', 1)");
  await run("INSERT INTO brands (id, name, is_demo) VALUES ('marca-a', 'Marca A', 1), ('marca-b', 'Marca B', 1)");
  await run(
    "INSERT INTO interfaces (id, name, kind, status, source_url, source_checked_on, confidence, is_demo) VALUES ('rail-x', 'Raíl X', 'rail', 'verified', 'https://ejemplo.test/rail', '2026-12-01', 'high', 1)",
  );
  await run(
    "INSERT INTO interfaces (id, name, kind, status, is_demo) VALUES ('rosca-x', 'Rosca X', 'rosca', 'pending', 1)",
  );
  for (let i = 0; i < 30; i++) {
    const id = `plat-${String(i).padStart(2, '0')}`;
    await run(
      "INSERT INTO platforms (id, name, family_id, mechanisms, variants, status, is_demo) VALUES (?, ?, 'fam-x', '[]', '[]', 'pending', 1)",
      id,
      `Plataforma ${i}`,
    );
  }
  await run(
    "INSERT INTO platform_interfaces (platform_id, interface_id, note) VALUES ('plat-00', 'rail-x', 'según variante')",
  );
  await run("INSERT INTO platform_brands (platform_id, brand_id) VALUES ('plat-00', 'marca-a')");
  await run(
    "INSERT INTO replicas (id, platform_id, brand_id, model, level, is_demo) VALUES ('rep-1', 'plat-00', 'marca-a', 'Modelo 100%_x', 'T1', 1), ('rep-2', 'plat-00', 'marca-b', 'Otro', 'T0', 1)",
  );
  await run(
    "INSERT INTO assets (id, replica_id, view, level, license_status, publication_state, attribution, is_demo) VALUES ('as-1', 'rep-1', '3d', 'T1', 'cc-by', 'preview', 'Autor, CC BY', 1), ('as-2', 'rep-1', '2d', 'T1', 'own', 'interno', NULL, 1)",
  );
  await run("INSERT INTO categories (id, name, is_demo) VALUES ('cat-x', 'Cat', 1)");
  await run(
    "INSERT INTO part_families (id, name, category_id, expected_level, applies_to_all, parameters, example_brands, status, is_demo) VALUES ('pf-x', 'Familia pieza', 'cat-x', 'T0', 1, '{}', '[]', 'pending', 1)",
  );
  await run(
    "INSERT INTO parts (id, part_family_id, name, kind, level, is_demo) VALUES ('pieza-1', 'pf-x', 'Pieza uno', 'accessory', 'T0', 1)",
  );
  await run("INSERT INTO part_interfaces (part_id, interface_id, role) VALUES ('pieza-1', 'rail-x', 'requires')");
  await run(
    "INSERT INTO part_family_interfaces (part_family_id, interface_id, role) VALUES ('pf-x', 'rail-x', 'unspecified')",
  );
  await run("INSERT INTO part_family_platform_families (part_family_id, platform_family_id) VALUES ('pf-x', 'fam-x')");
  await run(
    "INSERT INTO dimensions (subject_type, subject_id, key, value, unit, status, sources, confidence, checked_on, is_demo) VALUES ('interface', 'rail-x', 'ancho', 21.2, 'mm', 'verified', '[\"https://ejemplo.test/rail\"]', 'high', '2026-12-01', 1)",
  );
  await run(
    "INSERT INTO dimensions (subject_type, subject_id, key, unit, status, sources, note, is_demo) VALUES ('replica', 'rep-1', 'peso', 'mm', 'pending', '[]', 'Sin medir', 1)",
  );
  await run(
    "INSERT INTO staff_users (id, email, role, password_hash, created_at, password_changed_at) VALUES ('u1', 'ana@ejemplo.test', 'admin', 'h', 'x', 'x')",
  );
  await run(
    "INSERT INTO audit_log (id, actor_id, accion, entidad, entidad_id, cuando, ip_hash, request_id) VALUES ('01A', 'u1', 'catalogo.editar', ?, 'rep-1', '2026-12-10T10:00:00.000Z', 'iphash', 'req'), ('01B', 'ya-no-existe', 'catalogo.crear', ?, 'rep-1', '2026-12-11T10:00:00.000Z', NULL, NULL), ('01C', 'u1', 'x', ?, 'rep-2', '2026-12-12T10:00:00.000Z', NULL, NULL)",
    ENTIDAD_AUDITORIA.replicas,
    ENTIDAD_AUDITORIA.replicas,
    ENTIDAD_AUDITORIA.replicas,
  );
});

describe('listas: paginación y filtro en SQL', () => {
  test('páginas disjuntas, total correcto y orden estable', async () => {
    const p1 = await listar(db, consulta('plataformas', { orden: 'id', tam: 25 }));
    const p2 = await listar(db, consulta('plataformas', { orden: 'id', tam: 25, pagina: 2 }));
    expect(p1.total).toBe(30);
    expect(p1.paginas).toBe(2);
    expect(p1.filas).toHaveLength(25);
    expect(p2.filas).toHaveLength(5);
    expect(new Set([...p1.filas, ...p2.filas].map((f) => f.id)).size).toBe(30);
    const desc = await listar(db, consulta('plataformas', { orden: 'id', descendente: true, tam: 25 }));
    expect(desc.filas[0]?.id).toBe('plat-29');
  });
  test('una página fuera de rango no falla: vacía y con el total', async () => {
    const p = await listar(db, consulta('plataformas', { pagina: 99 }));
    expect(p.filas).toEqual([]);
    expect(p.total).toBe(30);
  });
  test('búsqueda con comodines del usuario escapados', async () => {
    expect((await listar(db, consulta('replicas', { q: '100%_x' }))).total).toBe(1);
    expect((await listar(db, consulta('replicas', { q: '%' }))).total).toBe(1); // solo el que lleva «%» literal
    expect((await listar(db, consulta('replicas', { q: '_' }))).total).toBe(1);
    expect(patronLike('a\\b%c_d')).toBe('%a\\\\b\\%c\\_d%');
  });
  test('entradas hostiles no rompen ni inyectan: orden, filtro y texto', async () => {
    const hostil = "'; DROP TABLE platforms; --";
    const a = await listar(
      db,
      consulta('plataformas', { q: hostil, orden: hostil, filtros: { familia: hostil, [hostil]: 'x' } }),
    );
    expect(a.total).toBe(0);
    expect((await listar(db, consulta('plataformas'))).total).toBe(30);
  });
  test('claves del prototipo no cuentan como orden ni filtro', async () => {
    const p = await listar(
      db,
      consulta('plataformas', { orden: 'constructor', filtros: { toString: 'x', __proto__: 'y' } }),
    );
    expect(p.total).toBe(30);
    expect((await listar(db, consulta('plataformas', { orden: '__proto__' }))).filas).toHaveLength(25);
  });
  test('filtros de réplicas: marca, nivel y publicación derivada de sus activos', async () => {
    expect((await listar(db, consulta('replicas', { filtros: { marca: 'marca-b' } }))).filas.map((f) => f.id)).toEqual([
      'rep-2',
    ]);
    expect((await listar(db, consulta('replicas', { filtros: { nivel: 'T1' } }))).total).toBe(1);
    const prev = await listar(db, consulta('replicas', { filtros: { publicacion: 'preview' } }));
    expect(prev.filas.map((f) => [f.id, f.publication])).toEqual([['rep-1', 'preview']]); // el mejor de interno y preview
    expect(
      (await listar(db, consulta('replicas', { filtros: { publicacion: 'sin-modelo' } }))).filas.map((f) => f.id),
    ).toEqual(['rep-2']);
    const rep1 = (await listar(db, consulta('replicas', { q: 'rep-1' }))).filas[0];
    expect(rep1?.licenses?.split(',').sort()).toEqual(['cc-by', 'own']);
    expect((await listar(db, consulta('replicas', { filtros: { demo: 'no' } }))).total).toBe(0);
  });
  test('interfaces con su número de usos, relaciones (unión) y cotas', async () => {
    const i = await listar(db, consulta('interfaces', { orden: 'usos', descendente: true }));
    expect(i.filas[0]).toMatchObject({ id: 'rail-x', n_usos: 3 });
    const r = await listar(db, consulta('relaciones'));
    expect(r.total).toBe(4);
    expect((await listar(db, consulta('relaciones', { filtros: { interfaz: 'rail-x' } }))).total).toBe(3);
    expect(
      (await listar(db, consulta('relaciones', { filtros: { tipo: 'familia-plataformas' } }))).filas[0]?.destino_nombre,
    ).toBe('Familia X');
    const c = await listar(db, consulta('cotas', { filtros: { confianza: 'sin' } }));
    expect(c.filas.map((f) => [f.key, f.subject_name])).toEqual([['peso', 'Modelo 100%_x']]);
  });
});

describe('fichas', () => {
  test('plataforma: interfaces, réplicas, marcas', async () => {
    const f = await fichaPlataforma(db, 'plat-00');
    expect(f?.interfaces[0]).toMatchObject({ interface_id: 'rail-x', note: 'según variante' });
    expect(f?.replicas.total).toBe(2);
    expect(f?.marcas.map((m) => m.id)).toEqual(['marca-a']);
    expect(await fichaPlataforma(db, 'no-existe')).toBeNull();
  });
  test('réplica: activos con su procedencia y cotas', async () => {
    const f = await fichaReplica(db, 'rep-1');
    expect(f?.activos.map((a) => a.license_status).sort()).toEqual(['cc-by', 'own']);
    expect(f?.cotas.map((c) => c.status)).toEqual(['pending']);
  });
  test('pieza e interfaz', async () => {
    expect((await fichaPieza(db, 'pieza-1'))?.interfaces[0]).toMatchObject({
      interface_id: 'rail-x',
      role: 'requires',
    });
    const i = await fichaInterfaz(db, 'rail-x');
    expect([i?.plataformas.total, i?.familias.total, i?.piezas.total]).toEqual([1, 1, 1]);
    expect(i?.cotas).toHaveLength(1);
  });
  test('relación: el id de la URL va y vuelve y no admite basura', async () => {
    const [fila] = (await listar(db, consulta('relaciones', { filtros: { tipo: 'pieza-interfaz' } }))).filas;
    expect(fila).toBeDefined();
    if (!fila) return;
    const id = idRelacion(fila);
    expect(id).toBe('pieza-interfaz~pieza-1~rail-x~requires');
    const clave = leerIdRelacion(id);
    expect(clave).not.toBeNull();
    if (!clave) return;
    expect((await fichaRelacion(db, clave))?.interfaz?.id).toBe('rail-x');
    for (const malo of [
      '',
      'a~b',
      'pieza-interfaz~A~b~-',
      'pieza-interfaz~a~b~root',
      'x~a~b~-',
      'pieza-interfaz~a~b~-~extra',
    ]) {
      expect(leerIdRelacion(malo), malo).toBeNull();
    }
  });
  test('cotas pendientes siguen sin valor', async () => {
    const c = await cotasDe(db, 'replica', 'rep-1');
    expect(c[0]).toMatchObject({ value: null, status: 'pending', confidence: null, checked_on: null });
  });
});

describe('historial', () => {
  test('quién, cuándo y acción; el más reciente primero; actor inexistente = null; sin IP ni request_id', async () => {
    const h = await historial(db, 'replicas', 'rep-1');
    expect(h.total).toBe(2);
    expect(h.filas.map((f) => [f.accion, f.actor_email])).toEqual([
      ['catalogo.crear', null],
      ['catalogo.editar', 'ana@ejemplo.test'],
    ]);
    expect(Object.keys(h.filas[0] ?? {}).sort()).toEqual([
      'accion',
      'actor_email',
      'actor_id',
      'antes_json',
      'cuando',
      'despues_json',
      'entidad',
      'entidad_id',
      'id',
    ]);
    expect((await historial(db, 'plataformas', 'rep-1')).total).toBe(0); // otra entidad con el mismo id no se mezcla
  });
});

describe('búsqueda por palabras', () => {
  test('«rosca x» y «x rosca» encuentran «Rosca X» en cualquier orden; una palabra que no está lo vacía', async () => {
    expect((await listar(db, consulta('interfaces', { q: 'rosca x' }))).total).toBe(1);
    expect((await listar(db, consulta('interfaces', { q: 'x   rosca' }))).total).toBe(1);
    expect((await listar(db, consulta('interfaces', { q: 'rosca zzz' }))).total).toBe(0);
  });
  test('las palabras se acotan y los comodines siguen escapados', async () => {
    expect(palabrasDeBusqueda('a b a c d e f g h')).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect((await listar(db, consulta('interfaces', { q: '% _' }))).total).toBe(0);
  });
});

describe('opciones de filtro', () => {
  test('marcas, plataformas e interfaces para los desplegables', async () => {
    const o = await opcionesFiltros(db);
    expect(o.marcas.map((m) => m.id)).toEqual(['marca-a', 'marca-b']);
    expect(o.tiposInterfaz).toEqual(['rail', 'rosca']);
  });
});
