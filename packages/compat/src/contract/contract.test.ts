// Tests de contrato (B1): ejemplos válidos e inválidos de cada esquema. Lo que debe fallar falla por la razón correcta.
import { describe, expect, test } from 'vitest';
import { BuildTreeSchema, MAX_BUILD_NODES, parseBuildTree } from './build-tree.ts';
import { canonicalJson, catalogEpochOf, parseCatalogSnapshot } from './catalog-snapshot.ts';
import { IsoDateSchema, OriginSchema } from './common.ts';
import {
  MAX_EMBED_HEIGHT,
  parseEmbedMessage,
  parseIncomingEmbedMessage,
  parseOutgoingEmbedMessage,
} from './embed-message.ts';
import { validBuild, validPartner, validSnapshotBody } from './fixtures.ts';
import { contrastRatio, parsePartnerConfig } from './partner-config.ts';

const clone = <T>(v: T): T => structuredClone(v);
const issuesOf = (r: { ok: boolean; issues?: { path: string; message: string }[] }) =>
  (r.issues ?? []).map((i) => `${i.path}: ${i.message}`).join(' | ');

describe('BuildTreeSchema v1', () => {
  test('acepta un build válido y no lanza nunca', () => {
    expect(parseBuildTree(validBuild).ok).toBe(true);
    for (const basura of [null, undefined, 1, 'x', [], {}]) expect(parseBuildTree(basura).ok).toBe(false);
  });

  test('rechaza campos desconocidos en cualquier nivel', () => {
    const a = clone(validBuild) as Record<string, unknown>;
    a['extra'] = 1;
    expect(parseBuildTree(a).ok).toBe(false);
    const b = clone(validBuild);
    (b.nodes[0] as Record<string, unknown>)['productId'] = 'x';
    expect(parseBuildTree(b).ok).toBe(false);
    const c = clone(validBuild);
    (c.nodes[1]?.placement as Record<string, unknown>)['railOffsetMm'] = 12; // la posición no va en mm
    expect(parseBuildTree(c).ok).toBe(false);
  });

  test('la posición en el raíl es un índice entero no negativo', () => {
    for (const mal of [-1, 1.5, 1000, '3']) {
      const b = clone(validBuild);
      (b.nodes[1] as { placement: unknown }).placement = { railSlotIndex: mal };
      expect(parseBuildTree(b).ok).toBe(false);
    }
  });

  test('las piezas se referencian por slug, no por ordinal ni por texto libre', () => {
    for (const mal of ['', 'Guardamanos', 'a b', 'a/b', '../x', 'x'.repeat(81), 12 as unknown as string]) {
      const b = clone(validBuild);
      (b.nodes[0] as { partSlug: unknown }).partSlug = mal;
      expect(parseBuildTree(b).ok).toBe(false);
    }
  });

  test('exige schemaVersion 1 y un catalogEpoch con forma', () => {
    expect(parseBuildTree({ ...validBuild, schemaVersion: 2 }).ok).toBe(false);
    expect(parseBuildTree({ ...validBuild, catalogEpoch: 'XYZ' }).ok).toBe(false);
    const { catalogEpoch: _omit, ...sinEpoch } = validBuild;
    expect(parseBuildTree(sinEpoch).ok).toBe(false);
  });

  test('ids de nodo repetidos, padre inexistente o posterior al hijo se rechazan', () => {
    const dup = clone(validBuild);
    (dup.nodes[1] as { id: string }).id = dup.nodes[0]?.id ?? '';
    expect(issuesOf(parseBuildTree(dup))).toContain('repetido');
    const huerfano = clone(validBuild);
    (huerfano.nodes[1] as { parentId: string }).parentId = '01JFZ0000000000000000000ZZ';
    expect(parseBuildTree(huerfano).ok).toBe(false);
    const alReves = { ...clone(validBuild), nodes: clone(validBuild).nodes.reverse() };
    expect(parseBuildTree(alReves).ok).toBe(false);
    const aSiMismo = clone(validBuild);
    (aSiMismo.nodes[0] as { parentId: string }).parentId = aSiMismo.nodes[0]?.id ?? '';
    expect(parseBuildTree(aSiMismo).ok).toBe(false);
  });

  test('acota el número de nodos', () => {
    const nodes = Array.from({ length: MAX_BUILD_NODES + 1 }, (_, i) => ({
      id: `01JFZ${String(i).padStart(21, '0')}`,
      parentId: 'root' as const,
      slotKey: 'rail.top',
      partSlug: 'x',
    }));
    expect(BuildTreeSchema.safeParse({ ...validBuild, nodes }).success).toBe(false);
    expect(BuildTreeSchema.safeParse({ ...validBuild, nodes: nodes.slice(0, MAX_BUILD_NODES) }).success).toBe(true);
  });

  test('los mensajes de error no repiten el valor recibido', () => {
    const b = clone(validBuild);
    (b.nodes[0] as { partSlug: string }).partSlug = 'SECRETO-NO-ECO';
    expect(issuesOf(parseBuildTree(b))).not.toContain('SECRETO');
  });
});

