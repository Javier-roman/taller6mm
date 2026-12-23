// Migración 0008 (ranuras, monturas, adaptadores y excepciones) y constructor de la instantánea del Banco (B1).
// Corre en workerd y en Node (vitest.node.config.ts): misma base, mismas reglas.
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { CatalogSnapshotSchema, VERDICTS } from '@taller6mm/compat';
import { beforeAll, describe, expect, test } from 'vitest';
import { construirSnapshot, sinJapones } from '../src/banco.ts';
import { OVERRIDE_VERDICTS } from '../src/core.ts';

const db = env.CORE;
const run = (sql: string, ...binds: unknown[]) =>
  db
    .prepare(sql)
    .bind(...binds)
    .run();
async function rejects(sql: string, ...binds: unknown[]): Promise<boolean> {
  try {
    await run(sql, ...binds);
    return false;
  } catch {
    return true;
  }
}

beforeAll(async () => {
  await applyD1Migrations(db, env.CORE_MIGRATIONS);
  await db.batch(env.CORE_SEED.map((s) => db.prepare(s)));
});

test('los nombres salen sin la aclaración en japonés, y lo demás no se toca', () => {
  for (const [ficha, pantalla] of [
    ['SOPMOD M4 (Next Generation, 次世代電動ガン)', 'SOPMOD M4 (Next Generation)'],
    ['AK Storm (AKストーム, Next Generation)', 'AK Storm (Next Generation)'],
    ['Glock 26 (グロック26)', 'Glock 26'],
    ['MTD (Marui Tactical Dot Sight)', 'MTD (Marui Tactical Dot Sight)'],
    ['タクティカルバイポッド', 'タクティカルバイポッド'],
  ] as const)
    expect(sinJapones(ficha)).toBe(pantalla);
});

const FUENTE = "'fabricante', '[\"https://fab.example/ficha\"]', '2026-12-20', 'medium', 1";
const COLS = 'source_kind, source_urls, source_checked_on, confidence, is_demo';

