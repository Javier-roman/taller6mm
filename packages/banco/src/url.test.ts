import { parseBuildTree } from '@taller6mm/compat';
import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { applyAction } from './actions.ts';
import { buildArb } from './testing/arbitraries.ts';
import { makeBuild, nid } from './testing/fixtures.ts';
import {
  buildToFragment,
  decodeBuild,
  encodeBuild,
  MAX_FRAGMENT_CHARS,
  migrateBuild,
  readFragment,
  type UrlDecoder,
} from './url.ts';

/** Forma estructural de un build sin ids (la URL no los lleva). */
const shape = (b: ReturnType<typeof makeBuild>) => {
  const pos = new Map(b.nodes.map((n, i) => [n.id, i]));
  return {
    ...b,
    nodes: b.nodes.map(({ id: _id, parentId, ...rest }) => ({
      parent: parentId === 'root' ? -1 : pos.get(parentId),
      ...rest,
    })),
  };
};

const sample = () => {
  let s = makeBuild();
  const step = (a: Parameters<typeof applyAction>[1]) => {
    const r = applyAction(s, a);
    if (!r.ok) throw new Error(r.error);
    s = r.state;
  };
  step({ type: 'add-part', nodeId: nid(1), parentId: 'root', slotKey: 'handguard', partSlug: 'guardamanos-ejemplo' });
  step({
    type: 'add-part',
    nodeId: nid(2),
    parentId: nid(1),
    slotKey: 'rail.top',
    partSlug: 'optica-ejemplo',
    railSlotIndex: 3,
  });
  step({ type: 'set-owned', nodeId: nid(2), owned: true });
  return s;
};

const b64 = (s: string) => btoa(s).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

