import type { BuildTree, CatalogSnapshot } from '@taller6mm/compat';
import { contrastRatio } from '@taller6mm/ui/contraste';
import { colors } from '@taller6mm/ui/tokens';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildAkBasica,
  buildM4Basica,
  buildM4Optica,
  resolverEjemplo,
  snapshotAk,
  snapshotM4,
} from '../src/fixtures.ts';
import { renderVista2D } from '../src/index.ts';
import { estructura, infracciones } from './helpers.ts';

const sinResolutor = () => null;
const casos = [
  ['m4-basica', snapshotM4, buildM4Basica],
  ['m4-optica-guardamanos', snapshotM4, buildM4Optica],
  ['ak-basica', snapshotAk, buildAkBasica],
] as const;

const nodoBase = {
  id: '01JFZ00000000000000000B000',
  parentId: 'root',
  slotKey: 'rail.top',
  partSlug: 'optica-ejemplo',
};
const conNodos = (nodes: BuildTree['nodes']): BuildTree => ({ ...buildM4Basica, nodes });
const conPartes = (parts: CatalogSnapshot['parts']): CatalogSnapshot => ({ ...snapshotM4, parts });

describe('renderVista2D · miniaturas de referencia', () => {
  it.each(casos)('%s', async (nombre, snap, build) => {
    const { svg } = renderVista2D(snap, build, resolverEjemplo);
    await expect(svg).toMatchFileSnapshot(`./__snapshots__/${nombre}.svg`);
  });
});

