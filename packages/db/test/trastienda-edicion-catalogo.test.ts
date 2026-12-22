// Edición de plataformas y piezas (T3b) contra D1 (workerd) y SQLite de Node. Mismo doble de auditoría que T3a.
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, test } from 'vitest';
import { cargarPieza, cargarPlataforma, rutasDeFichas } from '../src/consultas.ts';
import { listar } from '../src/trastienda.ts';
import { crearCota, drenarReindexados, type Escritor, type FabricaAuditoria } from '../src/trastienda-edicion.ts';
import {
  bajaPieza,
  bajaPlataforma,
  crearPieza,
  crearPlataforma,
  editarPieza,
  editarPlataforma,
  restaurarPieza,
  restaurarPlataforma,
  usosDePieza,
  usosDePlataforma,
} from '../src/trastienda-edicion-catalogo.ts';
import type {
  DatosCotaAlta,
  DatosPieza,
  DatosPiezaAlta,
  DatosPlataforma,
  DatosPlataformaAlta,
} from '../src/trastienda-validacion.ts';

const core = env.CORE;
const busqueda = env.BUSQUEDA;

const auditar: FabricaAuditoria = async (a) => {
  const donde = a.donde ?? { sql: '1', valores: [] };
  return core
    .prepare(
      `INSERT INTO audit_log (id, actor_id, accion, entidad, entidad_id, antes_json, despues_json, cuando, ip_hash, request_id)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'prueba' WHERE ${donde.sql}`,
    )
    .bind(
      crypto.randomUUID(),
      a.actorId,
      a.accion,
      a.entidad,
      a.entidadId as string,
      a.antes === undefined ? null : JSON.stringify(a.antes),
      a.despues === undefined ? null : JSON.stringify(a.despues),
      '2026-12-21T10:00:00.000Z',
      ...donde.valores,
    );
};
const escritor = (extra: Partial<Escritor> = {}): Escritor => ({
  core,
  busqueda,
  auditar,
  ahora: () => Date.UTC(2026, 11, 21, 10, 0, 0),
  actorId: 'actor-prueba',
  ...extra,
});

let n = 0;
const nuevoId = (p: string) => `${p}-${Date.now().toString(36)}-${n++}`;
const run = (sql: string, ...v: unknown[]) =>
  core
    .prepare(sql)
    .bind(...v)
    .run();
const fila = <T>(sql: string, ...v: unknown[]) =>
  core
    .prepare(sql)
    .bind(...v)
    .first<T>();
const auditoriaDe = async (entidad: string, id: string) =>
  (
    await core
      .prepare(
        'SELECT accion, antes_json, despues_json FROM audit_log WHERE entidad = ? AND entidad_id = ? ORDER BY rowid',
      )
      .bind(entidad, id)
      .all<{ accion: string; antes_json: string | null; despues_json: string | null }>()
  ).results;
const enIndice = async (kind: string, id: string) =>
  (
    await busqueda
      .prepare('SELECT name, brand, model, aliases, is_demo FROM search_catalog WHERE kind = ? AND entity_id = ?')
      .bind(kind, id)
      .all<{ name: string; brand: string; model: string; aliases: string; is_demo: string }>()
  ).results;

let familia = '';
let marca = '';
let familiaPieza = '';
const nuevaInterfaz = async (): Promise<string> => {
  const id = nuevoId('if');
  await run("INSERT INTO interfaces (id, name, status, is_demo) VALUES (?, 'Pozo', 'pending', 1)", id);
  return id;
};
const plataforma = (id: string, extra: Partial<DatosPlataformaAlta> = {}): DatosPlataformaAlta => ({
  id,
  name: `Plataforma ${id}`,
  family_id: familia,
  mechanisms: ['AEG', 'GBBR'],
  variants: ['Carabina', 'CQB'],
  magazine_well_interface_id: null,
  status: 'pending',
  source_url: null,
  source_checked_on: null,
  confidence: null,
  notes: null,
  ...extra,
});
const cuerpoPl = (d: DatosPlataformaAlta): DatosPlataforma => {
  const { id: _id, ...resto } = d;
  return resto;
};
const pieza = (id: string, extra: Partial<DatosPiezaAlta> = {}): DatosPiezaAlta => ({
  id,
  name: `Pieza ${id}`,
  display_name: null,
  kind: 'part',
  brand_id: null,
  part_family_id: null,
  notes: null,
  ...extra,
});
const cuerpoPi = (d: DatosPiezaAlta): DatosPieza => {
  const { id: _id, ...resto } = d;
  return resto;
};

