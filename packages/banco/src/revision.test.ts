// Segunda revisión del estado y del puente (docs/informes/revision-adr-0015-0016.md). Cada caso fallaba antes de su arreglo.
import { type BuildTree, MAX_BUILD_NODES, type PartnerTheme, parseBuildTree } from '@taller6mm/compat';
import { describe, expect, test } from 'vitest';
import { createEmbedBridge } from './bridge.ts';
import { unknownEvaluator } from './evaluator.ts';
import { reconcileWithCatalog } from './reconcile.ts';
import { availableSlots } from './selectors.ts';
import { fakeEvaluator, makeBuild, makeSnapshot, nid } from './testing/fixtures.ts';
import { buildToFragment, decodeBuild, encodeBuild, MAX_FRAGMENT_CHARS, readFragment } from './url.ts';

const ORIGEN = 'https://tienda-ficticia.example';
const msg = (extra: Record<string, unknown>) => ({ origen: 'taller6mm-banco', v: 1, ...extra });

function setup(baseTheme?: PartnerTheme) {
  const sent: Record<string, unknown>[] = [];
  const builds: BuildTree[] = [];
  const themes: PartnerTheme[] = [];
  const bridge = createEmbedBridge({
    allowedOrigins: [ORIGEN],
    skus: {},
    ...(baseTheme ? { baseTheme } : {}),
    post: (m) => sent.push(m),
    onSetBuild: (b) => builds.push(b),
    onSetTheme: (t) => themes.push(t),
    catalogEpoch: () => 'aaaaaaaaaaaaaaaa',
    platformSlug: () => 'm4-ejemplo',
  });
  const recibe = (m: Record<string, unknown>) => bridge.receive({ origin: ORIGEN, data: msg(m), fromParent: true });
  return { bridge, sent, builds, themes, recibe };
}
const montado = makeBuild([{ id: nid(1), parentId: 'root', slotKey: 'handguard', partSlug: 'guardamanos-ejemplo' }]);
const informe = (b: BuildTree) => fakeEvaluator()(makeSnapshot(), b);

describe('puente: lo que pasa antes del saludo no se pierde', () => {
  test('el montaje y la altura anteriores al `hello` se envían justo después de `ready`', () => {
    const { bridge, sent, recibe } = setup();
    expect(bridge.notifyBuildChanged(montado, informe(montado))).toBe(false);
    expect(bridge.notifyResize(900)).toBe(false);
    expect(sent).toHaveLength(0);
    recibe({ type: 'hello' });
    expect(sent.map((m) => m['type'])).toEqual(['ready', 'build-changed', 'resize']);
    expect(sent[2]).toMatchObject({ height: 900 });
  });
});

describe('puente: eco del socio', () => {
  test('un socio que devuelve cada `build-changed` con `set-build` no entra en bucle ni reinicia el historial', () => {
    const { bridge, sent, builds, recibe } = setup();
    recibe({ type: 'hello' });
    bridge.notifyBuildChanged(montado, informe(montado));
    const eco = JSON.parse(JSON.stringify(sent.at(-1)?.['build']));
    expect(recibe({ type: 'set-build', build: eco })).toBe('handled');
    expect(builds).toHaveLength(0);
    // Otro montaje sí llega.
    recibe({ type: 'set-build', build: makeBuild() });
    expect(builds).toHaveLength(1);
  });

  test('el mismo montaje con el mismo informe se envía una vez, no una por cada repintado', () => {
    const { bridge, sent, recibe } = setup();
    recibe({ type: 'hello' });
    for (let i = 0; i < 5; i++) expect(bridge.notifyBuildChanged(montado, informe(montado))).toBe(true);
    expect(sent.filter((m) => m['type'] === 'build-changed')).toHaveLength(1);
    // Mismo montaje, otro veredicto: sí se envía.
    bridge.notifyBuildChanged(
      montado,
      fakeEvaluator({ 'guardamanos-ejemplo': 'desconocido' })(makeSnapshot(), montado),
    );
    expect(sent.filter((m) => m['type'] === 'build-changed')).toHaveLength(2);
  });
});

describe('puente: tema', () => {
  test('dos temas parciales que por separado pasan no pueden dejar texto invisible', () => {
    const { themes, recibe } = setup();
    expect(recibe({ type: 'set-theme', theme: { surface: '#ffffff' } })).toBe('handled');
    expect(recibe({ type: 'set-theme', theme: { text: '#ffffff' } })).toBe('ignored');
    expect(themes).toEqual([{ surface: '#ffffff' }]);
    expect(recibe({ type: 'set-theme', theme: { text: '#111111' } })).toBe('handled');
    expect(themes.at(-1)).toEqual({ surface: '#ffffff', text: '#111111' });
  });

  test('el tema de la configuración del socio cuenta como punto de partida', () => {
    const { themes, recibe } = setup({ surface: '#ffffff', text: '#111111' });
    expect(recibe({ type: 'set-theme', theme: { surface: '#000000' } })).toBe('ignored');
    expect(themes).toHaveLength(0);
  });
});

