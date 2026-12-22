// Integridad «lógica» (T3b): ningún extremo de una relación puede estar dado de baja. La función es la que reutilizará T3c.
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, test } from 'vitest';
import { comprobarExtremos, extremoVivo, todosVivos } from '../src/trastienda-integridad.ts';

const core = env.CORE;
const run = (sql: string, ...v: unknown[]) =>
  core
    .prepare(sql)
    .bind(...v)
    .run();
const vivo = async (f: { sql: string; valores: readonly unknown[] }) =>
  (
    await core
      .prepare(`SELECT ${f.sql} AS v`)
      .bind(...f.valores)
      .first<{ v: number }>()
  )?.v === 1;

beforeAll(async () => {
  await applyD1Migrations(core, env.CORE_MIGRATIONS);
  await run("INSERT INTO interfaces (id, name, status, is_demo) VALUES ('int-viva', 'Viva', 'pending', 1)");
  await run(
    "INSERT INTO interfaces (id, name, status, is_demo, deleted_at) VALUES ('int-baja', 'Muerta', 'pending', 1, '2026-12-01T00:00:00Z')",
  );
  await run("INSERT INTO platform_families (id, name, is_demo) VALUES ('fam-i', 'F', 1)");
  await run(
    "INSERT INTO platforms (id, name, family_id, mechanisms, variants, status, is_demo, deleted_at) VALUES ('pl-baja', 'P', 'fam-i', '[]', '[]', 'pending', 1, '2026-12-01T00:00:00Z')",
  );
  await run(
    "INSERT INTO platforms (id, name, family_id, mechanisms, variants, status, is_demo) VALUES ('pl-viva', 'P2', 'fam-i', '[]', '[]', 'pending', 1)",
  );
  await run(
    "INSERT INTO parts (id, name, kind, level, is_demo, deleted_at) VALUES ('pz-baja', 'Z', 'part', 'T0', 1, '2026-12-01T00:00:00Z')",
  );
});

describe('extremoVivo', () => {
  test('una interfaz, plataforma o pieza dada de baja, o que no existe, no es un extremo válido', async () => {
    expect(await vivo(extremoVivo('interface', 'int-viva'))).toBe(true);
    expect(await vivo(extremoVivo('interface', 'int-baja'))).toBe(false);
    expect(await vivo(extremoVivo('interface', 'no-existe'))).toBe(false);
    expect(await vivo(extremoVivo('platform', 'pl-viva'))).toBe(true);
    expect(await vivo(extremoVivo('platform', 'pl-baja'))).toBe(false);
    expect(await vivo(extremoVivo('part', 'pz-baja'))).toBe(false);
  });
  test('las familias y las marcas no tienen baja: solo se exige que existan', async () => {
    expect(await vivo(extremoVivo('platform_family', 'fam-i'))).toBe(true);
    expect(await vivo(extremoVivo('platform_family', 'otra'))).toBe(false);
  });
  test('un identificador con comillas es un valor enlazado, no SQL', async () => {
    expect(await vivo(extremoVivo('interface', "x' OR '1'='1"))).toBe(false);
  });
  test('todosVivos exige todos (y el vacío no bloquea)', async () => {
    expect(await vivo(todosVivos([extremoVivo('interface', 'int-viva'), extremoVivo('platform', 'pl-viva')]))).toBe(
      true,
    );
    expect(await vivo(todosVivos([extremoVivo('interface', 'int-viva'), extremoVivo('platform', 'pl-baja')]))).toBe(
      false,
    );
    expect(await vivo(todosVivos([]))).toBe(true);
  });
});

describe('comprobarExtremos', () => {
  test('da el primer extremo muerto con un mensaje de administrador', async () => {
    expect(await comprobarExtremos(core, [{ tipo: 'interface', id: 'int-viva' }])).toBeNull();
    const m = await comprobarExtremos(core, [
      { tipo: 'interface', id: 'int-viva' },
      { tipo: 'interface', id: 'int-baja' },
    ]);
    expect(m).toMatchObject({ tipo: 'interface', id: 'int-baja', motivo: 'de-baja', nombre: 'Muerta' });
    expect(m?.mensaje).toContain('dada de baja');
    expect(await comprobarExtremos(core, [{ tipo: 'platform', id: 'no-existe' }])).toMatchObject({
      motivo: 'no-existe',
    });
  });
});