describe('0008_banco_compatibilidad', () => {
  test('crea las cuatro tablas y es aditiva', async () => {
    const t = await db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('slots','mounts','adapters','compat_overrides') ORDER BY name",
      )
      .all<{ name: string }>();
    expect(t.results.map((r) => r.name)).toEqual(['adapters', 'compat_overrides', 'mounts', 'slots']);
    // La semilla no atribuye ranuras a ninguna plataforma: las citadas son de una réplica o de una pieza.
    const n = await db.prepare('SELECT count(*) AS n FROM slots WHERE platform_id IS NOT NULL').first<number>('n');
    expect(n).toBe(0);
  });

  test('los veredictos de las excepciones son los del motor', () => {
    expect([...OVERRIDE_VERDICTS]).toEqual([...VERDICTS]);
  });

  test('una ranura sin fuente, sin fecha o con fuente no https se rechaza; con fuente entra', async () => {
    await run("INSERT INTO interfaces (id, name, status, is_demo) VALUES ('i-b1', 'I', 'pending', 1)");
    const base = (cols: string, vals: string) =>
      `INSERT INTO slots (id, platform_id, slot_key, accepts_interface_id, cardinality, required, ${cols}) VALUES ${vals}`;
    const v = (id: string, extra: string) => `('${id}', 'm4a1', 'rail.top', 'i-b1', 'many', 0, ${extra})`;
    expect(await rejects(base('is_demo', v('s0', '1')))).toBe(true); // sin columnas de fuente (NOT NULL)
    expect(await rejects(base(COLS, v('s1', "'fabricante', '[]', '2026-12-20', 'medium', 1")))).toBe(true); // sin URLs
    expect(
      await rejects(base(COLS, v('s2', "'fabricante', '[\"http://x.example\"]', '2026-12-20', 'medium', 1"))),
    ).toBe(true);
    expect(await rejects(base(COLS, v('s3', "'fabricante', '[\"https://x.example\"]', 'ayer', 'medium', 1")))).toBe(
      true,
    );
    expect(await rejects(base(COLS, v('s4', "'fabricante', 'no es json', '2026-12-20', 'medium', 1")))).toBe(true);
    expect(
      await rejects(base(COLS, v('s5', "'wikipedia', '[\"https://x.example\"]', '2026-12-20', 'medium', 1"))),
    ).toBe(true);
    expect(
      await rejects(base(COLS, v('s6', "'fabricante', '[\"https://x.example\"]', '2026-12-20', 'altísima', 1"))),
    ).toBe(true);
    expect(await rejects(base(COLS, v('ok1', FUENTE)))).toBe(false);
  });

  test('una ranura tiene exactamente un dueño, clave válida, posición completa y única', async () => {
    const ins = (id: string, owner: string, key: string, pos: string) =>
      `INSERT INTO slots (id, ${owner}, slot_key, accepts_interface_id, cardinality, required, ${pos ? 'position_x, position_y, ' : ''}${COLS}) VALUES ('${id}', ${key}, 'many', 0, ${pos ? `${pos}, ` : ''}${FUENTE})`;
    const dueno = (col: string, val: string) => `${col}, ${val}`;
    void dueno;
    expect(
      await rejects(
        `INSERT INTO slots (id, slot_key, accepts_interface_id, cardinality, required, ${COLS}) VALUES ('o0', 'x', 'i-b1', 'one', 0, ${FUENTE})`,
      ),
    ).toBe(true); // sin dueño
    expect(
      await rejects(
        `INSERT INTO slots (id, platform_id, part_id, slot_key, accepts_interface_id, cardinality, required, ${COLS}) VALUES ('o1', 'm4a1', 'x', 'x', 'i-b1', 'one', 0, ${FUENTE})`,
      ),
    ).toBe(true);
    expect(
      await rejects(
        `INSERT INTO slots (id, platform_id, slot_key, accepts_interface_id, cardinality, required, ${COLS}) VALUES ('o2', 'm4a1', 'Rail Top', 'i-b1', 'one', 0, ${FUENTE})`,
      ),
    ).toBe(true); // clave
    expect(
      await rejects(
        `INSERT INTO slots (id, platform_id, slot_key, accepts_interface_id, cardinality, required, position_x, ${COLS}) VALUES ('o3', 'm4a1', 'muzzle', 'i-b1', 'one', 0, 0.5, ${FUENTE})`,
      ),
    ).toBe(true); // x sin y
    expect(
      await rejects(
        `INSERT INTO slots (id, platform_id, slot_key, accepts_interface_id, cardinality, required, position_x, position_y, ${COLS}) VALUES ('o4', 'm4a1', 'muzzle', 'i-b1', 'one', 0, 1.5, 0.2, ${FUENTE})`,
      ),
    ).toBe(true); // fuera de 0-1
    expect(
      await rejects(
        `INSERT INTO slots (id, platform_id, slot_key, accepts_interface_id, cardinality, required, ${COLS}) VALUES ('o5', 'm4a1', 'rail.top', 'i-b1', 'many', 0, ${FUENTE})`,
      ),
    ).toBe(true); // duplicada (ok1)
    expect(
      await rejects(
        `INSERT INTO slots (id, platform_id, slot_key, accepts_interface_id, cardinality, required, ${COLS}) VALUES ('o6', 'no-existe', 'muzzle', 'i-b1', 'one', 0, ${FUENTE})`,
      ),
    ).toBe(true); // FK
    void ins;
    const r = await db.prepare("SELECT position_status FROM slots WHERE id = 'ok1'").first<string>('position_status');
    expect(r).toBe('ilustrativa');
  });

  test('montura: la huella desconocida es NULL + pending; conocida exige ≥ 1', async () => {
    await run("INSERT INTO parts (id, name, kind, is_demo) VALUES ('p-b1', 'p', 'accessory', 1)");
    const m = (id: string, fp: string, st: string) =>
      `INSERT INTO mounts (id, part_id, slot_class, required_interface_id, rail_footprint_slots, footprint_status, ${COLS}) VALUES ('${id}', 'p-b1', 'rail', 'i-b1', ${fp}, '${st}', ${FUENTE})`;
    expect(await rejects(m('m1', '5', 'pending'))).toBe(true); // valor inventado
    expect(await rejects(m('m2', 'NULL', 'cited'))).toBe(true); // citada sin valor
    expect(await rejects(m('m3', '0', 'cited'))).toBe(true);
    expect(await rejects(m('m4', 'NULL', 'pending'))).toBe(false);
    expect(await rejects(m('m5', '3', 'cited'))).toBe(true); // duplicada de m4 (misma pieza/clase/interfaz)
  });

  test('adaptador: de A a B distintas y con fuente', async () => {
    await run("INSERT INTO interfaces (id, name, status, is_demo) VALUES ('i-b2', 'I2', 'pending', 1)");
    const a = (id: string, from: string, to: string) =>
      `INSERT INTO adapters (id, from_interface_id, to_interface_id, part_id, ${COLS}) VALUES ('${id}', '${from}', '${to}', 'p-b1', ${FUENTE})`;
    expect(await rejects(a('a1', 'i-b1', 'i-b1'))).toBe(true);
    expect(await rejects(a('a2', 'i-b1', 'i-b2'))).toBe(false);
  });

  test('excepción: un solo sujeto, veredicto del motor y motivo no vacío', async () => {
    const o = (id: string, tgt: string, verdict: string, reason: string) =>
      `INSERT INTO compat_overrides (id, part_id, ${tgt.split('=')[0]}, verdict, reason, ${COLS}) VALUES ('${id}', 'p-b1', '${tgt.split('=')[1]}', '${verdict}', '${reason}', ${FUENTE})`;
    expect(await rejects(o('c1', 'target_platform_id=m4a1', 'incompatible', 'Roza el cañón'))).toBe(false);
    expect(await rejects(o('c2', 'target_platform_id=m4a1', 'quizá', 'x'))).toBe(true);
    expect(await rejects(o('c3', 'target_platform_id=m4a1', 'incompatible', '   '))).toBe(true);
    expect(
      await rejects(
        `INSERT INTO compat_overrides (id, part_id, verdict, reason, ${COLS}) VALUES ('c4', 'p-b1', 'incompatible', 'x', ${FUENTE})`,
      ),
    ).toBe(true); // sin sujeto
    expect(
      await rejects(
        `INSERT INTO compat_overrides (id, part_id, target_platform_id, target_part_id, verdict, reason, ${COLS}) VALUES ('c5', 'p-b1', 'm4a1', 'p-b1', 'incompatible', 'x', ${FUENTE})`,
      ),
    ).toBe(true); // dos sujetos
  });
});

