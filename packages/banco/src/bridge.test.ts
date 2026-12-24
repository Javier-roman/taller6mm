import { type OutgoingEmbedMessage, type PartnerConfig, parseOutgoingEmbedMessage } from '@taller6mm/compat';
import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { createEmbedBridge, themeToCssVars } from './bridge.ts';
import { fakeEvaluator, makeBuild, makeSnapshot } from './testing/fixtures.ts';

const ORIGEN = 'https://tienda-ficticia.example';
const msg = (extra: Record<string, unknown>) => ({ origen: 'taller6mm-banco', v: 1, ...extra });
const skus: PartnerConfig['skus'] = {
  'optica-ejemplo': { sku: 'TF-1', url: 'https://tienda-ficticia.example/p/1', label: 'Ver' },
};

function setup() {
  const sent: { message: OutgoingEmbedMessage; to: string }[] = [];
  const calls = { builds: 0, themes: 0 };
  const bridge = createEmbedBridge({
    allowedOrigins: [ORIGEN],
    skus,
    post: (message, to) => sent.push({ message, to }),
    onSetBuild: () => calls.builds++,
    onSetTheme: () => calls.themes++,
    catalogEpoch: () => 'aaaaaaaaaaaaaaaa',
    platformSlug: () => 'm4-ejemplo',
  });
  return { bridge, sent, calls };
}

describe('puente del iframe', () => {
  test('no envía nada hasta que un mensaje válido de un origen permitido fije el destino', () => {
    const { bridge, sent } = setup();
    expect(bridge.notifyResize(500)).toBe(false);
    expect(bridge.receive({ origin: ORIGEN, data: msg({ type: 'hello' }), fromParent: true })).toBe('handled');
    expect(sent.map((s) => s.message.type)).toEqual(['ready', 'resize']); // la altura de antes del saludo no se pierde
    expect(sent[0]).toMatchObject({
      to: ORIGEN,
      message: { type: 'ready', catalogEpoch: 'aaaaaaaaaaaaaaaa', platformSlug: 'm4-ejemplo' },
    });
    expect(bridge.peerOrigin).toBe(ORIGEN);
    expect(bridge.notifyResize(640.2)).toBe(true);
    expect(sent[2]?.message).toMatchObject({ type: 'resize', height: 641 });
  });

  test('ignora origen no permitido, mensajes que no vienen del padre y formas no válidas', () => {
    const { bridge, sent, calls } = setup();
    const hello = msg({ type: 'hello' });
    expect(bridge.receive({ origin: 'https://malo.example', data: hello, fromParent: true })).toBe('ignored');
    expect(bridge.receive({ origin: ORIGEN, data: hello, fromParent: false })).toBe('ignored');
    expect(bridge.receive({ origin: `${ORIGEN}.malo.example`, data: hello, fromParent: true })).toBe('ignored');
    const raros = [
      null,
      'hello',
      7,
      [],
      {},
      msg({ type: 'hello', extra: 1 }),
      { ...hello, v: 2 },
      { ...hello, origen: 'otro' },
      msg({ type: 'set-build', build: {} }),
      msg({ type: 'set-theme', theme: { accent: 'rojo' } }),
    ];
    for (const data of raros) {
      expect(bridge.receive({ origin: ORIGEN, data, fromParent: true })).toBe('ignored');
    }
    expect(sent).toHaveLength(0);
    expect(calls).toEqual({ builds: 0, themes: 0 });
    expect(bridge.peerOrigin).toBeNull();
  });

  test('set-build y set-theme válidos llegan a la isla', () => {
    const { bridge, calls } = setup();
    bridge.receive({ origin: ORIGEN, data: msg({ type: 'set-build', build: makeBuild() }), fromParent: true });
    bridge.receive({
      origin: ORIGEN,
      data: msg({ type: 'set-theme', theme: { accent: '#0b5cad' } }),
      fromParent: true,
    });
    expect(calls).toEqual({ builds: 1, themes: 1 });
  });

  test('build-changed lleva el JSON del build y los veredictos explicados; todo lo que sale es del contrato', () => {
    const { bridge, sent } = setup();
    bridge.receive({ origin: ORIGEN, data: msg({ type: 'hello' }), fromParent: true });
    const build = makeBuild([
      { id: '01TEST00000000000000000001', parentId: 'root', slotKey: 'handguard', partSlug: 'guardamanos-ejemplo' },
    ]);
    expect(bridge.notifyBuildChanged(build, fakeEvaluator()(makeSnapshot(), build))).toBe(true);
    const last = sent.at(-1);
    expect(last?.to).toBe(ORIGEN);
    expect(parseOutgoingEmbedMessage(last?.message).ok).toBe(true);
    expect(last?.message).toMatchObject({ type: 'build-changed', verdict: 'compatible' });
  });

  test('«ir a la tienda» solo si el socio tiene SKU para esa pieza', () => {
    const { bridge, sent } = setup();
    bridge.receive({ origin: ORIGEN, data: msg({ type: 'hello' }), fromParent: true });
    expect(bridge.requestShop('go-to-shop', 'optica-ejemplo')).toBe(true);
    expect(sent.at(-1)?.message).toMatchObject({ type: 'go-to-shop', sku: 'TF-1' });
    expect(bridge.requestShop('add-to-cart', 'sin-sku')).toBe(false);
    expect(bridge.requestShop('add-to-cart', '__proto__')).toBe(false);
    expect(bridge.requestShop('add-to-cart', 'constructor')).toBe(false);
  });

  test('el targetOrigin nunca es «*» y la altura se acota', () => {
    const { bridge, sent } = setup();
    bridge.receive({ origin: ORIGEN, data: msg({ type: 'hello' }), fromParent: true });
    for (const h of [Number.NaN, -5, 1e12, Number.POSITIVE_INFINITY]) bridge.notifyResize(h);
    expect(sent.every((s) => s.to === ORIGEN)).toBe(true);
    expect(sent.slice(1).map((s) => (s.message as { height: number }).height)).toEqual([0, 0, 20000, 0]);
  });

  test('propiedad: datos arbitrarios nunca lanzan ni provocan envíos', () => {
    fc.assert(
      fc.property(fc.anything(), fc.string(), fc.boolean(), (data, origin, fromParent) => {
        const { bridge, sent } = setup();
        bridge.receive({ origin, data, fromParent });
        if (origin !== ORIGEN) expect(sent).toHaveLength(0);
      }),
      { numRuns: 300 },
    );
  });

  test('themeToCssVars: solo las claves del tema', () => {
    expect(themeToCssVars({ accent: '#0b5cad', text: '#111111' })).toEqual({
      '--t6m-partner-text': '#111111',
      '--t6m-partner-accent': '#0b5cad',
    });
    expect(themeToCssVars({})).toEqual({});
  });
});
