// Batería de pruebas de la autenticación contra un almacén con las migraciones reales de `core` (SQLite de Node y D1 en workerd).
// Las contraseñas y el secreto se generan en el momento: nada fijo en el repo.
import { randomBytes } from 'node:crypto';
import type { AlmacenDatos, LimitadorRitmo, VeredictoRitmo } from '@taller6mm/platform';
import { beforeEach, describe, expect, test } from 'vitest';
import {
  cerrarSesion,
  crearOReiniciarAdmin,
  ErrorDeAdmin,
  hashIp,
  iniciarSesion,
  resolverSesion,
  revocarSesionesDe,
} from '../../src/index.ts';

const nuevaContrasena = () => `Tx-${randomBytes(18).toString('base64url')}`;
const HORA = 3_600_000;
const T0 = Date.UTC(2026, 11, 15, 10, 0, 0);

/** Limitador de ventana fija mínimo (el de producción vive en la plataforma y tiene sus propias pruebas). */
function limitador(limite: number): LimitadorRitmo {
  const usos = new Map<string, number>();
  return {
    comprobar(clave): VeredictoRitmo {
      const n = (usos.get(clave) ?? 0) + 1;
      usos.set(clave, n);
      return { permitido: n <= limite, restantes: Math.max(0, limite - n), reintentarEn: 60 };
    },
  };
}