describe('CatalogSnapshotSchema v1', () => {
  const conEpoch = async () => ({ ...clone(validSnapshotBody), catalogEpoch: await catalogEpochOf(validSnapshotBody) });

  test('acepta un snapshot válido', async () => {
    const r = parseCatalogSnapshot(await conEpoch());
    expect(issuesOf(r)).toBe('');
    expect(r.ok).toBe(true);
  });

  test('rechaza campos desconocidos y niveles fuera de T0-T3', async () => {
    const a = { ...(await conEpoch()), extra: true };
    expect(parseCatalogSnapshot(a).ok).toBe(false);
    const b = await conEpoch();
    (b.parts[0] as { level: string }).level = 'T4';
    expect(parseCatalogSnapshot(b).ok).toBe(false);
  });

  test('una cota pendiente con valor, o una conocida sin fuente, se rechaza (lo desconocido es null)', async () => {
    const inventada = await conEpoch();
    (inventada.dimensions[1] as { value: number | null }).value = 42;
    expect(parseCatalogSnapshot(inventada).ok).toBe(false);
    const sinFuente = await conEpoch();
    (sinFuente.dimensions[0] as { sources: string[] }).sources = [];
    expect(parseCatalogSnapshot(sinFuente).ok).toBe(false);
    const sinConfianza = await conEpoch();
    (sinConfianza.dimensions[0] as { confidence: null }).confidence = null;
    expect(parseCatalogSnapshot(sinConfianza).ok).toBe(false);
  });

  test('una regla (ranura, montura) sin fuente, sin fecha o con fuente no https se rechaza', async () => {
    for (const cambio of [{ sources: [] }, { checkedOn: '2026-13-40' }, { sources: ['http://x.example/a'] }]) {
      const s = await conEpoch();
      Object.assign(s.slots[0] ?? {}, cambio);
      expect(parseCatalogSnapshot(s).ok).toBe(false);
    }
  });

  test('referencias rotas (interfaz o pieza que no están en el snapshot) se rechazan', async () => {
    const a = await conEpoch();
    (a.mounts[0] as { requiresInterface: string }).requiresInterface = 'no-existe';
    expect(parseCatalogSnapshot(a).ok).toBe(false);
    const b = await conEpoch();
    (b.slots[0] as { owner: unknown }).owner = { type: 'part', slug: 'fantasma' };
    expect(parseCatalogSnapshot(b).ok).toBe(false);
    const c = await conEpoch();
    c.parts.push(clone(c.parts[0] as (typeof c.parts)[number])); // slug de pieza repetido
    expect(parseCatalogSnapshot(c).ok).toBe(false);
  });

  test('la huella en el raíl desconocida es null; 0 o negativa no existe', async () => {
    const ok = await conEpoch();
    expect(ok.mounts[0]?.railFootprintSlots).toBeNull();
    expect(parseCatalogSnapshot(ok).ok).toBe(true);
    const mal = await conEpoch();
    (mal.mounts[0] as { railFootprintSlots: number }).railFootprintSlots = 0;
    expect(parseCatalogSnapshot(mal).ok).toBe(false);
  });

  test('un adaptador que no cambia de interfaz se rechaza', async () => {
    const s = await conEpoch();
    s.adapters.push({
      fromInterface: 'picatinny-ejemplo',
      toInterface: 'picatinny-ejemplo',
      partSlug: 'optica-ejemplo',
      isDemo: true,
      sourceKind: 'manual',
      sources: ['https://fabricante.example/a'],
      checkedOn: '2026-12-20',
      confidence: 'low',
    });
    expect(parseCatalogSnapshot(s).ok).toBe(false);
  });
});

