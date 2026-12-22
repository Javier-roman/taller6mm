import { describe, expect, test } from 'vitest';
import { makeSnapshot } from '../engine/testkit.ts';
import { CatalogSnapshotSchema } from './catalog-snapshot.ts';
import { parseOutgoingEmbedMessage } from './embed-message.ts';
import { validBuild } from './fixtures.ts';

const base = () =>
  makeSnapshot({
    platform: 'plat',
    replicas: [{ slug: 'r1' }],
    parts: [{ slug: 'p0' }],
    interfaces: [{ slug: 'i0' }, { slug: 'i1' }],
    slots: [{ owner: 'plat', key: 'muzzle', accepts: 'i0', replica: 'r1', url: 'https://f.example/s' }],
  });

describe('ampliaciones opcionales del contrato (B2)', () => {
  test('una ranura con ámbito de réplica es válida si la réplica existe y el dueño es la plataforma', () => {
    expect(CatalogSnapshotSchema.safeParse(base()).success).toBe(true);
    const mal = base();
    mal.slots = mal.slots.map((s) => ({ ...s, replicaSlug: 'otra' }));
    expect(CatalogSnapshotSchema.safeParse(mal).success).toBe(false);
  });

  test('las equivalencias son opcionales, direccionales y con interfaces del snapshot', () => {
    const fact = {
      isDemo: true,
      sourceKind: 'manual' as const,
      sources: ['https://f.example/e'],
      checkedOn: '2026-12-21',
      confidence: 'low' as const,
    };
    const ok = { ...base(), interfaceEquivalences: [{ slotInterface: 'i0', partInterface: 'i1', ...fact }] };
    expect(CatalogSnapshotSchema.safeParse(ok).success).toBe(true);
    const mismas = { ...base(), interfaceEquivalences: [{ slotInterface: 'i0', partInterface: 'i0', ...fact }] };
    expect(CatalogSnapshotSchema.safeParse(mismas).success).toBe(false);
    const rota = { ...base(), interfaceEquivalences: [{ slotInterface: 'i0', partInterface: 'zz', ...fact }] };
    expect(CatalogSnapshotSchema.safeParse(rota).success).toBe(false);
  });

  test('build-changed admite motivo, confianza, fuentes y versión del motor, y sigue aceptando el v1 original', () => {
    const tag = { origen: 'taller6mm-banco', v: 1, type: 'build-changed', build: validBuild, verdict: 'compatible' };
    const id = validBuild.nodes[0]?.id as string;
    expect(parseOutgoingEmbedMessage({ ...tag, nodeVerdicts: [{ nodeId: id, verdict: 'compatible' }] }).ok).toBe(true);
    const rico = {
      ...tag,
      engineVersion: '1.0.0',
      nodeVerdicts: [
        {
          nodeId: id,
          verdict: 'compatible',
          reason: 'Encaja.',
          confidence: 'medium',
          sources: ['https://f.example/x'],
        },
      ],
    };
    expect(parseOutgoingEmbedMessage(rico).ok).toBe(true);
  });

  test('el motivo del socio es texto plano acotado', () => {
    const id = validBuild.nodes[0]?.id as string;
    const msg = (reason: string) => ({
      origen: 'taller6mm-banco',
      v: 1,
      type: 'build-changed',
      build: validBuild,
      verdict: 'compatible',
      nodeVerdicts: [{ nodeId: id, verdict: 'compatible', reason }],
    });
    expect(parseOutgoingEmbedMessage(msg('<img src=x onerror=1>')).ok).toBe(false);
    expect(parseOutgoingEmbedMessage(msg('x'.repeat(301))).ok).toBe(false);
    expect(parseOutgoingEmbedMessage(msg('línea\nnueva')).ok).toBe(false);
  });
});
