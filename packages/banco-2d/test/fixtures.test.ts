import { parseBuildTree, parseCatalogSnapshot } from '@taller6mm/compat';
import { describe, expect, it } from 'vitest';
import {
  buildAkBasica,
  buildM4Basica,
  buildM4Optica,
  snapshotAk,
  snapshotAkBody,
  snapshotM4,
  snapshotM4Body,
} from '../src/fixtures.ts';

describe('fixtures de ejemplo', () => {
  it('cumplen el contrato del Banco (no se desvían de B1)', () => {
    for (const s of [snapshotM4, snapshotAk]) expect(parseCatalogSnapshot(s).ok).toBe(true);
    for (const b of [buildM4Basica, buildM4Optica, buildAkBasica]) expect(parseBuildTree(b).ok).toBe(true);
  });

  it('son datos de ejemplo marcados is_demo', () => {
    for (const body of [snapshotM4Body, snapshotAkBody]) {
      expect(body.platform.isDemo).toBe(true);
      expect(body.parts.every((p) => p.isDemo)).toBe(true);
    }
  });
});
