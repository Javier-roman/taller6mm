import { describe, expect, test } from 'vitest';
import manifiesto from '../../../catalogo/replicas-web-assets.json';
import { ReplicaWebAssetSchema, ReplicaWebAssetsManifestSchema } from './replica-web-assets.ts';

describe('catalogo/replicas-web-assets.json', () => {
  test('cumple el contrato: licencias, atribución, presupuestos e IoU de silueta', () => {
    const r = ReplicaWebAssetsManifestSchema.safeParse(manifiesto);
    expect(r.success ? [] : r.error.issues.map((i) => i.message)).toEqual([]);
  });

  test('ninguna réplica es publicable hasta la revisión humana de procedencia (docs/05 §5)', () => {
    for (const r of manifiesto.replicas) expect(r.publishable, r.slug).toBe(false);
  });
});

describe('ReplicaWebAssetSchema', () => {
  const base = manifiesto.replicas.find((r) => r.license_status === 'cc-by');

  test('hay una réplica CC BY para probar la puerta', () => {
    expect(base).toBeDefined();
  });

  test('rechaza CC BY sin atribución completa', () => {
    const malo = { ...base, atribucion: 'Modelo de licencia abierta' };
    expect(ReplicaWebAssetSchema.safeParse(malo).success).toBe(false);
  });

  test('rechaza un LOD0 por encima del presupuesto', () => {
    if (!base) return;
    const malo = { ...base, web: { ...base.web, lod0: { ...base.web.lod0, bytes: 2 * 1024 * 1024 } } };
    expect(ReplicaWebAssetSchema.safeParse(malo).success).toBe(false);
  });

  test('rechaza «no publicable» sin motivo y una T0 marcada como réplica exacta', () => {
    expect(ReplicaWebAssetSchema.safeParse({ ...base, motivo_no_publicable: null }).success).toBe(false);
    expect(ReplicaWebAssetSchema.safeParse({ ...base, es_replica_exacta: true }).success).toBe(false);
  });
});