describe('0010_banco_ranuras_replica', () => {
  test('dos réplicas de la misma plataforma pueden tener la misma ranura; la misma réplica, no', async () => {
    const r = (id: string, replica: string, extra = FUENTE) =>
      `INSERT INTO replica_slots (id, replica_id, slot_key, accepts_interface_id, cardinality, required, ${COLS}) SELECT '${id}', id, 'grip', 'i-b1', 'one', 0, ${extra} FROM replicas WHERE id = '${replica}'`;
    const reps = await db
      .prepare("SELECT id FROM replicas WHERE platform_id = 'm4a1' ORDER BY id LIMIT 2")
      .all<{ id: string }>();
    const [a, b] = reps.results.map((x) => x.id) as [string, string];
    expect(await rejects(r('rs1', a))).toBe(false);
    expect(await rejects(r('rs2', b))).toBe(false);
    expect(await rejects(r('rs3', a))).toBe(true);
    expect(await rejects(r('rs4', a, "'fabricante', '[]', '2026-12-20', 'medium', 1"))).toBe(true); // sin fuente
    await run("DELETE FROM replica_slots WHERE id IN ('rs1', 'rs2')");
  });

  test('una exclusión relaciona dos interfaces distintas, con fuente y sin repetirse', async () => {
    const e = (id: string, a: string, b: string, extra = FUENTE) =>
      `INSERT INTO interface_exclusions (id, slot_interface_id, part_interface_id, ${COLS}) VALUES ('${id}', '${a}', '${b}', ${extra})`;
    expect(await rejects(e('e1', 'i-b1', 'i-b1'))).toBe(true);
    expect(await rejects(e('e2', 'i-b1', 'i-b2', "'fabricante', '[]', '2026-12-20', 'medium', 1"))).toBe(true);
    expect(await rejects(e('e3', 'i-b1', 'i-b2'))).toBe(false);
    expect(await rejects(e('e4', 'i-b1', 'i-b2'))).toBe(true);
    await run("DELETE FROM interface_exclusions WHERE id = 'e3'");
  });
});