describe('CatalogSnapshotSchema: nivel por vista, atribución y fuentes', () => {
  const conEpoch = async () => ({ ...clone(validSnapshotBody), catalogEpoch: await catalogEpochOf(validSnapshotBody) });

  test('la etiqueta de fidelidad debe corresponder al nivel', async () => {
    const s = await conEpoch();
    (s.parts[0] as { fidelity: string }).fidelity = 'verificada'; // T0 no puede ser «verificada»
    expect(parseCatalogSnapshot(s).ok).toBe(false);
    const r = await conEpoch();
    (r.replicas[0] as { fidelity: string }).fidelity = 'aproximada';
    expect(parseCatalogSnapshot(r).ok).toBe(false);
  });

  test('la vista 2D esquemática es siempre T0; un 3D con licencia CC exige atribución', async () => {
    const a = await conEpoch();
    (a.parts[0] as { view2d: unknown }).view2d = { kind: 'esquematica', level: 'T2' };
    expect(parseCatalogSnapshot(a).ok).toBe(false);
    const b = await conEpoch();
    const v = b.parts[0]?.view3d as { attribution: string | null };
    v.attribution = null;
    expect(issuesOf(parseCatalogSnapshot(b))).toContain('atribución');
    const c = await conEpoch();
    (c.parts[0] as { view3d: unknown }).view3d = 'preview'; // el formato antiguo ya no vale
    expect(parseCatalogSnapshot(c).ok).toBe(false);
  });

  test('las reglas llevan isDemo; una interfaz verificada exige fuente y una sin verificar no tiene confianza alta', async () => {
    const a = await conEpoch();
    delete (a.slots[0] as { isDemo?: boolean }).isDemo;
    expect(parseCatalogSnapshot(a).ok).toBe(false);
    const b = await conEpoch();
    (b.interfaces[0] as { source: null }).source = null; // verified sin fuente
    expect(parseCatalogSnapshot(b).ok).toBe(false);
    const c = await conEpoch();
    Object.assign(c.interfaces[0] ?? {}, { status: 'pending' }); // pending con confianza alta
    expect(parseCatalogSnapshot(c).ok).toBe(false);
  });

  test('una cota debe colgar de un sujeto presente en el snapshot', async () => {
    const s = await conEpoch();
    (s.dimensions[0] as { subjectSlug: string }).subjectSlug = 'fantasma';
    expect(parseCatalogSnapshot(s).ok).toBe(false);
  });

  test('fechas inexistentes y orígenes con ; o , en el host se rechazan', () => {
    expect(IsoDateSchema.safeParse('2026-02-30').success).toBe(false);
    expect(IsoDateSchema.safeParse('2026-02-28').success).toBe(true);
    for (const o of ['https://evil.com;sandbox', 'https://a.com,frame-ancestors', "https://a'b.com", 'https://a_b.com'])
      expect(OriginSchema.safeParse(o).success, o).toBe(false);
  });
});

describe('catalogEpoch', () => {
  test('es estable: no depende del orden de las claves y cambia con el contenido', async () => {
    const a = await catalogEpochOf(validSnapshotBody);
    const reordenado = Object.fromEntries(Object.entries(validSnapshotBody).reverse()) as typeof validSnapshotBody;
    expect(await catalogEpochOf(reordenado)).toBe(a);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    const otro = clone(validSnapshotBody);
    otro.platform.name = 'Otra';
    expect(await catalogEpochOf(otro)).not.toBe(a);
  });

  test('el JSON canónico ordena claves y descarta undefined; rechaza números no finitos', () => {
    expect(canonicalJson({ b: 1, a: [2, { d: 1, c: undefined }] })).toBe('{"a":[2,{"d":1}],"b":1}');
    expect(() => canonicalJson({ a: Number.NaN })).toThrow(RangeError);
  });
});

