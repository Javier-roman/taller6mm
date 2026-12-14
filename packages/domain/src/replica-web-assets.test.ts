import { describe, expect, test } from 'vitest';
import manifiesto from '../../../catalogo/replicas-web-assets.json';
import { ReplicaWebAssetSchema, ReplicaWebAssetsManifestSchema } from './replica-web-assets.ts';

describe('catalogo/replicas-web-assets.json', () => {
  test('cumple el contrato: licencias, atribución, presupuestos e IoU de silueta', () => {
    const r = ReplicaWebAssetsManifestSchema.safeParse(manifiesto);
    expect(r.success ? [] : r.error.issues.map((i) => i.message)).toEqual([]);
  });

  test('ninguna réplica es pública hasta la revisión humana de procedencia (docs/05 §5): solo AKM, Carabina AR y 1911 están en «preview» (AK-105 y la pistola tipo Glock, «interno»)', () => {
    for (const r of manifiesto.replicas) {
      expect(r.publishable, r.slug).toBe(false);
      const interno = ['ak105-lamoot', 'glock-locarem'].includes(r.slug);
      expect(r.estado_publicacion, r.slug).toBe(interno ? 'interno' : 'preview');
      expect(r.revision_humana, r.slug).toBeNull();
    }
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

  test('«publico» exige publishable y la revisión humana de procedencia', () => {
    if (!base) return;
    const revision = { revisor: 'Javi', fecha: '2026-12-11', nota: 'Procedencia comprobada a mano.' };
    const sinRevision = { ...base, estado_publicacion: 'publico', publishable: true, motivo_no_publicable: null };
    expect(ReplicaWebAssetSchema.safeParse(sinRevision).success).toBe(false);
    const sinPublishable = { ...sinRevision, publishable: false, revision_humana: revision };
    expect(ReplicaWebAssetSchema.safeParse(sinPublishable).success).toBe(false);
    expect(ReplicaWebAssetSchema.safeParse({ ...sinRevision, revision_humana: revision }).success).toBe(true);
  });

  test('«preview» nunca es publishable y exige atribución exacta', () => {
    if (!base) return;
    expect(ReplicaWebAssetSchema.safeParse({ ...base, publishable: true, motivo_no_publicable: null }).success).toBe(
      false,
    );
    expect(ReplicaWebAssetSchema.safeParse({ ...base, atribucion: '' }).success).toBe(false);
  });

  test('una referencia de terceros se queda en «interno»', () => {
    if (!base) return;
    const malo = { ...base, license_status: 'third-party-reference' };
    expect(ReplicaWebAssetSchema.safeParse(malo).success).toBe(false);
  });
});