beforeAll(async () => {
  await applyD1Migrations(core, env.CORE_MIGRATIONS);
  await applyD1Migrations(busqueda, env.BUSQUEDA_MIGRATIONS);
  familia = nuevoId('fam');
  marca = nuevoId('marca');
  familiaPieza = nuevoId('fpz');
  await run("INSERT INTO platform_families (id, name, is_demo) VALUES (?, 'Familia de prueba', 1)", familia);
  await run('INSERT INTO brands (id, name, is_demo) VALUES (?, ?, 1)', marca, `Marca ${marca}`);
  await run("INSERT INTO categories (id, name, is_demo) VALUES ('cat-t3b', 'Cat', 1) ON CONFLICT DO NOTHING");
  await run(
    "INSERT INTO part_families (id, name, category_id, expected_level, applies_to_all, parameters, example_brands, status, is_demo) VALUES (?, 'Familia pieza', 'cat-t3b', 'T0', 0, '{}', '[]', 'pending', 1)",
    familiaPieza,
  );
});

describe('migración 0009', () => {
  test('plataformas y piezas ganan versión y baja lógica con valores honestos', async () => {
    const cols = async (t: string) =>
      (await core.prepare(`PRAGMA table_info(${t})`).all<{ name: string }>()).results.map((c) => c.name);
    for (const t of ['platforms', 'parts'])
      expect(await cols(t)).toEqual(expect.arrayContaining(['version', 'updated_at', 'deleted_at']));
    const id = nuevoId('mig');
    await run(
      "INSERT INTO platforms (id, name, family_id, mechanisms, variants, status, is_demo) VALUES (?, 'x', ?, '[]', '[]', 'pending', 1)",
      id,
      familia,
    );
    expect(await fila('SELECT version, updated_at, deleted_at FROM platforms WHERE id = ?', id)).toEqual({
      version: 0,
      updated_at: null,
      deleted_at: null,
    });
  });
});