describe('renderVista2D · estructura y honestidad', () => {
  it('es determinista: misma entrada, mismos bytes', () => {
    for (const [, snap, build] of casos) {
      expect(renderVista2D(snap, build, resolverEjemplo).svg).toBe(renderVista2D(snap, build, resolverEjemplo).svg);
    }
  });

  it('una capa por pieza (réplica + nodos), en orden de lectura', () => {
    for (const [, snap, build] of casos) {
      const r = renderVista2D(snap, build, resolverEjemplo);
      expect(r.pieces).toHaveLength(build.nodes.length + 1);
      expect(r.svg.match(/data-pieza="/g)).toHaveLength(r.pieces.length);
      expect(r.pieces.map((p) => p.slug)).toEqual([build.root.replicaSlug, ...build.nodes.map((n) => n.partSlug)]);
    }
  });

  it('pinta por planos: lo cercano y las ópticas van después de la carcasa y del guardamanos', () => {
    const r = renderVista2D(snapshotM4, buildM4Optica, resolverEjemplo);
    const pos = (i: number) => r.svg.indexOf(`id="b2d-pz${i}"`);
    const guardamanos = r.pieces.findIndex((p) => p.slug === 'guardamanos-ejemplo');
    const optica = r.pieces.findIndex((p) => p.slug === 'optica-ejemplo');
    const linterna = r.pieces.findIndex((p) => p.slug === 'linterna-ejemplo');
    expect(pos(0)).toBeLessThan(pos(guardamanos));
    expect(pos(guardamanos)).toBeLessThan(pos(linterna));
    expect(pos(linterna)).toBeLessThan(pos(optica));
    expect(r.pieces[optica]?.capa).toBeGreaterThan(r.pieces[guardamanos]?.capa ?? 99);
  });

  it('sin ilustración: marcador rotulado, nivel T0, nunca otra pieza', () => {
    const r = renderVista2D(snapshotM4, buildM4Optica, sinResolutor);
    expect(r.pieces.every((p) => p.nivel === 'T0' && !p.ilustrada)).toBe(true);
    expect(r.svg).toContain('sin ilustración todavía');
    expect(r.svg).toContain('stroke-dasharray="6 4"');
  });

  it('el nivel sale del snapshot, no del resolutor', () => {
    const base = snapshotM4.parts.find((p) => p.slug === 'optica-ejemplo');
    if (!base) throw new Error('fixture');
    const nodos = conNodos([nodoBase]).nodes;
    const T2 = { kind: 'render', level: 'T2', license: 'own', attribution: null, derivation: null } as const;
    const esq = { kind: 'esquematica', level: 'T0' } as const;
    const nivelCon = (view2d: typeof T2 | typeof esq, res: typeof resolverEjemplo) =>
      renderVista2D(
        conPartes(snapshotM4.parts.map((p) => (p.slug === base.slug ? { ...p, view2d } : p))),
        conNodos(nodos),
        res,
      ).pieces[1]?.nivel;
    expect(nivelCon(T2, resolverEjemplo)).toBe('T2');
    // El snapshot dice «esquemática»: aunque el resolutor entregue dibujo, no se sube de T0.
    expect(nivelCon(esq, resolverEjemplo)).toBe('T0');
    // El snapshot dice T2 pero no hay ilustración: se enseña el marcador, T0.
    expect(nivelCon(T2, sinResolutor)).toBe('T0');
  });

  it('solo pregunta al resolutor por lo que el catálogo declara como `render`', () => {
    const pedidos: string[] = [];
    const r = renderVista2D(snapshotM4, buildM4Optica, (slug) => {
      pedidos.push(slug);
      return resolverEjemplo(slug);
    });
    const conRender = snapshotM4.parts.filter((p) => p.view2d.kind === 'render').map((p) => p.slug);
    expect(pedidos.length).toBeGreaterThan(0);
    expect(pedidos.every((s) => conRender.includes(s))).toBe(true);
    // Las demás son marcador con aviso, aunque el resolutor tuviera un dibujo para ellas.
    const sinDibujo = r.pieces.filter((p) => p.nodoId !== 'root' && !p.ilustrada).map((p) => p.nodoId);
    expect(sinDibujo).toHaveLength(2);
    expect(r.avisos.filter((a) => a.codigo === 'sin-ilustracion').map((a) => a.nodoId)).toEqual(sinDibujo);
  });

  it('claves heredadas (`__proto__`, `constructor`) y slugs sin forma de slug no se cuelan', () => {
    for (const slotKey of ['__proto__', 'constructor', 'toString.x']) {
      const r = renderVista2D(snapshotM4, conNodos([{ ...nodoBase, slotKey }]), resolverEjemplo);
      expect(r.avisos.map((a) => a.codigo)).toContain('ranura-sin-ancla');
      expect(r.svg).not.toContain('NaN');
      expect(r.svg).not.toContain('undefined');
    }
    const raro = renderVista2D(snapshotM4, conNodos([{ ...nodoBase, partSlug: '__proto__' }]), resolverEjemplo);
    expect(raro.svg).toContain('data-pieza="pieza-no-valida"');
  });

  it('pieza fuera del catálogo: marcador, aviso y la capa sigue existiendo', () => {
    const r = renderVista2D(snapshotM4, conNodos([{ ...nodoBase, partSlug: 'pieza-retirada' }]), resolverEjemplo);
    expect(r.pieces).toHaveLength(2);
    expect(r.pieces[1]).toMatchObject({ nivel: 'T0', ilustrada: false });
    expect(r.avisos.map((a) => a.codigo)).toContain('pieza-desconocida');
  });

  it('avisos: plataforma o catálogo distintos, índice fuera del raíl, ranura sin ancla, resolutor que falla', () => {
    const otra: BuildTree = {
      ...conNodos([
        { ...nodoBase, placement: { railSlotIndex: 900 } },
        { ...nodoBase, id: '01JFZ00000000000000000B001', slotKey: 'ranura.inventada' },
      ]),
      catalogEpoch: 'ffffffffffffffff',
      root: { platformSlug: 'otra', replicaSlug: 'marca-m4-ejemplo' },
    };
    const r = renderVista2D(snapshotM4, otra, () => {
      throw new Error('boom');
    });
    const codigos = r.avisos.map((a) => a.codigo);
    expect(codigos).toEqual(
      expect.arrayContaining([
        'plataforma-distinta',
        'catalogo-distinto',
        'indice-fuera-de-rail',
        'ranura-sin-ancla',
        'resolutor-fallo',
      ]),
    );
    expect(r.pieces).toHaveLength(3);
  });

  it('avisa de solapes en la misma ranura', () => {
    const dos = conNodos([
      { ...nodoBase, placement: { railSlotIndex: 3 } },
      { ...nodoBase, id: '01JFZ00000000000000000B001', placement: { railSlotIndex: 4 } },
    ]);
    expect(renderVista2D(snapshotM4, dos, sinResolutor).avisos.map((a) => a.codigo)).toContain('solape');
  });

  it('plataforma desconocida: perfil genérico con aviso, sin silueta inventada', () => {
    const snap: CatalogSnapshot = { ...snapshotM4, platform: { ...snapshotM4.platform, slug: 'plataforma-rara' } };
    const build: BuildTree = { ...buildM4Basica, root: { ...buildM4Basica.root, platformSlug: 'plataforma-rara' } };
    const r = renderVista2D(snap, build, sinResolutor);
    expect(r.avisos.map((a) => a.codigo)).toContain('perfil-generico');
    expect(r.svg).toContain('data-perfil="generico"');
  });

  it('cero cotas: ningún número seguido de mm ni leyendas de medida', () => {
    for (const [, snap, build] of casos) {
      const { svg } = renderVista2D(snap, build, resolverEjemplo);
      expect(/\d\s*(mm|cm)\b/i.test(svg)).toBe(false);
      expect(svg).toContain('sin cotas');
    }
  });

  it('el bbox de cada pieza está dentro de la lámina', () => {
    for (const [, snap, build] of casos) {
      for (const p of renderVista2D(snap, build, resolverEjemplo).pieces) {
        expect(p.bbox.x).toBeGreaterThanOrEqual(0);
        expect(p.bbox.y).toBeGreaterThanOrEqual(0);
        expect(p.bbox.x + p.bbox.w).toBeLessThanOrEqual(1200);
        expect(p.bbox.y + p.bbox.h).toBeLessThanOrEqual(470);
      }
    }
  });
});

describe('renderVista2D · accesibilidad', () => {
  it('imagen con título y descripción enlazados, orden de lectura y sin animación', () => {
    const { svg } = renderVista2D(snapshotM4, buildM4Optica, resolverEjemplo);
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-labelledby="b2d-t b2d-d"');
    expect(svg).toContain('lang="es"');
    expect(svg).toMatch(/<title id="b2d-t">[^<]+<\/title>/);
    const desc = /<desc id="b2d-d">([^<]*)<\/desc>/.exec(svg)?.[1] ?? '';
    expect(desc.indexOf('Pieza 1:')).toBeLessThan(desc.indexOf('Pieza 2:'));
    expect(desc).toContain('nivel T0 ilustrativa');
    expect(svg).not.toMatch(/<animate|<set |@keyframes|transition/);
    // Cada pieza lleva su título y descripción (tooltip y modo «grupo»).
    expect(svg.match(/<g id="b2d-pz\d+"[^>]*><title>/g)).toHaveLength(8);
  });

  it('modo grupo: la raíz es un grupo y cada pieza una imagen', () => {
    const { svg } = renderVista2D(snapshotM4, buildM4Basica, resolverEjemplo, { accesibilidad: 'grupo' });
    expect(svg).toContain('role="group"');
    expect(svg.match(/role="img"/g)).toHaveLength(4);
  });

  it('contraste AA de los pares de texto usados', () => {
    const pares: [string, string, number][] = [
      [colors['tinta-papel'], colors.papel, 4.5],
      [colors.acero, colors.papel, 4.5],
      [colors['tinta-papel'], colors.hueso, 4.5],
      [colors.acero, colors.hueso, 4.5],
      [colors.hueso, colors['negro-pavonado'], 4.5],
      // Tema oscuro (por defecto): texto principal y secundario sobre la lámina, chip y rótulo.
      [colors.hueso, colors.carbon, 4.5],
      [colors.niebla, colors.carbon, 4.5],
      [colors.hueso, colors.grafito, 4.5],
      [colors['negro-pavonado'], colors.hueso, 4.5],
      [colors['tinta-papel'], colors.hueso, 4.5],
    ];
    for (const [fg, bg, min] of pares) expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(min);
  });
});

describe('renderVista2D · tema', () => {
  it('oscuro por defecto y claro por opción, con la misma estructura y las mismas piezas', () => {
    const oscuro = renderVista2D(snapshotM4, buildM4Optica, resolverEjemplo);
    const claro = renderVista2D(snapshotM4, buildM4Optica, resolverEjemplo, { tema: 'claro' });
    expect(oscuro.svg).toContain(`fill="${colors.carbon}"`);
    expect(oscuro.svg).not.toContain(
      `<rect width="1200" height="${oscuro.svg.match(/viewBox="0 0 1200 ([\d.]+)"/)?.[1]}" fill="${colors.papel}"`,
    );
    expect(claro.svg).toContain(`fill="${colors.papel}"`);
    expect(claro.pieces).toEqual(oscuro.pieces);
    expect(infracciones(claro.svg)).toEqual([]);
  });

  it('un tema desconocido cae en el oscuro', () => {
    const r = renderVista2D(snapshotM4, buildM4Basica, sinResolutor, { tema: 'rojo' as never });
    expect(r.svg).toContain(`fill="${colors.carbon}"`);
  });
});

describe('renderVista2D · seguridad', () => {
  it('prefijo de ids: nada colisiona entre dos SVG y todos los ids lo llevan', () => {
    const a = renderVista2D(snapshotM4, buildM4Optica, resolverEjemplo, { idPrefix: 'uno-' }).svg;
    const b = renderVista2D(snapshotM4, buildM4Optica, resolverEjemplo, { idPrefix: 'dos-' }).svg;
    const ids = (s: string) => [...s.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1] ?? '');
    expect(ids(a).every((i) => i.startsWith('uno-'))).toBe(true);
    expect(ids(b).every((i) => i.startsWith('dos-'))).toBe(true);
    expect(new Set(ids(a)).size).toBe(ids(a).length);
    // Un prefijo no válido se ignora (no entra a un atributo).
    expect(renderVista2D(snapshotM4, buildM4Basica, resolverEjemplo, { idPrefix: '"><script>' }).svg).toContain(
      'id="b2d-t"',
    );
  });

  it('el texto del catálogo se escapa', () => {
    const feo = '<script>alert(1)</script> "x" & onload=1';
    const snap = conPartes(snapshotM4.parts.map((p) => (p.slug === 'optica-ejemplo' ? { ...p, name: feo } : p)));
    const { svg } = renderVista2D(snap, conNodos([nodoBase]), resolverEjemplo);
    expect(svg).not.toContain('<script');
    expect(infracciones(svg)).toEqual([]);
  });

  it('propiedad: fragmentos y nombres hostiles nunca producen elementos o atributos prohibidos', () => {
    const hostil = fc.oneof(
      fc.string(),
      fc.constantFrom(
        '<svg viewBox="0 0 10 10"><script>alert(1)</script></svg>',
        '<svg viewBox="0 0 10 10" onload="x()"><rect width="1" height="1"/></svg>',
        '<svg viewBox="0 0 10 10"><use href="https://e.example/x.svg#a"/></svg>',
        '<svg viewBox="0 0 10 10"><foreignObject><iframe/></foreignObject></svg>',
        '<svg viewBox="0 0 10 10"><rect width="1" height="1" fill="url(https://e.example/a)"/></svg>',
        '<svg viewBox="0 0 10 10"><rect width="1" height="1" fill="#abc"/></svg>',
      ),
      fc
        .tuple(fc.string(), fc.string())
        .map(([a, b]) => `<svg viewBox="0 0 10 10">${a}<rect width="1" height="1"/>${b}</svg>`),
    );
    fc.assert(
      fc.property(hostil, fc.string(), fc.string(), fc.string(), (fragmento, nombre, nombreReplica, nivel) => {
        const feo = { kind: 'render', level: nivel, license: 'own', attribution: null, derivation: null };
        const snap = conPartes(
          snapshotM4.parts.map((p) =>
            p.slug === 'optica-ejemplo' ? { ...p, name: nombre, view2d: feo as unknown as typeof p.view2d } : p,
          ),
        );
        const sinReplica: CatalogSnapshot = {
          ...snap,
          replicas: [{ ...(snap.replicas[0] as CatalogSnapshot['replicas'][number]), name: nombreReplica }],
        };
        const { svg, pieces } = renderVista2D(sinReplica, conNodos([nodoBase]), () => fragmento);
        expect(infracciones(svg)).toEqual([]);
        const todos = [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
        expect(new Set(todos).size).toBe(todos.length);
        expect(pieces).toHaveLength(2);
        // Réplica ausente: el slug que llega sin validar tampoco rompe nada.
        const fuera = renderVista2D(
          snap,
          { ...conNodos([nodoBase]), root: { ...buildM4Basica.root, replicaSlug: nombre } },
          () => fragmento,
        );
        expect(infracciones(fuera.svg)).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });
});

describe('renderVista2D · casos límite', () => {
  const REPLICA =
    '<svg viewBox="0 0 100 40"><defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient></defs><rect width="100" height="40" fill="url(#g)"/></svg>';
  const ids = (s: string) => [...s.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1] ?? '');

  it('réplica con ilustración: ids únicos, aviso propio y capas coherentes', () => {
    const resolutor = (slug: string) => (slug === 'marca-m4-ejemplo' ? REPLICA : resolverEjemplo(slug));
    const RENDER = { kind: 'render', level: 'T0', license: 'own', attribution: null, derivation: null } as const;
    const snap = { ...snapshotM4, replicas: snapshotM4.replicas.map((x) => ({ ...x, view2d: RENDER })) };
    const r = renderVista2D(snap, buildM4Optica, resolutor);
    expect(new Set(ids(r.svg)).size).toBe(ids(r.svg).length);
    expect(r.avisos.map((a) => a.codigo)).toContain('ilustracion-replica');
    expect(r.avisos.map((a) => a.codigo)).not.toContain('ranura-sin-ancla');
    expect(r.pieces).toHaveLength(8);
    expect(r.pieces[0]?.ilustrada).toBe(true);
  });

  it('nombres de 64 caracteres: la leyenda los recorta y el nombre completo sigue en pieces y en el título', () => {
    const largo = 'N'.repeat(63) + 'Z';
    const snap = conPartes(snapshotM4.parts.map((p) => (p.slug === 'optica-ejemplo' ? { ...p, name: largo } : p)));
    const r = renderVista2D(snap, conNodos([nodoBase]), sinResolutor);
    expect(r.pieces[1]?.titulo.startsWith('NNNN')).toBe(true);
    expect(r.svg).toContain(`>${'N'.repeat(38)}…</text>`);
    expect(r.svg).toContain('<title>1. ' + 'N'.repeat(63));
  });

  it('un nivel inventado en un snapshot sin validar se queda en T0 y no llega al atributo', () => {
    const feo = { kind: 'render', level: 'T9" onload="x', license: 'own', attribution: null, derivation: null };
    const snap = conPartes(
      snapshotM4.parts.map((p) =>
        p.slug === 'optica-ejemplo' ? { ...p, view2d: feo as unknown as typeof p.view2d } : p,
      ),
    );
    const r = renderVista2D(snap, conNodos([nodoBase]), resolverEjemplo);
    expect(r.pieces[1]?.nivel).toBe('T0');
    expect(infracciones(r.svg)).toEqual([]);
  });

  it('un perfil no válido en las opciones se ignora', () => {
    const r = renderVista2D(snapshotM4, buildM4Basica, sinResolutor, { perfil: '__proto__' as never });
    expect(r.svg).toContain('data-perfil="ar"');
  });
});

describe('renderVista2D · rendimiento', () => {
  const doce: BuildTree = conNodos([
    { id: '01JFZ00000000000000000C001', parentId: 'root', slotKey: 'stock', partSlug: 'culata-ejemplo' },
    { id: '01JFZ00000000000000000C002', parentId: 'root', slotKey: 'magazine', partSlug: 'cargador-ejemplo' },
    { id: '01JFZ00000000000000000C003', parentId: 'root', slotKey: 'handguard', partSlug: 'guardamanos-ejemplo' },
    {
      id: '01JFZ00000000000000000C004',
      parentId: 'root',
      slotKey: 'optic',
      partSlug: 'optica-ejemplo',
      placement: { railSlotIndex: 6 },
    },
    {
      id: '01JFZ00000000000000000C005',
      parentId: '01JFZ00000000000000000C003',
      slotKey: 'rail.side.l',
      partSlug: 'linterna-ejemplo',
      placement: { railSlotIndex: 2 },
    },
    {
      id: '01JFZ00000000000000000C006',
      parentId: '01JFZ00000000000000000C003',
      slotKey: 'foregrip',
      partSlug: 'empunadura-ejemplo',
      placement: { railSlotIndex: 12 },
    },
    { id: '01JFZ00000000000000000C007', parentId: 'root', slotKey: 'muzzle', partSlug: 'bocacha-ejemplo' },
    { id: '01JFZ00000000000000000C008', parentId: 'root', slotKey: 'magnifier', partSlug: 'optica-ejemplo' },
    {
      id: '01JFZ00000000000000000C009',
      parentId: '01JFZ00000000000000000C003',
      slotKey: 'light',
      partSlug: 'linterna-ejemplo',
    },
    {
      id: '01JFZ00000000000000000C010',
      parentId: '01JFZ00000000000000000C003',
      slotKey: 'rail.bottom',
      partSlug: 'linterna-ejemplo',
    },
    { id: '01JFZ00000000000000000C011', parentId: 'root', slotKey: 'backup_sight.front', partSlug: 'optica-ejemplo' },
    { id: '01JFZ00000000000000000C012', parentId: 'root', slotKey: 'grip', partSlug: 'culata-ejemplo' },
  ]);

  it('12 piezas: SVG sin ilustraciones < 150 KB y con ilustraciones razonable', () => {
    expect(renderVista2D(snapshotM4, doce, sinResolutor).svg.length).toBeLessThan(150 * 1024);
    expect(renderVista2D(snapshotM4, doce, resolverEjemplo).svg.length).toBeLessThan(150 * 1024);
  });

  it('12 piezas: < 8 ms (mediana tras calentar)', () => {
    for (let i = 0; i < 30; i++) renderVista2D(snapshotM4, doce, resolverEjemplo);
    // La mejor de cuatro medianas: en el CI corren muchos paquetes a la vez, y la carga ajena solo puede sumar tiempo.
    const medianas = Array.from({ length: 4 }, () => {
      const t: number[] = [];
      for (let i = 0; i < 40; i++) {
        const t0 = performance.now();
        renderVista2D(snapshotM4, doce, resolverEjemplo);
        t.push(performance.now() - t0);
      }
      return t.sort((a, b) => a - b)[20] ?? 99;
    });
    expect(Math.min(...medianas)).toBeLessThan(8);
  });

  it('con 128 nodos no se descontrola', () => {
    const muchos = conNodos(
      Array.from({ length: 128 }, (_, i) => ({
        id: `01JFZ0000000000000000${String(i).padStart(5, '0')}`,
        parentId: 'root',
        slotKey: 'rail.top',
        partSlug: 'optica-ejemplo',
        placement: { railSlotIndex: i % 40 },
      })),
    );
    const r = renderVista2D(snapshotM4, muchos, resolverEjemplo);
    expect(r.pieces).toHaveLength(129);
    expect(estructura(r.svg).length).toBeLessThan(2_000_000);
  });
});

describe('renderVista2D · legibilidad', () => {
  const nodo = (n: number, slotKey: string) => ({
    id: `01JEXTRA00000000000000${String(n).padStart(4, '0')}`,
    parentId: 'root' as const,
    slotKey,
    partSlug: 'optica-ejemplo',
  });
  // Seis piezas en la misma ranura: el peor caso para los globos numerados.
  const apretada: BuildTree = {
    ...buildM4Optica,
    nodes: [...buildM4Optica.nodes, ...[1, 2, 3, 4, 5, 6].map((n) => nodo(n, 'muzzle'))],
  };

  it.each([buildM4Basica, buildM4Optica, apretada])('ningún texto baja de 14', (build) => {
    const { svg } = renderVista2D(snapshotM4, build, resolverEjemplo);
    const tallas = [...svg.matchAll(/font-size="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(tallas.length).toBeGreaterThan(0);
    expect(Math.min(...tallas)).toBeGreaterThanOrEqual(14);
  });

  it('los globos numerados no se tapan entre ellos ni con varias piezas en la misma ranura', () => {
    const { svg } = renderVista2D(snapshotM4, apretada, resolverEjemplo, { leyenda: false });
    const c = [...svg.matchAll(/<circle cx="([-\d.]+)" cy="([-\d.]+)" r="11"/g)].map((m) => [
      Number(m[1]),
      Number(m[2]),
    ]);
    expect(c).toHaveLength(apretada.nodes.length);
    for (const [i, a] of c.entries())
      for (const b of c.slice(i + 1))
        expect(Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0))).toBeGreaterThanOrEqual(22);
  });
});

describe('helpers de comprobación (que de verdad detectan)', () => {
  it('infracciones() marca lo prohibido', () => {
    expect(infracciones('<svg><script>x</script></svg>')).not.toEqual([]);
    expect(infracciones('<svg><rect onload="x()"/></svg>')).not.toEqual([]);
    expect(infracciones('<svg><use href="https://e.example/a"/></svg>')).not.toEqual([]);
    expect(infracciones('<svg><rect fill="url(https://e.example/a)"/></svg>')).not.toEqual([]);
    expect(infracciones('<svg><foreignObject/></svg>')).not.toEqual([]);
    expect(infracciones('<svg><g><use href="#a"/></g></svg>')).toEqual([]);
  });
});
