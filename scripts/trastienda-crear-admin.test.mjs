// Tests del script de alta del administrador (sin red). Credenciales generadas en el momento. Ejecuta: node --test "scripts/*.test.mjs"
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { migrarCarpeta } from '../packages/platform/src/node/migraciones.ts';
import { BaseDeDatosNode } from '../packages/platform/src/node/sqlite.ts';
import { root } from './run.mjs';
import { ejecutar } from './trastienda-crear-admin.mjs';

const correo = `admin-${randomBytes(4).toString('hex')}@ejemplo.test`;
const contrasena = `Tx-${randomBytes(18).toString('base64url')}`;
let datos;

before(() => {
  datos = mkdtempSync(path.join(tmpdir(), 'trastienda-admin-'));
  const bd = new BaseDeDatosNode(path.join(datos, 'core.sqlite'));
  migrarCarpeta(bd, path.join(root, 'packages', 'db', 'migrations', 'core'));
  bd.close();
});
after(() => rmSync(datos, { recursive: true, force: true }));

const filas = (sql) => {
  const bd = new BaseDeDatosNode(path.join(datos, 'core.sqlite'));
  try {
    return bd.consultar(sql);
  } finally {
    bd.close();
  }
};

describe('trastienda:crear-admin', () => {
  test('crea la cuenta, la reinicia y no imprime ni guarda en claro el correo ni la contraseña', async () => {
    const salidas = [];
    const env = { TRASTIENDA_ADMIN_EMAIL: correo, TRASTIENDA_ADMIN_PASSWORD: contrasena };
    assert.equal(await ejecutar({ datos, env, salida: (m) => salidas.push(m) }), 0);
    assert.equal(await ejecutar({ datos, env, salida: (m) => salidas.push(m) }), 0);
    assert.deepEqual(salidas, [
      'Administrador creado.',
      'Contraseña del administrador reiniciada y sesiones cerradas.',
    ]);
    assert.ok(!salidas.join('\n').includes(contrasena) && !salidas.join('\n').includes(correo));
    const [u, ...otros] = filas('SELECT email, role, password_hash FROM staff_users');
    assert.equal(otros.length, 0);
    assert.equal(u.role, 'admin');
    assert.match(u.password_hash, /^scrypt\$/);
    assert.ok(!u.password_hash.includes(contrasena));
    const auditoria = JSON.stringify(filas('SELECT * FROM audit_log'));
    assert.ok(!auditoria.includes(contrasena) && !auditoria.includes(correo));
    assert.deepEqual(
      filas('SELECT accion FROM audit_log ORDER BY id').map((f) => f.accion),
      ['admin.creado', 'admin.reiniciado'],
    );
  });

  test('rechaza una contraseña floja o un correo roto con un error claro, sin tocar la base', async () => {
    await assert.rejects(
      ejecutar({
        datos,
        env: { TRASTIENDA_ADMIN_EMAIL: 'otro@ejemplo.test', TRASTIENDA_ADMIN_PASSWORD: 'password1234' },
      }),
      /no cumple la política/,
    );
    await assert.rejects(
      ejecutar({ datos, env: { TRASTIENDA_ADMIN_EMAIL: 'roto', TRASTIENDA_ADMIN_PASSWORD: contrasena } }),
      /correo no es válido/,
    );
    assert.equal(filas('SELECT id FROM staff_users').length, 1);
  });

  test('sin consola interactiva ni variables, falla en vez de usar un valor por defecto', async () => {
    await assert.rejects(
      ejecutar({ datos, env: {}, preguntarFn: () => Promise.reject(new Error('sin consola')) }),
      /sin consola/,
    );
  });

  test('--revocar-sesiones cierra las sesiones de la cuenta y avisa si no existe', async () => {
    assert.equal(
      await ejecutar({ datos, revocar: true, env: { TRASTIENDA_ADMIN_EMAIL: correo }, salida: () => {} }),
      0,
    );
    assert.equal(
      await ejecutar({ datos, revocar: true, env: { TRASTIENDA_ADMIN_EMAIL: 'nadie@ejemplo.test' }, salida: () => {} }),
      1,
    );
  });

  test('como proceso: el código de salida es 0, la salida no contiene los secretos y la línea de comandos no los lleva', () => {
    const r = spawnSync(
      process.execPath,
      [path.join(root, 'scripts', 'trastienda-crear-admin.mjs'), '--datos', datos],
      {
        env: { ...process.env, TRASTIENDA_ADMIN_EMAIL: correo, TRASTIENDA_ADMIN_PASSWORD: contrasena },
        encoding: 'utf8',
      },
    );
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!(r.stdout + r.stderr).includes(contrasena) && !(r.stdout + r.stderr).includes(correo));
  });

  test('el código del script no escribe credenciales en ficheros ni las imprime', () => {
    const codigo = readFileSync(path.join(root, 'scripts', 'trastienda-crear-admin.mjs'), 'utf8');
    assert.doesNotMatch(codigo, /writeFile|appendFile|createWriteStream/);
    assert.doesNotMatch(codigo, /(?:log|error|write)\([^)]*(?:contrasena|correo)\b/);
  });
});