describe('plataformas', () => {
  test('crear: auditada, indexada con el formato de la semilla, no es de ejemplo y sin marca pendiente', async () => {
    const id = nuevoId('pl');
    const r = await crearPlataforma(escritor(), plataforma(id));
    expect(r).toMatchObject({ ok: true, id, version: 0, indicePendiente: false });
    expect(await fila('SELECT is_demo, version, deleted_at, mechanisms FROM platforms WHERE id = ?', id)).toEqual({
      is_demo: 0,
      version: 0,
      deleted_at: null,
      mechanisms: '["AEG","GBBR"]',
    });
    const a = await auditoriaDe('plataforma', id);
    expect(a).toHaveLength(1);
    expect(a[0]?.accion).toBe('plataforma.crear');
    expect(JSON.parse(a[0]?.despues_json ?? '{}')).toMatchObject({ mechanisms: ['AEG', 'GBBR'], baja: false });
    // Los mecanismos y las palabras con guion unidas (como la semilla) van en los alias.
    const indexada = (await enIndice('platform', id))[0];
    expect(indexada).toMatchObject({ name: `Plataforma ${id}`, brand: '', model: 'Carabina CQB', is_demo: '0' });
    expect(indexada?.aliases.startsWith('AEG GBBR')).toBe(true);
    expect(await fila('SELECT COUNT(*) AS n FROM reindex_pending WHERE entity_id = ?', id)).toEqual({ n: 0 });
  });

  test('crear con identificador repetido, familia inexistente o pozo de baja: error ligado a su campo y nada escrito', async () => {
    const id = nuevoId('pl');
    await crearPlataforma(escritor(), plataforma(id));
    expect(await crearPlataforma(escritor(), plataforma(id))).toMatchObject({
      ok: false,
      motivo: 'duplicada',
      campo: 'id',
    });
    const a = nuevoId('pl');
    expect(await crearPlataforma(escritor(), plataforma(a, { family_id: 'no-existe' }))).toMatchObject({
      ok: false,
      motivo: 'campo',
      campo: 'family_id',
    });
    const pozo = await nuevaInterfaz();
    await run("UPDATE interfaces SET deleted_at = '2026-12-01T00:00:00Z' WHERE id = ?", pozo);
    const b = nuevoId('pl');
    const r = await crearPlataforma(escritor(), plataforma(b, { magazine_well_interface_id: pozo }));
    expect(r).toMatchObject({ ok: false, motivo: 'campo', campo: 'magazine_well_interface_id' });
    expect((r as { mensaje: string }).mensaje).toContain('baja');
    for (const x of [a, b]) {
      expect(await fila('SELECT COUNT(*) AS n FROM platforms WHERE id = ?', x)).toEqual({ n: 0 });
      expect(await auditoriaDe('plataforma', x)).toHaveLength(0);
    }
  });

  test('editar: sube la versión, audita antes/después y reindexa; sin cambios no escribe', async () => {
    const id = nuevoId('pl');
    await crearPlataforma(escritor(), plataforma(id));
    expect(await editarPlataforma(escritor(), id, 0, cuerpoPl(plataforma(id)))).toMatchObject({
      ok: true,
      sinCambios: true,
      version: 0,
    });
    const r = await editarPlataforma(escritor(), id, 0, {
      ...cuerpoPl(plataforma(id)),
      name: 'Nombre nuevo',
      mechanisms: ['AEG'],
    });
    expect(r).toMatchObject({ ok: true, version: 1 });
    const a = await auditoriaDe('plataforma', id);
    expect(a.map((x) => x.accion)).toEqual(['plataforma.crear', 'plataforma.editar']);
    expect(JSON.parse(a[1]?.antes_json ?? '{}')).toMatchObject({ name: `Plataforma ${id}`, version: 0 });
    expect(JSON.parse(a[1]?.despues_json ?? '{}')).toMatchObject({
      name: 'Nombre nuevo',
      mechanisms: ['AEG'],
      version: 1,
    });
    expect((await enIndice('platform', id))[0]).toMatchObject({ name: 'Nombre nuevo', aliases: 'AEG' });
  });

  test('una plataforma verificada no cambia de datos sin renovar la fecha de comprobación', async () => {
    const id = nuevoId('ver');
    const v = {
      status: 'verified' as const,
      source_url: 'https://ejemplo.test/fuente',
      source_checked_on: '2026-12-01',
      confidence: 'high' as const,
    };
    await crearPlataforma(escritor(), plataforma(id, v));
    const mismaFecha = await editarPlataforma(escritor(), id, 0, {
      ...cuerpoPl(plataforma(id, v)),
      name: 'Otro nombre',
    });
    expect(mismaFecha).toMatchObject({ ok: false, motivo: 'campo', campo: 'source_checked_on' });
    // Solo las notas pueden cambiar sin volver a comprobar; con fecha nueva, el cambio de datos sí se guarda.
    expect(
      await editarPlataforma(escritor(), id, 0, { ...cuerpoPl(plataforma(id, v)), notes: 'Solo una nota' }),
    ).toMatchObject({ ok: true, version: 1 });
    expect(
      await editarPlataforma(escritor(), id, 1, {
        ...cuerpoPl(plataforma(id, v)),
        name: 'Otro nombre',
        notes: 'Solo una nota',
        source_checked_on: '2026-12-10',
      }),
    ).toMatchObject({ ok: true, version: 2 });
  });
  test('concurrencia: versión vieja → conflicto sin rastro; carrera dentro del batch tampoco audita', async () => {
    const id = nuevoId('pl');
    await crearPlataforma(escritor(), plataforma(id));
    await editarPlataforma(escritor(), id, 0, { ...cuerpoPl(plataforma(id)), name: 'Primera' });
    expect(await editarPlataforma(escritor(), id, 0, { ...cuerpoPl(plataforma(id)), name: 'Segunda' })).toMatchObject({
      ok: false,
      motivo: 'conflicto',
    });
    let adelantado = false;
    const conCarrera = {
      prepare: core.prepare.bind(core),
      batch: async (s: Parameters<typeof core.batch>[0]) => {
        if (!adelantado) {
          adelantado = true;
          await run('UPDATE platforms SET version = version + 1, name = ? WHERE id = ?', 'De otra persona', id);
        }
        return core.batch(s);
      },
    } as unknown as typeof core;
    const r = await editarPlataforma(escritor({ core: conCarrera }), id, 1, {
      ...cuerpoPl(plataforma(id)),
      name: 'Mía',
    });
    expect(r).toMatchObject({ ok: false, motivo: 'conflicto' });
    expect(await fila('SELECT name, version FROM platforms WHERE id = ?', id)).toEqual({
      name: 'De otra persona',
      version: 2,
    });
    expect((await auditoriaDe('plataforma', id)).map((x) => x.accion)).toEqual([
      'plataforma.crear',
      'plataforma.editar',
    ]);
  });

  test('atómico: si falla la auditoría, el cambio no se guarda', async () => {
    const id = nuevoId('pl');
    await crearPlataforma(escritor(), plataforma(id));
    const t = `fallo_${id.replaceAll('-', '_')}`;
    await core.exec(
      `CREATE TRIGGER ${t} BEFORE INSERT ON audit_log WHEN NEW.entidad_id = '${id}' AND NEW.accion = 'plataforma.editar' BEGIN SELECT RAISE(ABORT, 'auditoría caída'); END`,
    );
    await expect(
      editarPlataforma(escritor(), id, 0, { ...cuerpoPl(plataforma(id)), name: 'No debe quedar' }),
    ).rejects.toThrow();
    await core.exec(`DROP TRIGGER ${t}`);
    expect(await fila('SELECT name, version FROM platforms WHERE id = ?', id)).toEqual({
      name: `Plataforma ${id}`,
      version: 0,
    });
  });

  test('baja bloqueada por réplicas y relaciones (con su recuento); sin ellas, baja y restauración auditadas y la búsqueda las sigue', async () => {
    const id = nuevoId('pl');
    await crearPlataforma(escritor(), plataforma(id));
    const i = await nuevaInterfaz();
    await run('INSERT INTO platform_interfaces (platform_id, interface_id) VALUES (?, ?)', id, i);
    await run(
      "INSERT INTO replicas (id, platform_id, brand_id, model, level, is_demo) VALUES (?, ?, ?, 'Modelo', 'T0', 1)",
      nuevoId('re'),
      id,
      marca,
    );
    expect(await usosDePlataforma(core, id)).toEqual({ replicas: 1, relaciones: 1 });
    const bloqueada = await bajaPlataforma(escritor(), id, 0);
    expect(bloqueada).toMatchObject({ ok: false, motivo: 'en-uso', bloqueos: { replicas: 1, relaciones: 1 } });
    expect((bloqueada as { mensaje: string }).mensaje).toContain('1 réplica');
    expect(await fila('SELECT deleted_at FROM platforms WHERE id = ?', id)).toEqual({ deleted_at: null });
    await run('DELETE FROM platform_interfaces WHERE platform_id = ?', id);
    await run('DELETE FROM replicas WHERE platform_id = ?', id);
    expect(await bajaPlataforma(escritor(), id, 0)).toMatchObject({ ok: true, version: 1 });
    expect(await enIndice('platform', id)).toEqual([]);
    expect(await bajaPlataforma(escritor(), id, 1)).toMatchObject({ ok: false, motivo: 'estado' });
    expect(await editarPlataforma(escritor(), id, 1, { ...cuerpoPl(plataforma(id)), name: 'x' })).toMatchObject({
      ok: false,
      motivo: 'estado',
    });
    expect(await restaurarPlataforma(escritor(), id, 1)).toMatchObject({ ok: true, version: 2 });
    expect(await enIndice('platform', id)).toHaveLength(1);
    expect((await auditoriaDe('plataforma', id)).map((x) => x.accion)).toEqual([
      'plataforma.crear',
      'plataforma.baja',
      'plataforma.restaurar',
    ]);
  });

  test('restaurar NO resucita un pozo de cargador dado de baja entre tanto', async () => {
    const pozo = await nuevaInterfaz();
    const id = nuevoId('pl');
    await crearPlataforma(escritor(), plataforma(id, { magazine_well_interface_id: pozo }));
    await bajaPlataforma(escritor(), id, 0);
    await run("UPDATE interfaces SET deleted_at = '2026-12-01T00:00:00Z' WHERE id = ?", pozo);
    const r = await restaurarPlataforma(escritor(), id, 1);
    expect(r).toMatchObject({ ok: false, motivo: 'campo', campo: 'magazine_well_interface_id' });
    expect(await fila('SELECT deleted_at IS NOT NULL AS baja FROM platforms WHERE id = ?', id)).toEqual({ baja: 1 });
  });

  test('una plataforma de baja desaparece de lo público (ficha, rutas, búsqueda) y de las cotas nuevas', async () => {
    const id = nuevoId('pl');
    await crearPlataforma(escritor(), plataforma(id));
    expect((await cargarPlataforma(core, id, 'local'))?.id).toBe(id);
    expect(await rutasDeFichas(core, 'local', Date.now() + 1)).toContain(`/plataformas/${id}`);
    await bajaPlataforma(escritor(), id, 0);
    expect(await cargarPlataforma(core, id, 'local')).toBeNull();
    expect(await rutasDeFichas(core, 'local', Date.now() + 700_000)).not.toContain(`/plataformas/${id}`);
    const cota: DatosCotaAlta = {
      subject_type: 'platform',
      subject_id: id,
      key: 'longitud',
      value: 10,
      value_min: null,
      value_max: null,
      unit: 'mm',
      status: 'verified',
      sources: ['https://ejemplo.test/x'],
      confidence: 'high',
      checked_on: '2026-12-01',
      note: null,
    };
    expect(await crearCota(escritor(), cota)).toMatchObject({ ok: false, motivo: 'sujeto' });
  });

  test('la lista de la Trastienda marca las de baja y filtra por baja', async () => {
    const id = nuevoId('pl');
    await crearPlataforma(escritor(), plataforma(id));
    await bajaPlataforma(escritor(), id, 0);
    const base = { entidad: 'plataformas', q: id, orden: 'nombre', descendente: false, pagina: 1, tam: 25 } as const;
    expect((await listar(core, { ...base, filtros: { baja: 'si' } })).filas.map((f) => f.id)).toEqual([id]);
    expect((await listar(core, { ...base, filtros: { baja: 'no' } })).total).toBe(0);
  });
});