describe('construirSnapshot', () => {
  test('una plataforma desconocida da null', async () => {
    expect(await construirSnapshot(db, 'no-existe', 'local')).toBeNull();
  });

  test('el snapshot de la semilla cumple el contrato, es determinista y su epoch es estable', async () => {
    const a = await construirSnapshot(db, 'm4a1', 'local');
    const b = await construirSnapshot(db, 'm4a1', 'local');
    expect(a).not.toBeNull();
    const r = CatalogSnapshotSchema.safeParse(a);
    expect(r.success ? '' : JSON.stringify(r.error.issues.slice(0, 5))).toBe('');
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a?.catalogEpoch).toMatch(/^[0-9a-f]{16}$/);
    expect(a?.parts.length).toBeGreaterThan(0);
    expect(a?.parts.every((p) => p.fidelity && p.view2d && p.view3d)).toBe(true);
  });

  test('sin reglas sembradas no hay ranuras, monturas, adaptadores ni excepciones inventadas', async () => {
    const s = await construirSnapshot(db, 'akm', 'local');
    expect(s).not.toBeNull();
    // Solo las que insertaron los tests de arriba existen y son de m4a1/p-b1; en `akm` no hay ninguna de plataforma.
    expect(s?.slots.filter((x) => x.owner.type === 'platform')).toEqual([]);
  });

  test('las reglas con fuente aparecen y cambian el epoch; una dada de baja desaparece', async () => {
    const antes = await construirSnapshot(db, 'm4a1', 'local');
    await run(
      "INSERT INTO part_families (id, name, category_id, expected_level, applies_to_all, parameters, example_brands, status, is_demo) SELECT 'f-b1', 'f', id, 'T0', 1, '{}', '[]', 'pending', 1 FROM categories LIMIT 1",
    );
    await run("UPDATE parts SET part_family_id = 'f-b1' WHERE id = 'p-b1'");
    const durante = await construirSnapshot(db, 'm4a1', 'local');
    expect(durante?.parts.some((p) => p.slug === 'p-b1')).toBe(true);
    expect(durante?.slots.some((x) => x.slotKey === 'rail.top' && x.owner.slug === 'm4a1')).toBe(true);
    expect(durante?.mounts.some((m) => m.partSlug === 'p-b1' && m.railFootprintSlots === null)).toBe(true);
    expect(durante?.adapters).toHaveLength((antes?.adapters.length ?? 0) + 1);
    expect(durante?.overrides).toHaveLength(1);
    expect(CatalogSnapshotSchema.safeParse(durante).success).toBe(true);
    expect(durante?.catalogEpoch).not.toBe(antes?.catalogEpoch);
    await run("UPDATE slots SET deleted_at = '2026-12-21T00:00:00Z' WHERE id = 'ok1'");
    const despues = await construirSnapshot(db, 'm4a1', 'local');
    expect(despues?.slots.some((x) => x.owner.slug === 'm4a1' && x.replicaSlug === undefined)).toBe(false);
  });

  test('un activo sin binario o con licencia CC sin atribución no cuenta como vista', async () => {
    const ins = (id: string, view: string, attr: string, r2: string) =>
      run(
        `INSERT INTO assets (id, part_id, view, level, license_status, publication_state, attribution, r2_key, sha256, is_demo) VALUES ('${id}', 'p-b1', '${view}', 'T2', 'cc-by', 'preview', ${attr}, ${r2}, 'abc', 1)`,
      );
    await ins('as-sin-bin', '2d', "'Autor'", 'NULL'); // sin binario
    await ins('as-sin-attr', '3d', 'NULL', "'k/x.glb'"); // CC sin atribución
    const s = await construirSnapshot(db, 'm4a1', 'local');
    const p = s?.parts.find((x) => x.slug === 'p-b1');
    expect(p?.view2d).toEqual({ kind: 'esquematica', level: 'T0' });
    expect(p?.view3d).toEqual({ kind: 'ninguna' });
  });

  test('en producción un 3D de preview no cuenta; fuera de producción sí', async () => {
    await run(
      "INSERT INTO assets (id, part_id, view, level, license_status, publication_state, attribution, derivation, r2_key, sha256, is_demo) VALUES ('as-b1', 'p-b1', '3d', 'T2', 'cc-by', 'preview', 'Autor, CC BY 4.0', 'Escalado', 'k/as-b1.glb', 'abc123', 1)",
    );
    const local = await construirSnapshot(db, 'm4a1', 'local');
    const prod = await construirSnapshot(db, 'm4a1', 'production');
    expect(local?.parts.find((p) => p.slug === 'p-b1')?.view3d).toEqual({
      kind: 'preview',
      level: 'T2',
      license: 'cc-by',
      attribution: 'Autor, CC BY 4.0',
      derivation: 'Escalado',
    });
    expect(prod?.parts.find((p) => p.slug === 'p-b1')?.view3d).toEqual({ kind: 'ninguna' });
    expect(CatalogSnapshotSchema.safeParse(local).success).toBe(true);
  });

  test('una réplica retirada de las fichas (modelo «interno») tampoco se ofrece en el Banco; una sin modelo, sí', async () => {
    const plataformaDe = async (id: string) =>
      (await env.CORE.prepare('SELECT platform_id AS p FROM replicas WHERE id = ?').bind(id).first<{ p: string }>())
        ?.p ?? '';
    for (const retirada of ['ak105-lamoot', 'glock-locarem']) {
      const plataforma = await plataformaDe(retirada);
      expect(plataforma, retirada).not.toBe('');
      const snap = await construirSnapshot(env.CORE, plataforma, 'local');
      expect(snap?.replicas.map((r) => r.slug)).not.toContain(retirada);
    }
    const akm = await construirSnapshot(env.CORE, await plataformaDe('akm-lamoot'), 'local');
    expect(akm?.replicas.map((r) => r.slug)).toContain('akm-lamoot');
    const sinModelo = await env.CORE.prepare(
      'SELECT id, platform_id AS p FROM replicas r WHERE NOT EXISTS (SELECT 1 FROM assets a WHERE a.replica_id = r.id) LIMIT 1',
    ).first<{ id: string; p: string }>();
    if (sinModelo) {
      const snap = await construirSnapshot(env.CORE, sinModelo.p, 'local');
      expect(snap?.replicas.map((r) => r.slug)).toContain(sinModelo.id);
    }
  });

  test('en producción no salen reglas de ejemplo ni réplicas sin modelo publicado', async () => {
    const local = await construirSnapshot(db, 'm4a1', 'local');
    const prod = await construirSnapshot(db, 'm4a1', 'production');
    expect(local?.replicas.length).toBeGreaterThan(0);
    expect(prod?.replicas).toEqual([]); // la semilla no trae modelos publicados
    expect(prod?.mounts).toEqual([]);
    expect(prod?.overrides).toEqual([]);
    expect(prod?.slots).toEqual([]);
    expect(prod?.interfaceExclusions).toBeUndefined();
  });

  test('una regla que no cumple el contrato se omite sin tumbar el snapshot', async () => {
    await run(
      `INSERT INTO adapters (id, from_interface_id, to_interface_id, part_id, ${COLS}) VALUES ('a-mal', 'i-b2', 'i-b1', 'p-b1', 'fabricante', '["https://ok.example/a","http://sucia.example"]', '2026-12-20', 'low', 1)`,
    );
    const warn = console.warn;
    console.warn = () => {};
    try {
      const s = await construirSnapshot(db, 'm4a1', 'local');
      expect(CatalogSnapshotSchema.safeParse(s).success).toBe(true);
      expect(s?.adapters.some((a) => a.fromInterface === 'i-b2' && a.toInterface === 'i-b1')).toBe(false);
      expect(s?.adapters.some((a) => a.fromInterface === 'i-b1')).toBe(true);
    } finally {
      console.warn = warn;
    }
  });
});
