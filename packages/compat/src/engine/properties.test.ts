// Propiedades del motor (docs/03 §5.3, docs/08 §2): se generan catálogos y builds al azar, con datos que faltan, normas sin
// fuente y cotas pendientes, y se comprueban las invariantes que, si fallan, hacen que el Banco mienta.
import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import type { BuildTree } from '../contract/build-tree.ts';
import { type Verdict, verdictSeverity } from '../verdict.ts';
import { evaluate } from './evaluate.ts';
import { makeBuild, makeSnapshot, type TNode, type TSpec } from './testkit.ts';

const conf = fc.constantFrom('high' as const, 'medium' as const, 'low' as const);
const SRC = 'https://norma.example/x';
const OWNERS = ['plat', 'p0', 'p1', 'p2', 'p3', 'p4'] as const;
const KEYS = ['muzzle', 'rail.top', 'grip'] as const;
const CLASSES = ['muzzle', 'rail', 'grip'] as const;
const IFACES = ['i0', 'i1', 'i2', 'i3'] as const;
const PARTS = ['p0', 'p1', 'p2', 'p3', 'p4'] as const;
const VERDICTS5 = [
  'compatible',
  'compatible_con_adaptador',
  'requiere_modificacion',
  'incompatible',
  'desconocido',
] as const;

const opt = <T>(a: fc.Arbitrary<T>) => fc.option(a, { nil: null });
const iface = fc.constantFrom(...IFACES);

const specArb: fc.Arbitrary<TSpec> = fc
  .record({
    interfaces: fc.tuple(
      ...IFACES.map((slug) =>
        fc.record({
          kind: fc.constantFrom('rosca', 'raíl', null),
          src: opt(fc.record({ url: fc.constant(SRC), conf })),
        }),
      ),
    ),
    slots: fc.array(opt(fc.record({ accepts: iface, card: fc.constantFrom('one' as const, 'many' as const), conf })), {
      minLength: OWNERS.length * KEYS.length,
      maxLength: OWNERS.length * KEYS.length,
    }),
    mounts: fc.array(opt(fc.record({ requires: iface, footprint: opt(fc.integer({ min: 1, max: 3 })), conf })), {
      minLength: PARTS.length * CLASSES.length,
      maxLength: PARTS.length * CLASSES.length,
    }),
    adapters: fc.array(fc.record({ part: fc.constantFrom(...PARTS), from: iface, to: iface, conf }), { maxLength: 4 }),
    overrides: fc.array(
      opt(
        fc.record({
          verdict: fc.constantFrom(...VERDICTS5),
          conf,
          slotKey: opt(fc.constantFrom(...KEYS)),
        }),
      ),
      { minLength: PARTS.length, maxLength: PARTS.length },
    ),
    partDims: fc.array(
      opt(
        fc.record({ min: fc.integer({ min: 0, max: 5 }), span: fc.integer({ min: 0, max: 5 }), pending: fc.boolean() }),
      ),
      { minLength: PARTS.length, maxLength: PARTS.length },
    ),
    hostDim: opt(fc.record({ value: fc.integer({ min: 0, max: 10 }), pending: fc.boolean() })),
    equivalences: fc.array(fc.record({ slotInterface: iface, partInterface: iface, conf }), { maxLength: 2 }),
  })
  .map((r): TSpec => {
    const slots: NonNullable<TSpec['slots']> = [];
    r.slots.forEach((s, i) => {
      if (s) {
        slots.push({
          owner: OWNERS[Math.floor(i / KEYS.length)] as string,
          key: KEYS[i % KEYS.length] as string,
          accepts: s.accepts,
          card: s.card,
          conf: s.conf,
          url: SRC,
        });
      }
    });
    const mounts: NonNullable<TSpec['mounts']> = [];
    r.mounts.forEach((m, i) => {
      if (m)
        mounts.push({
          part: PARTS[Math.floor(i / CLASSES.length)] as string,
          cls: CLASSES[i % CLASSES.length] as string,
          requires: m.requires,
          footprint: m.footprint,
          conf: m.conf,
          url: SRC,
        });
    });
    const overrides: NonNullable<TSpec['overrides']> = [];
    r.overrides.forEach((o, i) => {
      if (o)
        overrides.push({
          part: PARTS[i] as string,
          target: 'replica',
          slug: 'r1',
          slotKey: o.slotKey,
          verdict: o.verdict,
          reason: 'Dice la ficha.',
          conf: o.conf,
          url: SRC,
        });
    });
    const dimensions: NonNullable<TSpec['dimensions']> = [];
    r.partDims.forEach((d, i) => {
      if (d)
        dimensions.push({
          type: 'part',
          slug: PARTS[i] as string,
          key: 'fits.d',
          min: d.min,
          max: d.min + d.span,
          pending: d.pending,
          url: SRC,
        });
    });
    if (r.hostDim) {
      dimensions.push({
        type: 'replica',
        slug: 'r1',
        key: 'd',
        value: r.hostDim.value,
        pending: r.hostDim.pending,
        url: SRC,
      });
      // Los hosts que son piezas también pueden tener la cota.
      for (const p of PARTS)
        dimensions.push({
          type: 'part',
          slug: p,
          key: 'd',
          value: r.hostDim.value,
          pending: r.hostDim.pending,
          url: SRC,
        });
    }
    return {
      platform: 'plat',
      replicas: [{ slug: 'r1' }],
      parts: PARTS.map((slug) => ({ slug })),
      interfaces: IFACES.map((slug, i) => {
        const x = r.interfaces[i];
        return { slug, kind: x?.kind ?? null, src: x?.src ?? null };
      }),
      slots,
      mounts,
      adapters: r.adapters.filter((a) => a.from !== a.to).map((a) => ({ ...a, url: SRC })),
      overrides,
      dimensions,
      equivalences: r.equivalences.filter((e) => e.slotInterface !== e.partInterface).map((e) => ({ ...e, url: SRC })),
    };
  });