export function bateriaAuth(nombre: string, crear: () => Promise<AlmacenDatos>): void {
  describe(`autenticación en ${nombre}`, () => {
    const secreto = randomBytes(32).toString('base64url');
    // Datos nuevos en cada prueba: el almacén de workerd se comparte entre pruebas y `audit_log` no se puede vaciar.
    let correo = '';
    let contrasena = '';
    let ctx = { ipAgrupada: '198.51.100.7', requestId: '' };
    let ctxScript = { ipAgrupada: null as string | null, requestId: '' };
    beforeEach(() => {
      const id = randomBytes(6).toString('hex');
      correo = `admin-${id}@ejemplo.test`;
      contrasena = nuevaContrasena();
      ctx = { ipAgrupada: '198.51.100.7', requestId: `req-${id}` };
      ctxScript = { ipAgrupada: null, requestId: `script-${id}` };
    });
    /** Filas de auditoría de ESTA prueba (por request_id), opcionalmente de una acción. */
    const auditoria = (db: AlmacenDatos, accion?: string) =>
      filas<Record<string, string | null>>(
        db,
        `SELECT * FROM audit_log WHERE request_id IN (?, ?)${accion ? ' AND accion = ?' : ''} ORDER BY id`,
        ...[ctx.requestId, ctxScript.requestId, ...(accion ? [accion] : [])],
      );

    async function preparar() {
      const db = await crear();
      await crearOReiniciarAdmin(db, secreto, { correo, contrasena }, ctxScript, T0);
      return db;
    }
    const filas = async <T>(db: AlmacenDatos, sql: string, ...b: unknown[]) =>
      (
        await db
          .prepare(sql)
          .bind(...b)
          .all<T>()
      ).results;

    test('alta del admin: crea la cuenta con hash scrypt, audita y no guarda la contraseña en ningún sitio', async () => {
      const db = await preparar();
      const [u] = await filas<{ role: string; password_hash: string }>(
        db,
        'SELECT role, password_hash FROM staff_users WHERE email = ?',
        correo,
      );
      expect(u?.role).toBe('admin');
      expect(u?.password_hash).toMatch(/^scrypt\$32768\$8\$3\$/);
      expect(u?.password_hash).not.toContain(contrasena);
      const [a] = await auditoria(db);
      expect(a).toMatchObject({ accion: 'admin.creado', actor_id: null, ip_hash: null });
      const volcado = JSON.stringify(await auditoria(db));
      expect(volcado).not.toContain(contrasena);
      expect(volcado).not.toContain(correo);
    });

    test('el alta rechaza correos inválidos y contraseñas que no cumplen la política', async () => {
      const db = await crear();
      const c = ctxScript;
      await expect(
        crearOReiniciarAdmin(db, secreto, { correo: 'no-es-correo', contrasena }, c, T0),
      ).rejects.toBeInstanceOf(ErrorDeAdmin);
      await expect(crearOReiniciarAdmin(db, secreto, { correo, contrasena: 'corta' }, c, T0)).rejects.toMatchObject({
        motivos: expect.arrayContaining([expect.stringContaining('al menos 12')]),
      });
      expect(await filas(db, 'SELECT id FROM staff_users WHERE email = ?', correo)).toEqual([]);
    });

    test('inicio de sesión correcto: sesión vigente, token solo como hash en la base y auditoría con ip_hash', async () => {
      const db = await preparar();
      const r = await iniciarSesion(
        { db, secreto },
        { correo: ` ${correo.toUpperCase()} `, contrasena },
        ctx,
        T0 + 1000,
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.usuario).toMatchObject({ email: correo, rol: 'admin' });
      const volcado = JSON.stringify(await filas(db, 'SELECT * FROM staff_sessions'));
      expect(volcado).not.toContain(r.token);
      const sesion = await resolverSesion(db, r.token, T0 + 2000);
      expect(sesion?.usuario.email).toBe(correo);
      const inicios = await auditoria(db, 'sesion.inicio');
      expect(inicios).toHaveLength(1);
      expect(inicios[0]?.['ip_hash']).toMatch(/^[0-9a-f]{32}$/);
      expect(JSON.stringify(await auditoria(db))).not.toContain('198.51.100.7');
    });

    test('la sal diaria: el mismo cliente tiene otro ip_hash al día siguiente', async () => {
      const hoy = await hashIp(secreto, '198.51.100.7', T0);
      const manana = await hashIp(secreto, '198.51.100.7', T0 + 24 * HORA);
      expect(hoy).not.toBe(manana);
      expect(await hashIp(secreto, '198.51.100.7', T0 + HORA)).toBe(hoy);
      expect(await hashIp(secreto, null, T0)).toBeNull();
    });

    test('respuesta uniforme: contraseña incorrecta y cuenta inexistente dan lo mismo, y se auditan sin la contraseña', async () => {
      const db = await preparar();
      const mala = nuevaContrasena();
      const a = await iniciarSesion({ db, secreto }, { correo, contrasena: mala }, ctx, T0);
      const b = await iniciarSesion({ db, secreto }, { correo: 'nadie@ejemplo.test', contrasena: mala }, ctx, T0);
      const c = await iniciarSesion({ db, secreto }, { correo: 'esto no es un correo', contrasena: mala }, ctx, T0);
      expect(a).toEqual({ ok: false, razon: 'credenciales' });
      expect(b).toEqual(a);
      expect(c).toEqual(a);
      const volcado = JSON.stringify(await auditoria(db, 'sesion.fallida'));
      expect(volcado).not.toContain(mala);
      expect(volcado).not.toContain('nadie@ejemplo.test');
      expect(volcado).toContain('desconocida');
    });

    test('bloqueo progresivo: tras 5 fallos ni la contraseña correcta entra hasta que pasa el bloqueo, que se duplica', async () => {
      const db = await preparar();
      const deps = { db, secreto };
      for (let i = 0; i < 5; i++) await iniciarSesion(deps, { correo, contrasena: nuevaContrasena() }, ctx, T0);
      const [u] = await filas<{ failed_logins: number; locked_until: string }>(
        db,
        'SELECT failed_logins, locked_until FROM staff_users WHERE email = ?',
        correo,
      );
      expect(u?.failed_logins).toBe(5);
      expect(u?.locked_until).toBe(new Date(T0 + 60_000).toISOString());
      // Durante el bloqueo: la correcta falla igual (y no cuenta como fallo nuevo).
      expect(await iniciarSesion(deps, { correo, contrasena }, ctx, T0 + 30_000)).toEqual({
        ok: false,
        razon: 'credenciales',
      });
      const [bloqueada] = await filas<{ failed_logins: number }>(
        db,
        'SELECT failed_logins FROM staff_users WHERE email = ?',
        correo,
      );
      expect(bloqueada?.failed_logins).toBe(5);
      // Otro fallo justo al acabar: 6 fallos = 2 minutos.
      await iniciarSesion(deps, { correo, contrasena: nuevaContrasena() }, ctx, T0 + 61_000);
      const [seis] = await filas<{ locked_until: string }>(
        db,
        'SELECT locked_until FROM staff_users WHERE email = ?',
        correo,
      );
      expect(seis?.locked_until).toBe(new Date(T0 + 61_000 + 120_000).toISOString());
      // Pasado el bloqueo, la correcta entra y reinicia el contador.
      const ok = await iniciarSesion(deps, { correo, contrasena }, ctx, T0 + 61_000 + 121_000);
      expect(ok.ok).toBe(true);
      expect(
        (
          await filas<{ failed_logins: number; locked_until: string | null }>(
            db,
            'SELECT failed_logins, locked_until FROM staff_users WHERE email = ?',
            correo,
          )
        )[0],
      ).toEqual({ failed_logins: 0, locked_until: null });
    });

    test('límite de ritmo: el exceso se rechaza sin mirar la contraseña y la auditoría del límite tiene tope', async () => {
      const db = await preparar();
      const deps = { db, secreto, limitador: limitador(3), limitadorAuditoria: limitador(1) };
      for (let i = 0; i < 3; i++) await iniciarSesion(deps, { correo, contrasena: nuevaContrasena() }, ctx, T0);
      for (let i = 0; i < 4; i++) {
        expect(await iniciarSesion(deps, { correo, contrasena }, ctx, T0)).toEqual({
          ok: false,
          razon: 'limite',
          reintentarEn: 60,
        });
      }
      // Cuatro rechazos, una sola fila: nadie infla `audit_log` (no se puede purgar) desde fuera.
      expect(await auditoria(db, 'sesion.limite')).toHaveLength(1);
      // Sin limitador de auditoría, el límite no escribe nada.
      const sin = { db, secreto, limitador: limitador(0) };
      await iniciarSesion(sin, { correo, contrasena }, ctx, T0);
      expect(await auditoria(db, 'sesion.limite')).toHaveLength(1);
    });

    test('el límite por correo es independiente y más holgado: una IP agotada no consume el cubo de la cuenta', async () => {
      const db = await preparar();
      const porCuenta = limitador(100);
      const deps = { db, secreto, limitador: limitador(2), limitadorCuenta: porCuenta };
      for (let i = 0; i < 2; i++) await iniciarSesion(deps, { correo, contrasena: nuevaContrasena() }, ctx, T0);
      const antes = await porCuenta.comprobar('sonda', T0); // el contador de la sonda no es el de la cuenta
      expect(antes.permitido).toBe(true);
      const r = await iniciarSesion(deps, { correo, contrasena }, ctx, T0);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.razon).toBe('limite');
    });

    test('intentos fallidos EN PARALELO: el contador no pierde fallos y el bloqueo llega (incremento atómico)', async () => {
      const db = await preparar();
      const deps = { db, secreto };
      await Promise.all(
        Array.from({ length: 9 }, () => iniciarSesion(deps, { correo, contrasena: nuevaContrasena() }, ctx, T0)),
      );
      const [u] = await filas<{ failed_logins: number; locked_until: string | null }>(
        db,
        'SELECT failed_logins, locked_until FROM staff_users WHERE email = ?',
        correo,
      );
      expect(u?.failed_logins).toBe(9);
      expect(u?.locked_until).not.toBeNull();
      expect(await resolverSesion(db, undefined, T0)).toBeNull();
      expect((await iniciarSesion(deps, { correo, contrasena }, ctx, T0 + 1000)).ok).toBe(false); // bloqueada
    });

    test('cerrar sesión revoca la cookie y audita', async () => {
      const db = await preparar();
      const r = await iniciarSesion({ db, secreto }, { correo, contrasena }, ctx, T0);
      if (!r.ok) throw new Error('debía entrar');
      const s = await resolverSesion(db, r.token, T0 + 1000);
      if (!s) throw new Error('debía haber sesión');
      await cerrarSesion(db, secreto, { sesionId: s.sesionId, usuarioId: s.usuario.id }, ctx, T0 + 2000);
      expect(await resolverSesion(db, r.token, T0 + 3000)).toBeNull();
      expect(await auditoria(db, 'sesion.cierre')).toHaveLength(1);
    });

    test('caducidad: absoluta a las 12 h e inactividad a las 2 h; tokens basura, nulos', async () => {
      const db = await preparar();
      const deps = { db, secreto };
      const a = await iniciarSesion(deps, { correo, contrasena }, ctx, T0);
      if (!a.ok) throw new Error('debía entrar');
      // Actividad cada hora: sigue viva hasta las 12 h exactas.
      for (let h = 1; h < 12; h++) expect(await resolverSesion(db, a.token, T0 + h * HORA)).not.toBeNull();
      expect(await resolverSesion(db, a.token, T0 + 12 * HORA)).toBeNull();
      const b = await iniciarSesion(deps, { correo, contrasena }, ctx, T0);
      if (!b.ok) throw new Error('debía entrar');
      expect(await resolverSesion(db, b.token, T0 + 2 * HORA + 1000)).toBeNull(); // inactiva
      expect(await resolverSesion(db, undefined, T0)).toBeNull();
      expect(await resolverSesion(db, 'corto', T0)).toBeNull();
      expect(await resolverSesion(db, 'x'.repeat(64), T0)).toBeNull();
    });

    test('reiniciar la contraseña cambia el hash, cierra todas las sesiones, quita el bloqueo y audita', async () => {
      const db = await preparar();
      const deps = { db, secreto };
      const r = await iniciarSesion(deps, { correo, contrasena }, ctx, T0);
      if (!r.ok) throw new Error('debía entrar');
      const nueva = nuevaContrasena();
      const res = await crearOReiniciarAdmin(db, secreto, { correo, contrasena: nueva }, ctxScript, T0 + 1000);
      expect(res.creado).toBe(false);
      expect(await resolverSesion(db, r.token, T0 + 2000)).toBeNull();
      expect((await iniciarSesion(deps, { correo, contrasena }, ctx, T0 + 3000)).ok).toBe(false);
      expect((await iniciarSesion(deps, { correo, contrasena: nueva }, ctx, T0 + 4000)).ok).toBe(true);
      expect(await filas(db, 'SELECT id FROM staff_users WHERE email = ?', correo)).toHaveLength(1);
      expect(await auditoria(db, 'admin.reiniciado')).toHaveLength(1);
    });

    test('revocar las sesiones de una cuenta sin tocar la contraseña', async () => {
      const db = await preparar();
      const r = await iniciarSesion({ db, secreto }, { correo, contrasena }, ctx, T0);
      if (!r.ok) throw new Error('debía entrar');
      expect(await revocarSesionesDe(db, secreto, correo, ctx, T0 + 1)).toBe(true);
      expect(await revocarSesionesDe(db, secreto, 'otra@ejemplo.test', ctx, T0 + 1)).toBe(false);
      expect(await resolverSesion(db, r.token, T0 + 2)).toBeNull();
      expect((await iniciarSesion({ db, secreto }, { correo, contrasena }, ctx, T0 + 3)).ok).toBe(true);
    });

    test('audit_log es de solo añadir también desde el código de la aplicación', async () => {
      const db = await preparar();
      await expect(db.prepare("UPDATE audit_log SET accion = 'x'").run()).rejects.toThrow(/solo se puede añadir/);
      await expect(db.prepare('DELETE FROM audit_log').run()).rejects.toThrow(/solo se puede añadir/);
    });
  });
}
