import { describe, expect, test } from 'vitest';
import { CatalogSnapshotSchema } from './contract/catalog-snapshot.ts';
import { evaluate } from './engine/evaluate.ts';
import { makeBuild, makeSnapshot, makeValidSnapshot, type TSpec } from './engine/testkit.ts';
import { ORO, type OroCase } from './oro/index.ts';

const HOSTS = new Set([
  'www.lctairsoft.com',
  'lctairsoft.com',
  'www.tokyo-marui.co.jp',
  'www.aps-concept.com',
  'www.holosun.com',
]);

function run(c: OroCase, spec: TSpec = c.spec, validate = true) {
  const snap = validate ? makeValidSnapshot(spec) : makeSnapshot(spec);
  const build = makeBuild(c.nodes as never, { platform: c.root.platform, replica: c.root.replica });
  return evaluate(snap, build);
}

describe('builds de oro (documentales)', () => {
  test('hay 30, con ids únicos', () => {
    expect(ORO).toHaveLength(30);
    expect(new Set(ORO.map((c) => c.id)).size).toBe(30);
  });

  test('cubren los cinco veredictos, al menos 4 veces cada uno', () => {
    const count: Record<string, number> = {};
    for (const c of ORO) for (const e of c.expected) count[e.verdict] = (count[e.verdict] ?? 0) + 1;
    for (const v of ['compatible', 'compatible_con_adaptador', 'requiere_modificacion', 'incompatible', 'desconocido'])
      expect(count[v] ?? 0, v).toBeGreaterThanOrEqual(4);
  });

  test.each(ORO.map((c) => [c.id, c] as const))('%s: veredicto, confianza y fuente esperados', (_id, c) => {
    // El snapshot cumple el contrato y solo cita fuentes de fabricante de las fichas leídas.
    expect(CatalogSnapshotSchema.safeParse(makeSnapshot(c.spec)).success).toBe(true);
    const urls = JSON.stringify(c.spec).match(/https:\/\/[^"]+/g) ?? [];
    for (const u of urls) expect(HOSTS.has(new URL(u).hostname), u).toBe(true);
    expect(c.evidencia.length).toBeGreaterThan(20);

    const rep = run(c);
    for (const e of c.expected) {
      const node = rep.nodes[c.nodes.findIndex((n) => n.n === e.n)];
      expect(node?.verdict, `${c.id} nodo ${e.n}`).toBe(e.verdict);
      expect(node?.confidence, `${c.id} nodo ${e.n} confianza`).toBe(e.confidence);
      expect(node?.reason.length).toBeGreaterThan(10);
      if (e.verdict !== 'desconocido') {
        expect(node?.source?.sources.length, 'fuente').toBeGreaterThan(0);
        if (e.sourceIncludes)
          expect(node?.evidence.some((ev) => ev.sources.includes(e.sourceIncludes as string))).toBe(true);
      }
    }
  });

  test('mutación: quitar un hecho de la cadena de un veredicto positivo lo cambia', () => {
    let mutations = 0;
    for (const c of ORO) {
      const rep = run(c);
      for (const e of c.expected.filter((x) => x.verdict !== 'desconocido')) {
        const node = rep.nodes[c.nodes.findIndex((n) => n.n === e.n)];
        const used = new Set((node?.evidence ?? []).map((ev) => `${ev.fact}|${ev.subject}`));
        const rows: [keyof TSpec, (r: never) => string, string][] = [
          ['slots', (r: { owner: string; key: string }) => `${r.owner}:${r.key}`, 'slot'],
          ['mounts', (r: { part: string; cls: string }) => `${r.part}:${r.cls}`, 'mount'],
          ['adapters', (r: { part: string }) => r.part, 'adapter'],
          ['overrides', (r: { part: string; slug: string }) => `${r.part}>${r.slug}`, 'override'],
        ] as never;
        for (const [key, subject, fact] of rows) {
          const list = (c.spec[key] ?? []) as never[];
          list.forEach((row, i) => {
            if (!used.has(`${fact}|${subject(row)}`)) return;
            const mutated = { ...c.spec, [key]: list.filter((_, j) => j !== i) } as TSpec;
            const after = run(c, mutated, false).nodes[c.nodes.findIndex((n) => n.n === e.n)];
            expect(after?.verdict, `${c.id} sin ${fact} ${subject(row)}`).not.toBe(e.verdict);
            mutations++;
          });
        }
      }
    }
    expect(mutations).toBeGreaterThan(25);
  });
});