describe('PartnerConfigSchema v1', () => {
  test('acepta una configuración válida y aplica los valores por defecto', () => {
    const r = parsePartnerConfig(validPartner);
    expect(issuesOf(r)).toBe('');
    const minimo = parsePartnerConfig({
      schemaVersion: 1,
      id: 'x',
      name: 'X',
      allowedOrigins: ['https://x.example'],
    });
    expect(minimo.ok && minimo.value.skus).toEqual({});
  });

  test('los orígenes son una lista cerrada: sin comodines, ruta, credenciales ni esquemas raros', () => {
    const malos = [
      '*',
      'https://*.tienda.example',
      'https://tienda.example/',
      'https://tienda.example/ruta',
      'https://user:pass@tienda.example',
      'http://tienda.example',
      'javascript:alert(1)',
      'data:text/html,x',
      'tienda.example',
      'https://tienda.example?x=1',
      '',
      ' https://tienda.example',
    ];
    for (const o of malos) expect(OriginSchema.safeParse(o).success, o).toBe(false);
    for (const o of [
      'https://tienda.example',
      'https://tienda.example:8443',
      'http://localhost:4400',
      'http://127.0.0.1:4400',
    ])
      expect(OriginSchema.safeParse(o).success, o).toBe(true);
    expect(parsePartnerConfig({ ...validPartner, allowedOrigins: [] }).ok).toBe(false);
    expect(parsePartnerConfig({ ...validPartner, allowedOrigins: ['https://a.example', 'https://a.example'] }).ok).toBe(
      false,
    );
  });

  test('las URL de tienda son https y sin credenciales', () => {
    for (const url of [
      'http://t.example/a',
      'https://u:p@t.example/a',
      'javascript:alert(1)',
      '//t.example/a',
      'https://t.example/a b',
      'https://',
    ]) {
      const p = clone(validPartner);
      p.skus = { 'optica-ejemplo': { sku: 'A', url, label: 'Ver' } };
      expect(parsePartnerConfig(p).ok, url).toBe(false);
    }
  });

  test('límites de longitud y textos sin marcado ni control', () => {
    const p = clone(validPartner);
    p.name = 'x'.repeat(81);
    expect(parsePartnerConfig(p).ok).toBe(false);
    for (const t of ['<b>hola</b>', 'dos\nlíneas', 'a\u0000b', '   ']) {
      expect(parsePartnerConfig({ ...validPartner, texts: { title: t } }).ok, t).toBe(false);
    }
    const sku = clone(validPartner);
    sku.skus = { 'optica-ejemplo': { sku: 'S'.repeat(65), url: 'https://t.example/a', label: 'Ver' } };
    expect(parsePartnerConfig(sku).ok).toBe(false);
  });

  test('el tema solo admite claves conocidas y colores #rrggbb (nada de CSS libre)', () => {
    for (const theme of [
      { accent: 'red' },
      { accent: '#fff' },
      { accent: 'url(https://evil.example/x)' },
      { accent: '#0b5cad; background:url(x)' },
      { fondo: '#ffffff' },
    ])
      expect(parsePartnerConfig({ ...validPartner, theme }).ok, JSON.stringify(theme)).toBe(false);
  });

  test('el tema debe cumplir contraste AA en los pares que fija', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(parsePartnerConfig({ ...validPartner, theme: { text: '#bbbbbb', surface: '#ffffff' } }).ok).toBe(false);
    expect(parsePartnerConfig({ ...validPartner, theme: { text: '#bbbbbb' } }).ok).toBe(true); // sin par, no se puede medir
  });

  test('rechaza campos desconocidos y la clave de SKU debe ser un slug', () => {
    expect(parsePartnerConfig({ ...validPartner, apiKey: 'secreto' }).ok).toBe(false);
    const p = clone(validPartner);
    p.skus = { 'No Es Slug': { sku: 'A', url: 'https://t.example/a', label: 'Ver' } };
    expect(parsePartnerConfig(p).ok).toBe(false);
  });
});

