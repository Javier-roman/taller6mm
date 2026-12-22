import { evaluate } from '@taller6mm/compat';
import { describe, expect, it } from 'vitest';
import { catalogoDemo, montajeDemo } from './demo';

const prueba = (slotKey: string, partSlug: string) => {
  const snap = catalogoDemo();
  const base = montajeDemo('base');
  const nodes = base.nodes.filter((n) => n.slotKey !== slotKey);
  const id = '01JFZ00000000000000000D999';
  const r = evaluate(snap, { ...base, nodes: [...nodes, { id, parentId: 'root', slotKey, partSlug }] });
  return r.nodes.find((n) => n.nodeId === id);
};

describe('catálogo de ejemplo del Banco', () => {
  it('cumple el contrato, está marcado como ejemplo y no usa fuentes reales', () => {
    const snap = catalogoDemo();
    expect(snap.parts.every((p) => p.isDemo) && snap.replicas.every((r) => r.isDemo)).toBe(true);
    const hechos = [...snap.slots, ...snap.mounts, ...snap.adapters, ...(snap.interfaceExclusions ?? [])];
    expect(hechos.every((h) => h.isDemo && h.sources.every((s) => new URL(s).hostname.endsWith('.example')))).toBe(
      true,
    );
  });

  it.each([
    ['optic', 'punto-rojo-tubular', 'compatible'],
    ['optic', 'reflex-abierto', 'compatible'],
    ['optic', 'mini-reflex', 'compatible_con_adaptador'],
    ['optic', 'visor-anillas-11', 'incompatible'],
    ['optic', 'prisma-compacto', 'desconocido'],
    ['foregrip', 'empunadura-angular-mlok', 'incompatible'],
    ['muzzle', 'silenciador-cw', 'compatible_con_adaptador'],
    ['stock', 'culata-fija', 'desconocido'],
  ])('el motor decide: %s + %s → %s', (slot, pieza, veredicto) => {
    const n = prueba(slot, pieza);
    expect(n?.verdict).toBe(veredicto);
  });

  it('el montaje de serie encaja entero', () => {
    const snap = catalogoDemo();
    expect(evaluate(snap, montajeDemo('montada')).verdict).toBe('compatible');
  });
});