describe('piezas', () => {
  test('crear: auditada, indexada (con marca y familia) y de nivel T0; las de ejemplo siguen marcadas al editar', async () => {
    const id = nuevoId('pz');
    const r = await crearPieza(
      escritor(),
      pieza(id, { brand_id: marca, part_family_id: familiaPieza, display_name: 'Pieza visible' }),
    );
    expect(r).toMatchObject({ ok: true, version: 0 });
    expect(await fila('SELECT level, is_demo, pose_of FROM parts WHERE id = ?', id)).toEqual({
      level: 'T0',
      is_demo: 0,
      pose_of: null,
    });
    expect(await enIndice('part', id)).toEqual([
      { name: 'Pieza visible', brand: `Marca ${marca}`, model: '', aliases: 'Familia pieza', is_demo: '0' },
    ]);
    // Un registro de ejemplo se edita y sigue marcado.
    await run(
      "INSERT INTO parts (id, name, kind, level, is_demo) VALUES (?, 'Ejemplo', 'part', 'T0', 1)",
      `${id}-demo`,
    );
    expect(
      await editarPieza(escritor(), `${id}-demo`, 0, { ...cuerpoPi(pieza(id)), name: 'Ejemplo editado' }),
    ).toMatchObject({ ok: true });
    expect(await fila('SELECT is_demo, name FROM parts WHERE id = ?', `${id}-demo`)).toEqual({
      is_demo: 1,
      name: 'Ejemplo editado',
    });
  });

  test('editar con marca o familia inexistente: error ligado al campo; guardar con marca válida reindexa', async () => {
    const id = nuevoId('pz');
    await crearPieza(escritor(), pieza(id));
    expect(await editarPieza(escritor(), id, 0, { ...cuerpoPi(pieza(id)), brand_id: 'no-existe' })).toMatchObject({
      ok: false,
      motivo: 'campo',
      campo: 'brand_id',
    });
    expect(await editarPieza(escritor(), id, 0, { ...cuerpoPi(pieza(id)), part_family_id: 'no-existe' })).toMatchObject(
      {
        campo: 'part_family_id',
      },
    );
    expect(await editarPieza(escritor(), id, 0, { ...cuerpoPi(pieza(id)), brand_id: marca })).toMatchObject({
      ok: true,
      version: 1,
    });
    expect((await enIndice('part', id))[0]?.brand).toBe(`Marca ${marca}`);
  });

  test('baja bloqueada por relaciones, poses y modelos; luego baja y restauración', async () => {
    const id = nuevoId('pz');
    await crearPieza(escritor(), pieza(id));
    const i = await nuevaInterfaz();
    await run("INSERT INTO part_interfaces (part_id, interface_id, role) VALUES (?, ?, 'offers')", id, i);
    const pose = `${id}-pose`;
    await run(
      "INSERT INTO parts (id, name, kind, level, pose_of, is_demo) VALUES (?, 'Pose', 'part', 'T0', ?, 0)",
      pose,
      id,
    );
    await run(
      "INSERT INTO assets (id, part_id, view, level, license_status, publishable, is_demo) VALUES (?, ?, '3d', 'T0', 'own', 0, 0)",
      nuevoId('as'),
      id,
    );
    expect(await usosDePieza(core, id)).toEqual({ relaciones: 1, poses: 1, modelos: 1 });
    const b = await bajaPieza(escritor(), id, 0);
    expect(b).toMatchObject({ ok: false, motivo: 'en-uso', bloqueos: { relaciones: 1, poses: 1, modelos: 1 } });
    await run('DELETE FROM part_interfaces WHERE part_id = ?', id);
    await run('DELETE FROM assets WHERE part_id = ?', id);
    await run('UPDATE parts SET deleted_at = ? WHERE id = ?', '2026-12-01T00:00:00Z', pose);
    expect(await bajaPieza(escritor(), id, 0)).toMatchObject({ ok: true, version: 1 });
    expect(await enIndice('part', id)).toEqual([]);
    expect(await cargarPieza(core, id, 'local')).toBeNull();
    // Una pose de baja no se restaura mientras su pieza madre siga de baja (nada apunta a un registro muerto).
    expect(await restaurarPieza(escritor(), pose, 0)).toMatchObject({ ok: false, motivo: 'estado' });
    expect(await restaurarPieza(escritor(), id, 1)).toMatchObject({ ok: true, version: 2 });
    expect(await restaurarPieza(escritor(), pose, 0)).toMatchObject({ ok: true });
    await run('UPDATE parts SET deleted_at = ? WHERE id = ?', '2026-12-02T00:00:00Z', pose);
    expect(await enIndice('part', id)).toHaveLength(1);
    expect((await auditoriaDe('pieza', id)).map((x) => x.accion)).toEqual([
      'pieza.crear',
      'pieza.baja',
      'pieza.restaurar',
    ]);
  });

  test('una pose no se indexa (vive en la ficha de su pieza)', async () => {
    const id = nuevoId('pz');
    await crearPieza(escritor(), pieza(id));
    const pose = `${id}-pose`;
    await run(
      "INSERT INTO parts (id, name, kind, level, pose_of, is_demo) VALUES (?, 'Pose', 'part', 'T0', ?, 0)",
      pose,
      id,
    );
    expect(await editarPieza(escritor(), pose, 0, { ...cuerpoPi(pieza(pose)), name: 'Pose editada' })).toMatchObject({
      ok: true,
    });
    expect(await enIndice('part', pose)).toEqual([]);
  });

  test('si la búsqueda falla, la pieza queda guardada con su marca y el siguiente intento la resuelve', async () => {
    const id = nuevoId('pz');
    const rota = {
      prepare: busqueda.prepare.bind(busqueda),
      batch: async () => {
        throw new Error('búsqueda caída');
      },
    } as unknown as typeof busqueda;
    expect(await crearPieza(escritor({ busqueda: rota }), pieza(id))).toMatchObject({
      ok: true,
      indicePendiente: true,
    });
    expect(
      await fila('SELECT COUNT(*) AS n FROM reindex_pending WHERE kind = ? AND entity_id = ?', 'part', id),
    ).toEqual({ n: 1 });
    expect(await drenarReindexados(escritor())).toBe(false);
    expect(await enIndice('part', id)).toHaveLength(1);
  });
});