const nodesArb: fc.Arbitrary<TNode[]> = fc
  .array(
    fc.record({
      seed: fc.nat(1000),
      slot: fc.constantFrom(...KEYS),
      part: fc.constantFrom(...PARTS),
      idx: opt(fc.integer({ min: 0, max: 6 })),
    }),
    { maxLength: 7 },
  )
  .map((raw) =>
    raw.map((r, i): TNode => {
      const pick = r.seed % (i + 1);
      return {
        n: i + 1,
        parent: pick === 0 ? 'root' : pick,
        slot: r.slot,
        part: r.part,
        ...(r.idx !== null ? { idx: r.idx } : {}),
      };
    }),
  );

const caseArb = fc.record({ spec: specArb, nodes: nodesArb });
const build = (nodes: TNode[]): BuildTree => makeBuild(nodes, { platform: 'plat', replica: 'r1' });
const verdicts = (r: ReturnType<typeof evaluate>): Record<string, Verdict> =>
  Object.fromEntries(r.nodes.map((n) => [n.nodeId, n.verdict]));

const RUNS = { numRuns: 300 };

describe('propiedades del motor', () => {
  test('determinismo: dos evaluaciones del mismo build dan el mismo informe', () => {
    fc.assert(
      fc.property(caseArb, ({ spec, nodes }) => {
        const snap = makeSnapshot(spec);
        const a = evaluate(snap, build(nodes));
        const b = evaluate(snap, build(nodes));
        expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      }),
      RUNS,
    );
  });

  test('la ida y vuelta de serialización conserva el informe entero', () => {
    fc.assert(
      fc.property(caseArb, ({ spec, nodes }) => {
        const snap = makeSnapshot(spec);
        const b = build(nodes);
        const direct = evaluate(snap, b);
        const trip = evaluate(JSON.parse(JSON.stringify(snap)), JSON.parse(JSON.stringify(b)));
        expect(trip).toEqual(direct);
        // El informe también es serializable sin pérdidas.
        expect(JSON.parse(JSON.stringify(direct))).toEqual(direct);
      }),
      RUNS,
    );
  });

  test('el orden de inserción no cambia el veredicto de ningún nodo', () => {
    fc.assert(
      fc.property(caseArb, fc.infiniteStream(fc.nat(1000)), ({ spec, nodes }, rnd) => {
        const snap = makeSnapshot(spec);
        const b = build(nodes);
        const it = rnd[Symbol.iterator]();
        // Reordenación aleatoria con el padre siempre antes que el hijo (si no, el contrato rechaza el build).
        const pending = [...b.nodes];
        const placed = new Set<string>(['root']);
        const out: typeof b.nodes = [];
        while (pending.length > 0) {
          const ready = pending.filter((n) => placed.has(n.parentId));
          const next = ready[(it.next().value as number) % ready.length] as (typeof pending)[number];
          pending.splice(pending.indexOf(next), 1);
          placed.add(next.id);
          out.push(next);
        }
        expect(verdicts(evaluate(snap, { ...b, nodes: out }))).toEqual(verdicts(evaluate(snap, b)));
        // El motor tampoco depende del orden de las listas del catálogo.
        const shuffled = { ...snap, slots: [...snap.slots].reverse(), mounts: [...snap.mounts].reverse() };
        expect(verdicts(evaluate(shuffled, b))).toEqual(verdicts(evaluate(snap, b)));
      }),
      RUNS,
    );
  });

  test('quitar una pieza (y su rama) no empeora ningún otro nodo', () => {
    fc.assert(
      fc.property(caseArb, fc.nat(100), ({ spec, nodes }, pick) => {
        if (nodes.length === 0) return;
        const snap = makeSnapshot(spec);
        const victim = nodes[pick % nodes.length] as TNode;
        const gone = new Set<number>([victim.n]);
        for (const n of nodes) if (typeof n.parent === 'number' && gone.has(n.parent)) gone.add(n.n);
        const before = verdicts(evaluate(snap, build(nodes)));
        const kept = nodes.filter((n) => !gone.has(n.n));
        const after = verdicts(evaluate(snap, build(kept)));
        for (const n of kept) {
          const id = makeBuild([n]).nodes[0]?.id as string;
          expect(verdictSeverity(after[id] as Verdict), `nodo ${n.n}`).toBeLessThanOrEqual(
            verdictSeverity(before[id] as Verdict),
          );
        }
      }),
      RUNS,
    );
  });

  test('«compatible» nunca sale si falta un dato en la cadena (oráculo independiente)', () => {
    fc.assert(
      fc.property(caseArb, ({ spec, nodes }) => {
        const snap = makeSnapshot(spec);
        const b = build(nodes);
        const rep = evaluate(snap, b);
        const byId = new Map(b.nodes.map((n) => [n.id, n]));
        for (const r of rep.nodes) {
          if (r.verdict !== 'compatible') continue;
          const node = byId.get(r.nodeId) as (typeof b.nodes)[number];
          const parent = node.parentId === 'root' ? null : byId.get(node.parentId);
          const hostOwner = parent ? parent.partSlug : 'plat';
          // 1. Hay una cadena positiva con fuente: o una excepción «compatible» que aplica, o ranura + montaje.
          const override = snap.overrides.find(
            (o) =>
              o.partSlug === node.partSlug &&
              o.verdict === 'compatible' &&
              o.sources.length > 0 &&
              (o.slotKey === null || o.slotKey === node.slotKey) &&
              (parent ? false : o.target.slug === 'r1'),
          );
          const slotRows = snap.slots.filter((s) => s.owner.slug === hostOwner && s.slotKey === node.slotKey);
          const mountRows = snap.mounts.filter(
            (m) =>
              m.partSlug === node.partSlug &&
              (node.slotKey === m.slotClass || node.slotKey.startsWith(`${m.slotClass}.`)),
          );
          const chain = slotRows.some((s) =>
            mountRows.some(
              (m) =>
                s.sources.length > 0 &&
                m.sources.length > 0 &&
                (s.acceptsInterface === m.requiresInterface ||
                  (snap.interfaceEquivalences ?? []).some(
                    (e) => e.slotInterface === s.acceptsInterface && e.partInterface === m.requiresInterface,
                  )),
            ),
          );
          expect(Boolean(override) || chain, `${r.nodeId} sin cadena positiva`).toBe(true);
          // 2. Si la pieza exige una cota, la del anfitrión existe, no está pendiente y la pieza la tiene citada.
          const reqs = snap.dimensions.filter((d) => d.subjectSlug === node.partSlug && d.key.startsWith('fits.'));
          for (const req of reqs) {
            expect(req.status, 'cota de la pieza pendiente').not.toBe('pending');
            const host = snap.dimensions.filter(
              (d) =>
                d.key === req.key.slice(5) &&
                (parent ? d.subjectType === 'part' && d.subjectSlug === hostOwner : d.subjectType === 'replica'),
            );
            expect(host.length, 'falta la cota del anfitrión').toBe(1);
            expect(host[0]?.status).not.toBe('pending');
          }
          // 3. Con hermanos en un raíl, todos tienen posición y huella conocidas.
          const siblings = b.nodes.filter((n) => n.parentId === node.parentId && n.slotKey === node.slotKey);
          if (siblings.length > 1 && (node.slotKey === 'rail' || node.slotKey.startsWith('rail.'))) {
            for (const s of siblings) {
              expect(s.placement?.railSlotIndex, 'falta posición').not.toBeUndefined();
              const fp = snap.mounts
                .filter(
                  (m) =>
                    m.partSlug === s.partSlug && (s.slotKey === m.slotClass || s.slotKey.startsWith(`${m.slotClass}.`)),
                )
                .map((m) => m.railFootprintSlots);
              expect(fp.length > 0 && fp.every((x) => x !== null), 'falta huella').toBe(true);
            }
          }
        }
      }),
      { numRuns: 1000 },
    );
  });

  test('cada veredicto lleva su fuente y su confianza; solo «desconocido» puede ir sin ellas', () => {
    fc.assert(
      fc.property(caseArb, ({ spec, nodes }) => {
        const rep = evaluate(makeSnapshot(spec), build(nodes));
        for (const r of rep.nodes) {
          expect(r.reason.length).toBeGreaterThan(0);
          expect(r.reason).not.toMatch(/[<>]/);
          if (r.verdict === 'desconocido') {
            expect(r.source).toBeNull();
            expect(r.confidence).toBeNull();
          } else {
            expect(r.source?.sources.length, `${r.verdict} sin fuente`).toBeGreaterThan(0);
            expect(r.confidence).not.toBeNull();
          }
          if (r.verdict === 'compatible_con_adaptador') {
            expect(r.adapters.length).toBeGreaterThan(0);
            for (const a of r.adapters) {
              expect(a.parts.length).toBeLessThanOrEqual(2);
              expect(a.source.sources.length).toBeGreaterThan(0);
            }
          }
          // Confianza = mínimo de los hechos usados.
          if (r.evidence.length > 0 && r.verdict !== 'desconocido') {
            const order = { low: 0, medium: 1, high: 2 } as const;
            const min = Math.min(...r.evidence.map((e) => order[e.confidence]));
            expect(order[r.confidence ?? 'low']).toBe(min);
          }
        }
      }),
      RUNS,
    );
  });

  test('quitar un hecho usado de una cadena «compatible» deja de dar «compatible»', () => {
    fc.assert(
      fc.property(caseArb, ({ spec, nodes }) => {
        const snap = makeSnapshot(spec);
        const b = build(nodes);
        const rep = evaluate(snap, b);
        for (const r of rep.nodes) {
          if (r.verdict !== 'compatible') continue;
          const ownRules = r.rules.length === 1 && r.rules[0] === 'interfaz';
          if (!ownRules) continue;
          for (const ev of r.evidence) {
            if (ev.fact !== 'slot' && ev.fact !== 'mount') continue;
            const damaged =
              ev.fact === 'slot'
                ? { ...snap, slots: snap.slots.filter((s) => `${s.owner.slug}:${s.slotKey}` !== ev.subject) }
                : { ...snap, mounts: snap.mounts.filter((m) => `${m.partSlug}:${m.slotClass}` !== ev.subject) };
            expect(verdicts(evaluate(damaged, b))[r.nodeId]).not.toBe('compatible');
          }
        }
      }),
      RUNS,
    );
  });
  test('el generador no es vacío: alcanza cada veredicto muchas veces', () => {
    const count: Record<string, number> = {};
    for (const { spec, nodes } of fc.sample(caseArb, { numRuns: 600, seed: 7 })) {
      for (const n of evaluate(makeSnapshot(spec), build(nodes)).nodes) count[n.verdict] = (count[n.verdict] ?? 0) + 1;
    }
    for (const v of VERDICTS5) expect(count[v] ?? 0, v).toBeGreaterThan(10);
  });
});
