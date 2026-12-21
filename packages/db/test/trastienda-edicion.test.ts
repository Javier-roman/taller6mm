// Escritura del catálogo de la Trastienda (T3a) contra D1 (workerd) y SQLite de Node: atomicidad con la auditoría, concurrencia
// optimista, baja lógica, reindexado de la búsqueda (con su marca pendiente) y honestidad de las cotas. La fábrica de auditoría es
// un doble con la MISMA forma que `sentenciaAuditoriaSi` de @taller6mm/auth (la prueba con la real vive en packages/auth).
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, test } from 'vitest';
import { cargarPlataforma } from '../src/consultas.ts';
import { cambioDeVersion, historial } from '../src/trastienda.ts';
import {
  bajaInterfaz,
  crearCota,
  crearInterfaz,
  drenarReindexados,
  type Escritor,
  editarCota,
  editarInterfaz,
  type FabricaAuditoria,
  marcarCotaPendiente,
  restaurarInterfaz,
  usosDeInterfaz,
} from '../src/trastienda-edicion.ts';
import type { DatosCota, DatosCotaAlta, DatosInterfaz, DatosInterfazAlta } from '../src/trastienda-validacion.ts';

const core = env.CORE;
const busqueda = env.BUSQUEDA;

const auditar: FabricaAuditoria = async (a) => {
  const id = typeof a.entidadId === 'object' ? a.entidadId : null;
  const donde = a.donde ?? { sql: '1', valores: [] };
  return core
    .prepare(
      `INSERT INTO audit_log (id, actor_id, accion, entidad, entidad_id, antes_json, despues_json, cuando, ip_hash, request_id)
       SELECT ?, ?, ?, ?, ${id ? `(${id.sql})` : '?'}, ?, ?, ?, NULL, 'prueba' WHERE ${donde.sql}`,
    )
    .bind(
      crypto.randomUUID(),
      a.actorId,
      a.accion,
      a.entidad,
      ...(id ? id.valores : [a.entidadId]),
      a.antes === undefined ? null : JSON.stringify(a.antes),
      a.despues === undefined ? null : JSON.stringify(a.despues),
      '2026-12-16T10:00:00.000Z',
      ...donde.valores,
    );
};
const escritor = (extra: Partial<Escritor> = {}): Escritor => ({
  core,
  busqueda,
  auditar,
  ahora: () => Date.UTC(2026, 11, 16, 10, 0, 0),
  actorId: 'actor-prueba',
  ...extra,
});

let n = 0;
const nuevoId = (p: string) => `${p}-${Date.now().toString(36)}-${n++}`;
const interfaz = (id: string, extra: Partial<DatosInterfazAlta> = {}): DatosInterfazAlta => ({
  id,
  name: `Interfaz ${id}`,
  kind: 'raíl',
  description: null,
  status: 'pending',
  source_url: null,
  source_checked_on: null,
  confidence: null,
  notes: null,
  ...extra,
});
const cuerpo = (d: DatosInterfazAlta): DatosInterfaz => {
  const { id: _id, ...resto } = d;
  return resto;
};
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
        'SELECT accion, antes_json, despues_json, actor_id FROM audit_log WHERE entidad = ? AND entidad_id = ? ORDER BY cuando, rowid',
      )
      .bind(entidad, id)
      .all<{ accion: string; antes_json: string | null; despues_json: string | null; actor_id: string }>()
  ).results;
const enIndice = async (id: string) =>
  (
    await busqueda
      .prepare("SELECT name, is_demo FROM search_catalog WHERE kind = 'interface' AND entity_id = ?")
      .bind(id)
      .all<{ name: string; is_demo: string }>()
  ).results;

beforeAll(async () => {
  await applyD1Migrations(core, env.CORE_MIGRATIONS);
  await applyD1Migrations(busqueda, env.BUSQUEDA_MIGRATIONS);
});