describe('EmbedMessageSchema (postMessage v1)', () => {
  const tag = { origen: 'taller6mm-banco', v: 1 } as const;
  const salientes = [
    { ...tag, type: 'ready', catalogEpoch: '0123456789abcdef', platformSlug: 'm4-ejemplo' },
    { ...tag, type: 'build-changed', build: validBuild, verdict: 'desconocido', nodeVerdicts: [] },
    { ...tag, type: 'go-to-shop', partSlug: 'optica-ejemplo', sku: 'TF-1', url: 'https://t.example/a' },
    { ...tag, type: 'add-to-cart', partSlug: 'optica-ejemplo', sku: 'TF-1', url: 'https://t.example/a' },
    { ...tag, type: 'resize', height: 640 },
  ];
  const entrantes = [
    { ...tag, type: 'hello' },
    { ...tag, type: 'set-build', build: validBuild },
    { ...tag, type: 'set-theme', theme: { accent: '#0b5cad' } },
  ];

  test('`sin_piezas` es un estado del montaje, nunca el veredicto de una pieza', () => {
    const base = { ...tag, type: 'build-changed', build: validBuild };
    expect(parseOutgoingEmbedMessage({ ...base, verdict: 'sin_piezas', nodeVerdicts: [] }).ok).toBe(true);
    const nodeVerdicts = [{ nodeId: '01TEST00000000000000000001', verdict: 'sin_piezas' }];
    expect(parseOutgoingEmbedMessage({ ...base, verdict: 'compatible', nodeVerdicts }).ok).toBe(false);
  });

  test('acepta los 5 mensajes salientes y los 3 entrantes', () => {
    for (const m of salientes) expect(issuesOf(parseOutgoingEmbedMessage(m)), m.type).toBe('');
    for (const m of entrantes) expect(issuesOf(parseIncomingEmbedMessage(m)), m.type).toBe('');
    for (const m of [...salientes, ...entrantes]) expect(parseEmbedMessage(m).ok, m.type).toBe(true);
  });

  test('un saliente no vale como entrante y al revés (el socio no puede suplantar al Banco)', () => {
    for (const m of salientes) expect(parseIncomingEmbedMessage(m).ok, m.type).toBe(false);
    for (const m of entrantes) expect(parseOutgoingEmbedMessage(m).ok, m.type).toBe(false);
  });

  test('sin la etiqueta de origen, con otra versión o con campos extra se rechaza', () => {
    const m = entrantes[1] as Record<string, unknown>;
    const { origen: _o, ...sinOrigen } = m;
    expect(parseIncomingEmbedMessage(sinOrigen).ok).toBe(false);
    expect(parseIncomingEmbedMessage({ ...m, origen: 'otro' }).ok).toBe(false);
    expect(parseIncomingEmbedMessage({ ...m, v: 2 }).ok).toBe(false);
    expect(parseIncomingEmbedMessage({ ...m, extra: 1 }).ok).toBe(false);
    expect(parseIncomingEmbedMessage({ ...tag, type: 'desconocido' }).ok).toBe(false);
    for (const basura of [null, 'hello', 3, [], undefined]) expect(parseEmbedMessage(basura).ok).toBe(false);
  });

  test('resize acota la altura a un entero razonable', () => {
    for (const height of [-1, 1.5, MAX_EMBED_HEIGHT + 1, Number.NaN, '600'])
      expect(parseOutgoingEmbedMessage({ ...tag, type: 'resize', height }).ok, String(height)).toBe(false);
    expect(parseOutgoingEmbedMessage({ ...tag, type: 'resize', height: MAX_EMBED_HEIGHT }).ok).toBe(true);
  });

  test('go-to-shop y add-to-cart exigen URL https sin credenciales', () => {
    for (const url of [
      'http://t.example/a',
      'javascript:alert(1)',
      'https://u:p@t.example/a',
      'https:t.example/a', // `URL` lo arregla solo; el cargador del socio exige `https://` y lo tiraría sin avisar
      'https:\\\\t.example/a',
      'https://t.example\\@otro.example/a',
    ])
      expect(parseOutgoingEmbedMessage({ ...salientes[2], url }).ok, url).toBe(false);
  });

  test('set-build con un build inválido o set-theme con CSS libre se rechazan', () => {
    expect(
      parseIncomingEmbedMessage({ ...tag, type: 'set-build', build: { ...validBuild, schemaVersion: 9 } }).ok,
    ).toBe(false);
    expect(parseIncomingEmbedMessage({ ...tag, type: 'set-theme', theme: { accent: 'expression(alert(1))' } }).ok).toBe(
      false,
    );
  });
});
