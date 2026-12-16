// La escritura del catálogo (servicio de @taller6mm/db) con la auditoría REAL de este paquete, sobre SQLite de Node con las
// migraciones de `core` y `busqueda`: la fila de `audit_log` lleva actor, ip_hash con sal diaria, request_id, antes y después, y un
// cambio rechazado por versión no deja fila. (La batería del servicio contra D1 y Node vive en packages/db/test.)
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { crearInterfaz, type Escritor, editarInterfaz } from '@taller6mm/db/trastienda-edicion';
import { BaseDeDatosNode, migrarCarpeta } from '@taller6mm/platform/node';
import { describe, expect, test } from 'vitest';
import { hashIp, sentenciaAuditoriaSi } from '../src/index.ts';

const migraciones = (b: string) => path.join(import.meta.dirname, '..', '..', 'db', 'migrations', b);
const secreto = randomBytes(32).toString('base64url');
const T = Date.UTC(2026, 11, 16, 10, 0, 0);

function montar() {
  const core = new BaseDeDatosNode();
  migrarCarpeta(core, migraciones('core'));
  const busqueda = new BaseDeDatosNode();
  migrarCarpeta(busqueda, migraciones('busqueda'));
  const contexto = { ipAgrupada: '198.51.100.9', requestId: `req-${randomBytes(4).toString('hex')}` };
  const e: Escritor = {
    core,
    busqueda,
    ahora: () => T,
    actorId: 'actor-1',
    auditar: (entrada) => sentenciaAuditoriaSi(core, entrada, contexto, secreto, T),
  };
  return { core, e, contexto };
}
const base = {
  id: 'rail-x',
  name: 'Raíl X',
  kind: 'raíl',
  description: null,
  status: 'pending' as const,
  source_url: null,
  source_checked_on: null,
  confidence: null,
  notes: null,
};

describe('auditoría real de la edición', () => {
  test('crear y editar: actor, ip_hash con sal diaria, request_id y antes/después', async () => {
    const { core, e, contexto } = montar();
    expect(await crearInterfaz(e, base)).toMatchObject({ ok: true });
    const { id: _i, ...cuerpo } = base;
    expect(await editarInterfaz(e, 'rail-x', 0, { ...cuerpo, name: 'Raíl X2' })).toMatchObject({
      ok: true,
      version: 1,
    });
    const filas = (
      await core
        .prepare(
          "SELECT accion, actor_id, ip_hash, request_id, antes_json, despues_json FROM audit_log WHERE entidad = 'interfaz' AND entidad_id = 'rail-x' ORDER BY id",
        )
        .all<Record<string, string | null>>()
    ).results;
    expect(filas.map((f) => f['accion'])).toEqual(['interfaz.crear', 'interfaz.editar']);
    const esperado = await hashIp(secreto, '198.51.100.9', T);
    for (const f of filas) {
      expect(f['actor_id']).toBe('actor-1');
      expect(f['ip_hash']).toBe(esperado);
      expect(f['ip_hash']).not.toContain('198.51');
      expect(f['request_id']).toBe(contexto.requestId);
    }
    expect(JSON.parse(filas[1]?.['antes_json'] ?? '{}')).toMatchObject({ name: 'Raíl X', version: 0 });
    expect(JSON.parse(filas[1]?.['despues_json'] ?? '{}')).toMatchObject({ name: 'Raíl X2', version: 1 });
  });

  test('una edición con la versión vieja no deja fila de auditoría', async () => {
    const { core, e } = montar();
    await crearInterfaz(e, base);
    const { id: _i, ...cuerpo } = base;
    await editarInterfaz(e, 'rail-x', 0, { ...cuerpo, name: 'A' });
    const r = await editarInterfaz(e, 'rail-x', 0, { ...cuerpo, name: 'B' });
    expect(r).toMatchObject({ ok: false, motivo: 'conflicto' });
    const n = await core
      .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE entidad_id = 'rail-x'")
      .first<{ n: number }>();
    expect(n?.n).toBe(2);
  });

  test('un dato que parece un secreto no entra en la auditoría ni en la base: la escritura entera falla', async () => {
    const { core, e } = montar();
    await expect(
      e.auditar({ actorId: 'a', accion: 'x', entidad: 'interfaz', entidadId: 'z', despues: { csrf: 'abc' } }),
    ).rejects.toThrow(/parece un secreto/);
    const n = await core.prepare('SELECT COUNT(*) AS n FROM interfaces').first<{ n: number }>();
    expect(n?.n).toBe(0);
  });
});