describe('migración 0007', () => {
  test('añade versión, marcas de edición y la tabla de reindexados, con valores por defecto honestos', async () => {
    const cols = async (t: string) =>
      (await core.prepare(`PRAGMA table_info(${t})`).all<{ name: string }>()).results.map((c) => c.name);
    expect(await cols('interfaces')).toEqual(expect.arrayContaining(['version', 'updated_at', 'deleted_at']));
    expect(await cols('dimensions')).toEqual(expect.arrayContaining(['version', 'updated_at']));
    expect(await cols('reindex_pending')).toEqual(['kind', 'entity_id', 'requested_at']);
    const id = nuevoId('mig');
    await run("INSERT INTO interfaces (id, name, status, is_demo) VALUES (?, 'x', 'pending', 1)", id);
    expect(await fila('SELECT version, updated_at, deleted_at FROM interfaces WHERE id = ?', id)).toEqual({
      version: 0,
      updated_at: null,
      deleted_at: null,
    });
  });
});

describe('interfaces', () => {
  test('crear: queda auditada, indexada y sin marca pendiente; no es de ejemplo', async () => {
    const id = nuevoId('crear');
    const r = await crearInterfaz(escritor(), interfaz(id));
    expect(r).toMatchObject({ ok: true, id, version: 0, indicePendiente: false });
    expect(await fila('SELECT is_demo, version, deleted_at FROM interfaces WHERE id = ?', id)).toEqual({
      is_demo: 0,
      version: 0,
      deleted_at: null,
    });
    const a = await auditoriaDe('interfaz', id);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ accion: 'interfaz.crear', antes_json: null, actor_id: 'actor-prueba' });
    expect(JSON.parse(a[0]?.despues_json ?? '{}')).toMatchObject({ name: `Interfaz ${id}`, version: 0 });
    expect(await enIndice(id)).toEqual([{ name: `Interfaz ${id}`, is_demo: '0' }]);
    expect(await fila('SELECT COUNT(*) AS n FROM reindex_pending WHERE entity_id = ?', id)).toEqual({ n: 0 });
  });

  test('crear con un identificador repetido: aviso claro y nada escrito', async () => {
    const id = nuevoId('dup');
    await crearInterfaz(escritor(), interfaz(id));
    const r = await crearInterfaz(escritor(), interfaz(id, { name: 'Otra' }));
    expect(r).toMatchObject({ ok: false, motivo: 'duplicada' });
    expect(await auditoriaDe('interfaz', id)).toHaveLength(1);
  });

  test('editar: sube la versión, audita antes y después y reindexa el nombre', async () => {
    const id = nuevoId('edit');
    await crearInterfaz(escritor(), interfaz(id));
    const r = await editarInterfaz(escritor(), id, 0, { ...cuerpo(interfaz(id)), name: 'Nombre nuevo', kind: 'rosca' });
    expect(r).toMatchObject({ ok: true, version: 1 });
    expect(await fila('SELECT name, version, updated_at FROM interfaces WHERE id = ?', id)).toEqual({
      name: 'Nombre nuevo',
      version: 1,
      updated_at: '2026-12-16T10:00:00.000Z',
    });
    const a = (await auditoriaDe('interfaz', id)).at(-1);
    expect(a?.accion).toBe('interfaz.editar');
    expect(JSON.parse(a?.antes_json ?? '{}')).toMatchObject({ name: `Interfaz ${id}`, version: 0 });
    expect(JSON.parse(a?.despues_json ?? '{}')).toMatchObject({ name: 'Nombre nuevo', kind: 'rosca', version: 1 });
    expect(await enIndice(id)).toEqual([{ name: 'Nombre nuevo', is_demo: '0' }]);
  });

  test('editar sin cambiar nada: no escribe ni audita', async () => {
    const id = nuevoId('igual');
    await crearInterfaz(escritor(), interfaz(id));
    const r = await editarInterfaz(escritor(), id, 0, cuerpo(interfaz(id)));
    expect(r).toMatchObject({ ok: true, sinCambios: true, version: 0 });
    expect(await auditoriaDe('interfaz', id)).toHaveLength(1);
  });

  test('concurrencia: la segunda edición con la versión vieja se rechaza y no deja rastro (ni cambio ni auditoría)', async () => {
    const id = nuevoId('conc');
    await crearInterfaz(escritor(), interfaz(id));
    const primera = await editarInterfaz(escritor(), id, 0, { ...cuerpo(interfaz(id)), name: 'Primera' });
    expect(primera.ok).toBe(true);
    const segunda = await editarInterfaz(escritor(), id, 0, { ...cuerpo(interfaz(id)), name: 'Segunda' });
    expect(segunda).toMatchObject({ ok: false, motivo: 'conflicto' });
    expect(await fila('SELECT name, version FROM interfaces WHERE id = ?', id)).toEqual({
      name: 'Primera',
      version: 1,
    });
    expect((await auditoriaDe('interfaz', id)).map((x) => x.accion)).toEqual(['interfaz.crear', 'interfaz.editar']);
  });

  test('concurrencia en el batch: si la versión cambia entre la lectura y la escritura, el batch no escribe NI AUDITA', async () => {
    const id = nuevoId('carrera');
    await crearInterfaz(escritor(), interfaz(id));
    // Doble de la base: justo antes del batch, otra petición sube la versión.
    let adelantado = false;
    const conCarrera = {
      prepare: core.prepare.bind(core),
      batch: async (s: Parameters<typeof core.batch>[0]) => {
        if (!adelantado) {
          adelantado = true;
          await run('UPDATE interfaces SET version = version + 1, name = ? WHERE id = ?', 'De otra persona', id);
        }
        return core.batch(s);
      },
    } as unknown as typeof core;
    const r = await editarInterfaz(escritor({ core: conCarrera }), id, 0, { ...cuerpo(interfaz(id)), name: 'Mía' });
    expect(r).toMatchObject({ ok: false, motivo: 'conflicto' });
    expect(await fila('SELECT name, version FROM interfaces WHERE id = ?', id)).toEqual({
      name: 'De otra persona',
      version: 1,
    });
    expect(await auditoriaDe('interfaz', id)).toHaveLength(1); // solo la de crear
    expect(await fila('SELECT COUNT(*) AS n FROM reindex_pending WHERE entity_id = ?', id)).toEqual({ n: 0 });
  });

  test('atómico: si falla la auditoría, el cambio no se guarda', async () => {
    const id = nuevoId('atomico');
    await crearInterfaz(escritor(), interfaz(id));
    await core.exec(
      `CREATE TRIGGER fallo_${id.replaceAll('-', '_')} BEFORE INSERT ON audit_log WHEN NEW.entidad_id = '${id}' AND NEW.accion = 'interfaz.editar' BEGIN SELECT RAISE(ABORT, 'auditoría caída'); END`,
    );
    await expect(
      editarInterfaz(escritor(), id, 0, { ...cuerpo(interfaz(id)), name: 'No debe quedar' }),
    ).rejects.toThrow();
    await core.exec(`DROP TRIGGER fallo_${id.replaceAll('-', '_')}`);
    expect(await fila('SELECT name, version FROM interfaces WHERE id = ?', id)).toEqual({
      name: `Interfaz ${id}`,
      version: 0,
    });
    expect(await auditoriaDe('interfaz', id)).toHaveLength(1);
    expect(await fila('SELECT COUNT(*) AS n FROM reindex_pending WHERE entity_id = ?', id)).toEqual({ n: 0 });
  });

  test('baja lógica y restauración: auditadas, la fila no se borra y la búsqueda las sigue', async () => {
    const id = nuevoId('baja');
    await crearInterfaz(escritor(), interfaz(id));
    const baja = await bajaInterfaz(escritor(), id, 0);
    expect(baja).toMatchObject({ ok: true, version: 1 });
    expect(await fila('SELECT deleted_at FROM interfaces WHERE id = ?', id)).toEqual({
      deleted_at: '2026-12-16T10:00:00.000Z',
    });
    expect(await enIndice(id)).toEqual([]);
    expect(await editarInterfaz(escritor(), id, 1, cuerpo(interfaz(id, { name: 'x' })))).toMatchObject({
      ok: false,
      motivo: 'estado',
    });
    expect(await bajaInterfaz(escritor(), id, 1)).toMatchObject({ ok: false, motivo: 'estado' });
    const rest = await restaurarInterfaz(escritor(), id, 1);
    expect(rest).toMatchObject({ ok: true, version: 2 });
    expect(await fila('SELECT deleted_at FROM interfaces WHERE id = ?', id)).toEqual({ deleted_at: null });
    expect(await enIndice(id)).toHaveLength(1);
    expect((await auditoriaDe('interfaz', id)).map((x) => x.accion)).toEqual([
      'interfaz.crear',
      'interfaz.baja',
      'interfaz.restaurar',
    ]);
  });

  test('una interfaz en uso no se da de baja y el mensaje dice cuántos usos tiene', async () => {
    const id = nuevoId('uso');
    await crearInterfaz(escritor(), interfaz(id));
    const fam = nuevoId('fam');
    const plat = nuevoId('plat');
    await run("INSERT INTO platform_families (id, name, is_demo) VALUES (?, 'F', 1)", fam);
    await run(
      "INSERT INTO platforms (id, name, family_id, mechanisms, variants, status, is_demo) VALUES (?, 'P', ?, '[]', '[]', 'pending', 1)",
      plat,
      fam,
    );
    await run('INSERT INTO platform_interfaces (platform_id, interface_id) VALUES (?, ?)', plat, id);
    expect(await usosDeInterfaz(core, id)).toBe(1);
    const r = await bajaInterfaz(escritor(), id, 0);
    expect(r).toMatchObject({ ok: false, motivo: 'en-uso' });
    expect((r as { mensaje: string }).mensaje).toContain('1');
    expect(await fila('SELECT deleted_at FROM interfaces WHERE id = ?', id)).toEqual({ deleted_at: null });
  });

  test('si la búsqueda falla, el cambio queda guardado con su marca y el siguiente intento la resuelve', async () => {
    const id = nuevoId('reindex');
    const rota = {
      prepare: busqueda.prepare.bind(busqueda),
      batch: async () => {
        throw new Error('búsqueda caída');
      },
    } as unknown as typeof busqueda;
    const r = await crearInterfaz(escritor({ busqueda: rota }), interfaz(id));
    expect(r).toMatchObject({ ok: true, indicePendiente: true });
    expect(await fila('SELECT COUNT(*) AS n FROM reindex_pending WHERE entity_id = ?', id)).toEqual({ n: 1 });
    expect(await enIndice(id)).toEqual([]);
    const pendiente = await drenarReindexados(escritor());
    expect(pendiente).toBe(false);
    expect(await enIndice(id)).toHaveLength(1);
    expect(await fila('SELECT COUNT(*) AS n FROM reindex_pending WHERE entity_id = ?', id)).toEqual({ n: 0 });
  });
});