describe('puente: compatibilidad explicable (principio 3)', () => {
  test('`build-changed` lleva motivo, confianza y fuentes de cada pieza', () => {
    const { bridge, sent, recibe } = setup();
    recibe({ type: 'hello' });
    bridge.notifyBuildChanged(montado, { ...informe(montado), engineVersion: '1.1.0' });
    expect(sent.at(-1)).toMatchObject({
      engineVersion: '1.1.0',
      nodeVerdicts: [
        {
          nodeId: nid(1),
          verdict: 'compatible',
          reason: 'Motivo de guardamanos-ejemplo',
          confidence: 'medium',
          sources: ['https://fabricante.example/ficha/ejemplo'],
        },
      ],
    });
  });

  test('una explicación que no cumple el contrato no tumba el mensaje: sale sin ella', () => {
    const { bridge, sent, recibe } = setup();
    recibe({ type: 'hello' });
    const r = informe(montado);
    const roto = { ...r, nodes: r.nodes.map((n) => ({ ...n, reason: '<b>motivo</b>' })) };
    expect(bridge.notifyBuildChanged(montado, roto)).toBe(true);
    expect(sent.at(-1)?.['nodeVerdicts']).toEqual([{ nodeId: nid(1), verdict: 'compatible' }]);
  });
});

describe('URL', () => {
  test('el mayor build que admite el contrato hace la ida y vuelta: nunca se comparte un enlace que no se puede abrir', () => {
    const largo = (prefijo: string, i: number, n: number) => `${prefijo}${String(i).padStart(3, '0')}`.padEnd(n, 'x');
    const peor = {
      ...makeBuild(
        Array.from({ length: MAX_BUILD_NODES }, (_, i) => ({
          id: nid(i + 1),
          parentId: i === 0 ? 'root' : nid(i),
          slotKey: largo('r', i, 64),
          partSlug: largo('p', i, 80),
          placement: { railSlotIndex: 999, flipped: true },
          owned: true,
        })),
      ),
      root: { platformSlug: largo('m', 0, 80), replicaSlug: largo('n', 0, 80) },
    };
    expect(parseBuildTree(peor).ok).toBe(true);
    expect(encodeBuild(peor).length).toBeLessThanOrEqual(MAX_FRAGMENT_CHARS);
    expect(readFragment(buildToFragment(peor)).ok).toBe(true);
  });

  test('la versión también es canónica: `01.` no es otra forma de escribir `1.`', () => {
    const url = encodeBuild(montado);
    expect(decodeBuild(url).ok).toBe(true);
    for (const z of ['0', '00']) expect(decodeBuild(`${z}${url}`)).toMatchObject({ ok: false, code: 'formato' });
  });
});

describe('catálogo', () => {
  test('sin motor, una réplica que no está en el catálogo tampoco es «compatible» aunque no lleve piezas', () => {
    const s = makeSnapshot();
    expect(unknownEvaluator(s, makeBuild()).verdict).toBe('compatible');
    const ajena = { ...makeBuild(), root: { platformSlug: 'm4-ejemplo', replicaSlug: 'inventada' } };
    expect(unknownEvaluator(s, ajena).verdict).toBe('desconocido');
  });

  test('el epoch es público: un enlace con el epoch actual y piezas inventadas también se depura y avisa', () => {
    const b = makeBuild([
      { id: nid(1), parentId: 'root', slotKey: 'handguard', partSlug: 'guardamanos-ejemplo' },
      { id: nid(2), parentId: 'root', slotKey: 'muzzle', partSlug: 'compra-en-otra-tienda' },
      { id: nid(3), parentId: nid(2), slotKey: 'optic', partSlug: 'optica-ejemplo' },
    ]);
    const r = reconcileWithCatalog(b, makeSnapshot());
    expect(r.epochChanged).toBe(false);
    expect(r.retired.map((x) => x.reason)).toEqual(['retirada', 'huerfana']);
    expect(r.build.nodes.map((n) => n.partSlug)).toEqual(['guardamanos-ejemplo']);
  });

  test('las ranuras de otra réplica no se ofrecen, y la propia sustituye a la de plataforma (como el motor)', () => {
    const s = makeSnapshot((b) => {
      const [replica] = b.replicas as Record<string, unknown>[];
      b.replicas.push({ ...replica, slug: 'otra-replica' });
      const slots = b['slots'] as Record<string, unknown>[];
      const boca = { ...slots[0], slotKey: 'muzzle', required: false };
      slots.push(
        { ...boca, cardinality: 'many' },
        { ...boca, replicaSlug: 'marca-m4-ejemplo' },
        { ...boca, slotKey: 'stock', replicaSlug: 'otra-replica' },
      );
    });
    const vistas = availableSlots(s, makeBuild());
    expect(vistas.map((x) => [x.slotKey, x.cardinality])).toEqual([
      ['handguard', 'one'],
      ['muzzle', 'one'],
    ]);
  });
});