describe('codec de URL', () => {
  test('forma estable y legible del fragmento', () => {
    const f = buildToFragment(sample());
    expect(f.startsWith('#b=1.')).toBe(true);
    expect(f).toBe(buildToFragment(sample())); // determinista
    expect(f).toMatch(/^#b=1\.[A-Za-z0-9_-]+$/);
    expect(f.length).toBeLessThan(400);
  });

  test('ida y vuelta: conserva todo menos los ids (que se regeneran por posición)', () => {
    const b = sample();
    const r = readFragment(buildToFragment(b));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(shape(r.build)).toEqual(shape(b));
    expect(parseBuildTree(r.build).ok).toBe(true);
    expect(r.version).toBe(1);
  });

  test('propiedad: URL → estado → URL es idempotente y estado → URL → estado conserva la forma', () => {
    fc.assert(
      fc.property(buildArb, (b) => {
        const url = encodeBuild(b);
        const back = decodeBuild(url);
        expect(back.ok).toBe(true);
        if (!back.ok) return;
        expect(shape(back.build)).toEqual(shape(b));
        expect(encodeBuild(back.build)).toBe(url);
        expect(url.length).toBeLessThanOrEqual(MAX_FRAGMENT_CHARS);
      }),
      { numRuns: 300 },
    );
  });

  test('128 nodos caben holgadamente en el tope', () => {
    let s = makeBuild();
    for (let i = 1; i <= 128; i++) {
      const r = applyAction(s, {
        type: 'add-part',
        nodeId: nid(i),
        parentId: i === 1 ? 'root' : nid(i - 1),
        slotKey: 'rail.side.l',
        partSlug: `pieza-${i}`,
        railSlotIndex: i,
      });
      if (!r.ok) throw new Error(r.error);
      s = r.state;
    }
    const url = encodeBuild(s);
    expect(url.length).toBeLessThan(MAX_FRAGMENT_CHARS);
    expect(decodeBuild(url).ok).toBe(true);
  });

  test('entradas vacías, enormes o con versión rara se rechazan con un código claro', () => {
    expect(decodeBuild('')).toMatchObject({ ok: false, code: 'vacio' });
    expect(decodeBuild('x'.repeat(MAX_FRAGMENT_CHARS + 1))).toMatchObject({ ok: false, code: 'demasiado-grande' });
    expect(decodeBuild('abc')).toMatchObject({ ok: false, code: 'formato' });
    expect(decodeBuild('+1.abc')).toMatchObject({ ok: false, code: 'formato' });
    expect(decodeBuild('1e0.abc')).toMatchObject({ ok: false, code: 'formato' });
    expect(decodeBuild('2.abc')).toMatchObject({ ok: false, code: 'version-no-soportada' });
    expect(decodeBuild('01.abc')).toMatchObject({ ok: false, code: 'formato' });
    expect(decodeBuild('0.abc')).toMatchObject({ ok: false, code: 'version-no-soportada' });
    expect(decodeBuild('1.')).toMatchObject({ ok: false, code: 'formato' });
    expect(decodeBuild('1.@@@@')).toMatchObject({ ok: false, code: 'formato' });
    expect(readFragment('')).toMatchObject({ code: 'vacio' });
    expect(readFragment('#')).toMatchObject({ code: 'vacio' });
    expect(readFragment('#x=1.abc')).toMatchObject({ code: 'formato' });
    expect(readFragment(`${buildToFragment(sample())}&otro=1`)).toMatchObject({ ok: false });
  });

  test('rechaza lo que no está en forma canónica o rompe el contrato (JSON con espacios, índices, slugs)', () => {
    const epoch = 'aaaaaaaaaaaaaaaa';
    const bien = JSON.stringify([epoch, ['p', 'r', 'rail.top', 'pieza'], 0, 1, [[-1, 2, 3, -1, 0]]]);
    expect(decodeBuild(`1.${b64(bien)}`).ok).toBe(true);
    expect(decodeBuild(`1.${b64(` ${bien}`)}`)).toMatchObject({ ok: false, code: 'formato' }); // no canónica
    const casos: unknown[] = [
      [epoch, ['p', 'r'], 0, 1, [[-1, 5, 5, -1, 0]]], // índice fuera de la tabla
      [epoch, ['p', 'r', 'a', 'b'], 0, 1, [[0, 2, 3, -1, 0]]], // el padre es él mismo
      [epoch, ['p', 'r', 'a', 'b'], 0, 1, [[1, 2, 3, -1, 0]]], // padre posterior
      [epoch, ['p', 'r', 'MAL SLOT', 'b'], 0, 1, [[-1, 2, 3, -1, 0]]], // ranura fuera de contrato
      [epoch, ['p', 'r', 'a', '<script>'], 0, 1, [[-1, 2, 3, -1, 0]]], // slug fuera de contrato
      ['no-es-epoch', ['p', 'r'], 0, 1, []],
      [epoch, ['p', 'r'], 0, 1, [], 'extra'],
      { __proto__: { x: 1 } },
      'cadena',
      null,
      7,
    ];
    for (const c of casos) {
      const r = decodeBuild(`1.${b64(JSON.stringify(c))}`);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(JSON.stringify(r.issues)).not.toContain('script');
    }
  });

  test('un decodificador de una versión anterior migra a un build actual', () => {
    const v0: UrlDecoder = () => ({ ok: true, build: makeBuild(), version: 0 });
    const r = decodeBuild('0.lo-que-sea', { 0: v0, 1: () => ({ ok: false, code: 'formato', issues: [] }) });
    expect(r).toEqual({ ok: true, build: makeBuild(), version: 0 });
  });

  test('propiedad hostil: ninguna cadena rompe el decodificador ni devuelve el valor recibido', () => {
    const hostil = fc.oneof(
      fc.string({ maxLength: 300 }),
      // Cualquier unidad UTF-16, también sustitutos sueltos. `unit: 'binary'` construye una tabla Unicode que en CI tarda segundos.
      fc.array(fc.nat(0xffff), { maxLength: 300 }).map((u) => String.fromCharCode(...u)),
      fc.stringMatching(/^[A-Za-z0-9_-]{0,400}$/).map((s) => `1.${s}`),
      fc.string({ maxLength: 20000 }).map((s) => `1.${s}`),
      fc.constantFrom(
        '1.__proto__',
        '1.constructor',
        '1.toString',
        '__proto__.x',
        'constructor.1',
        '1.\u0000',
        '1.%00',
        '1.\u202e',
      ),
      // URL válidas mutadas en un carácter
      buildArb.chain((b) => {
        const u = buildToFragment(b);
        return fc
          .tuple(fc.nat(u.length), fc.string({ maxLength: 3 }))
          .map(([i, c]) => u.slice(0, i) + c + u.slice(i + 1));
      }),
    );
    fc.assert(
      fc.property(hostil, (input) => {
        const r = input.startsWith('#') ? readFragment(input) : decodeBuild(input);
        if (r.ok) {
          expect(parseBuildTree(r.build).ok).toBe(true);
        } else if (input.length > 12) {
          expect(JSON.stringify(r.issues)).not.toContain(input.slice(0, 12));
        }
      }),
      { numRuns: 500 },
    );
  });
});

describe('migración de builds guardados', () => {
  test('el build actual pasa tal cual', () => {
    expect(migrateBuild(makeBuild())).toMatchObject({ ok: true, migratedFrom: null });
  });

  test('una versión más nueva, desconocida o rara se rechaza', () => {
    for (const v of [2, 99, -1, 1.5, '1', null, undefined]) {
      expect(migrateBuild({ ...makeBuild(), schemaVersion: v })).toMatchObject({
        ok: false,
        code: 'version-no-soportada',
      });
    }
    expect(migrateBuild(null)).toMatchObject({ ok: false, code: 'contrato' });
    expect(migrateBuild([])).toMatchObject({ ok: false, code: 'contrato' });
  });

  test('encadena migraciones inyectadas hasta la versión actual', () => {
    const { schemaVersion: _v, ...sinVersion } = makeBuild();
    const r = migrateBuild({ ...sinVersion, schemaVersion: 0 }, { 0: (raw) => ({ ...raw }) });
    expect(r).toMatchObject({ ok: true, migratedFrom: 0 });
    expect(migrateBuild({ ...sinVersion, schemaVersion: 0 })).toMatchObject({
      ok: false,
      code: 'version-no-soportada',
    });
  });

  test('el resultado migrado se valida contra el contrato actual', () => {
    expect(migrateBuild({ ...makeBuild(), nodes: [{ id: 'x' }] })).toMatchObject({ ok: false, code: 'contrato' });
  });
});