describe('lo público', () => {
  test('una interfaz de baja no aparece en la ficha pública de la plataforma que la tenía', async () => {
    const i = nuevoId('pub');
    const fam = nuevoId('fp');
    const plat = nuevoId('pp');
    await crearInterfaz(escritor(), interfaz(i));
    await run("INSERT INTO platform_families (id, name, is_demo) VALUES (?, 'F', 1)", fam);
    await run(
      "INSERT INTO platforms (id, name, family_id, mechanisms, variants, status, is_demo) VALUES (?, 'P', ?, '[]', '[]', 'pending', 1)",
      plat,
      fam,
    );
    await run('INSERT INTO platform_interfaces (platform_id, interface_id) VALUES (?, ?)', plat, i);
    expect((await cargarPlataforma(core, plat, 'local'))?.interfaces.map((x) => x.id)).toEqual([i]);
    // Se fuerza la baja con SQL (la baja normal se niega mientras haya usos): lo público debe ocultarla igual.
    await run("UPDATE interfaces SET deleted_at = '2026-12-16T10:00:00.000Z' WHERE id = ?", i);
    expect((await cargarPlataforma(core, plat, 'local'))?.interfaces).toEqual([]);
  });
});

describe('cotas', () => {
  const cotaAlta = (sujeto: string, key: string, extra: Partial<DatosCotaAlta> = {}): DatosCotaAlta => ({
    subject_type: 'interface',
    subject_id: sujeto,
    key,
    value: 21.2,
    value_min: null,
    value_max: null,
    unit: 'mm',
    status: 'verified',
    sources: ['https://ejemplo.test/norma'],
    confidence: 'high',
    checked_on: '2026-12-01',
    note: null,
    ...extra,
  });
  const cuerpoCota = (d: DatosCotaAlta): DatosCota => {
    const { subject_type: _t, subject_id: _s, key: _k, ...resto } = d;
    return resto;
  };

  test('crear: auditada con el id real de la cota; sin sujeto o con sujeto de baja se rechaza', async () => {
    const i = nuevoId('ci');
    await crearInterfaz(escritor(), interfaz(i));
    const r = await crearCota(escritor(), cotaAlta(i, 'anchura'));
    expect(r).toMatchObject({ ok: true, version: 0 });
    if (!r.ok) throw new Error('no debería fallar');
    const a = await auditoriaDe('cota', r.id);
    expect(a).toHaveLength(1);
    expect(a[0]?.accion).toBe('cota.crear');
    expect(JSON.parse(a[0]?.despues_json ?? '{}')).toMatchObject({
      key: 'anchura',
      value: 21.2,
      sources: ['https://ejemplo.test/norma'],
    });
    expect(await crearCota(escritor(), cotaAlta(i, 'anchura'))).toMatchObject({ ok: false, motivo: 'duplicada' });
    expect(await crearCota(escritor(), cotaAlta('no-existe-nunca', 'x'))).toMatchObject({
      ok: false,
      motivo: 'sujeto',
    });
    await bajaInterfaz(escritor(), i, 0);
    expect(await crearCota(escritor(), cotaAlta(i, 'otra'))).toMatchObject({ ok: false, motivo: 'sujeto' });
  });

  test('fecha de comprobación: la misma fecha vale si es la de hoy, y nunca se hereda una anterior (B2)', async () => {
    const i = nuevoId('cf');
    await crearInterfaz(escritor(), interfaz(i));
    const alta = await crearCota(escritor(), cotaAlta(i, 'largo'));
    if (!alta.ok) throw new Error('alta');
    const id = Number(alta.id);
    // Cambiar la medida conservando la fecha de una comprobación ANTERIOR: el servidor pone la de hoy (16-12), no hereda la vieja.
    const e0 = await editarCota(escritor(), id, 0, { ...cuerpoCota(cotaAlta(i, 'largo')), value: 22.1 });
    expect(e0).toMatchObject({ ok: true, version: 1 });
    expect(await fila('SELECT value, checked_on FROM dimensions WHERE id = ?', id)).toEqual({
      value: 22.1,
      checked_on: '2026-12-16',
    });
    // B2: corregir OTRA VEZ el mismo día es legítimo (la fecha ya es la de hoy y se acepta), con valor o con fuente nuevos.
    expect(
      await editarCota(escritor(), id, 1, {
        ...cuerpoCota(cotaAlta(i, 'largo')),
        value: 22.2,
        checked_on: '2026-12-16',
      }),
    ).toMatchObject({ ok: true, version: 2 });
    // Una fecha anterior a la última comprobación, con la medida cambiada, es un error del CAMPO fecha (no un conflicto).
    expect(
      await editarCota(escritor(), id, 2, {
        ...cuerpoCota(cotaAlta(i, 'largo')),
        value: 22.3,
        checked_on: '2026-12-02',
      }),
    ).toMatchObject({ ok: false, motivo: 'campo', campo: 'checked_on' });
    // Sin tocar medida ni fuente, la fecha puede quedar donde estaba.
    expect(
      await editarCota(escritor(), id, 2, {
        ...cuerpoCota(cotaAlta(i, 'largo')),
        value: 22.2,
        checked_on: '2026-12-16',
      }),
    ).toMatchObject({ ok: true, version: 3 });
  });

  test('editar con concurrencia, y marcar pendiente vacía lo que exige el CHECK y conserva la unidad', async () => {
    const i = nuevoId('ce');
    await crearInterfaz(escritor(), interfaz(i));
    const alta = await crearCota(escritor(), cotaAlta(i, 'largo'));
    if (!alta.ok) throw new Error('alta');
    const id = Number(alta.id);
    const e1 = await editarCota(escritor(), id, 0, {
      ...cuerpoCota(cotaAlta(i, 'largo')),
      value: 22.5,
      checked_on: '2026-12-02',
    });
    expect(e1).toMatchObject({ ok: true, version: 1 });
    expect(
      await editarCota(escritor(), id, 0, { ...cuerpoCota(cotaAlta(i, 'largo')), value: 99, checked_on: '2026-12-03' }),
    ).toMatchObject({
      ok: false,
      motivo: 'conflicto',
    });
    expect(await fila('SELECT value, version FROM dimensions WHERE id = ?', id)).toEqual({ value: 22.5, version: 1 });
    const p = await marcarCotaPendiente(escritor(), id, 1, 'La norma no publica esta medida');
    expect(p).toMatchObject({ ok: true, version: 2 });
    expect(
      await fila('SELECT value, sources, confidence, checked_on, status, unit, note FROM dimensions WHERE id = ?', id),
    ).toEqual({
      value: null,
      sources: '[]',
      confidence: null,
      checked_on: null,
      status: 'pending',
      unit: 'mm',
      note: 'La norma no publica esta medida',
    });
    expect(await marcarCotaPendiente(escritor(), id, 2, 'otra vez')).toMatchObject({ ok: false, motivo: 'estado' });
    const acciones = (await auditoriaDe('cota', alta.id)).map((x) => x.accion);
    expect(acciones).toEqual(['cota.crear', 'cota.editar', 'cota.pendiente']);
  });

  test('atómico: si falla la auditoría de una cota, no cambia', async () => {
    const i = nuevoId('ca');
    await crearInterfaz(escritor(), interfaz(i));
    const alta = await crearCota(escritor(), cotaAlta(i, 'alto'));
    if (!alta.ok) throw new Error('alta');
    const t = `fallo_cota_${alta.id}`;
    await core.exec(
      `CREATE TRIGGER ${t} BEFORE INSERT ON audit_log WHEN NEW.entidad = 'cota' AND NEW.entidad_id = '${alta.id}' AND NEW.accion = 'cota.editar' BEGIN SELECT RAISE(ABORT, 'caída'); END`,
    );
    await expect(
      editarCota(escritor(), Number(alta.id), 0, {
        ...cuerpoCota(cotaAlta(i, 'alto')),
        value: 1,
        checked_on: '2026-12-02',
      }),
    ).rejects.toThrow();
    await core.exec(`DROP TRIGGER ${t}`);
    expect(await fila('SELECT value, version FROM dimensions WHERE id = ?', Number(alta.id))).toEqual({
      value: 21.2,
      version: 0,
    });
  });

  test('una cota hereda la marca is_demo de su sujeto', async () => {
    const i = nuevoId('demo');
    await crearInterfaz(escritor(), interfaz(i));
    await run('UPDATE interfaces SET is_demo = 1 WHERE id = ?', i);
    const alta = await crearCota(escritor(), cotaAlta(i, 'ancho'));
    if (!alta.ok) throw new Error('alta');
    expect(await fila('SELECT is_demo FROM dimensions WHERE id = ?', Number(alta.id))).toEqual({ is_demo: 1 });
  });

  test('una cota de plataforma también se puede crear', async () => {
    const fam = nuevoId('f2');
    const plat = nuevoId('p2');
    await run("INSERT INTO platform_families (id, name, is_demo) VALUES (?, 'F', 1)", fam);
    await run(
      "INSERT INTO platforms (id, name, family_id, mechanisms, variants, status, is_demo) VALUES (?, 'P', ?, '[]', '[]', 'pending', 1)",
      plat,
      fam,
    );
    const r = await crearCota(escritor(), { ...cotaAlta(plat, 'peso'), subject_type: 'platform', unit: 'mm' });
    expect(r.ok).toBe(true);
  });
});

describe('UX de T3a: tipo canónico, historial con cotas, versión auditada y réplicas', () => {
  const cotaAlta = (sujeto: string, key: string): DatosCotaAlta => ({
    subject_type: 'interface',
    subject_id: sujeto,
    key,
    value: 21.2,
    value_min: null,
    value_max: null,
    unit: 'mm',
    status: 'verified',
    sources: ['https://ejemplo.test/norma'],
    confidence: 'high',
    checked_on: '2026-12-01',
    note: null,
  });
  test('«Rosca» y «rosca» no se duplican: se guarda con la grafía que ya existe', async () => {
    const a = nuevoId('tk');
    await crearInterfaz(escritor(), { ...interfaz(a), kind: 'Rosca-ux' });
    const b = nuevoId('tk');
    await crearInterfaz(escritor(), { ...interfaz(b), kind: 'rosca-ux' });
    expect(await fila('SELECT kind FROM interfaces WHERE id = ?', b)).toEqual({ kind: 'Rosca-ux' });
  });
  test('el historial de una interfaz incluye los cambios de sus cotas, y cambioDeVersion encuentra lo que se vio', async () => {
    const i = nuevoId('hc');
    await crearInterfaz(escritor(), interfaz(i));
    const alta = await crearCota(escritor(), cotaAlta(i, 'paso'));
    if (!alta.ok) throw new Error('alta');
    const h = await historial(core, 'interfaces', i);
    expect(h.filas.map((f) => [f.entidad, f.accion]).sort()).toEqual([
      ['cota', 'cota.crear'],
      ['interfaz', 'interfaz.crear'],
    ]);
    const c = await cambioDeVersion(core, 'cota', alta.id, 0);
    expect(JSON.parse(c?.despues_json ?? '{}')).toMatchObject({ key: 'paso', version: 0 });
    expect(await cambioDeVersion(core, 'cota', alta.id, 7)).toBeNull();
  });
  test('un duplicado devuelve la cota que ya existe para poder enlazarla', async () => {
    const i = nuevoId('hd');
    await crearInterfaz(escritor(), interfaz(i));
    const alta = await crearCota(escritor(), cotaAlta(i, 'paso'));
    if (!alta.ok) throw new Error('alta');
    expect(await crearCota(escritor(), cotaAlta(i, 'paso'))).toMatchObject({
      ok: false,
      motivo: 'duplicada',
      campo: 'key',
      existente: alta.id,
    });
  });
  test('las cotas de una réplica no se editan desde T3a (el servidor lo impide, no solo el formulario)', async () => {
    await core
      .prepare(
        `INSERT INTO dimensions (subject_type, subject_id, key, value, unit, status, sources, confidence, checked_on, is_demo, version)
         VALUES ('replica', 'rep-ux', 'largo', 300, 'mm', 'cited', '["https://ejemplo.test/x"]', 'low', '2026-12-01', 1, 0)`,
      )
      .run();
    const id = (await fila<{ id: number }>("SELECT id FROM dimensions WHERE subject_id = 'rep-ux'"))?.id ?? 0;
    const datos: DatosCota = {
      ...cuerpoDe(cotaAlta('x', 'largo')),
      status: 'cited',
      value: 301,
      checked_on: '2026-12-16',
    };
    expect(await editarCota(escritor(), id, 0, datos)).toMatchObject({ ok: false, motivo: 'estado' });
    expect(await marcarCotaPendiente(escritor(), id, 0, 'x')).toMatchObject({ ok: false, motivo: 'estado' });
  });
  const cuerpoDe = (d: DatosCotaAlta): DatosCota => {
    const { subject_type: _t, subject_id: _s, key: _k, ...resto } = d;
    return resto;
  };
});
