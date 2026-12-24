import { applyActions } from '@taller6mm/banco';
import { contrastRatio, evaluate } from '@taller6mm/compat';
import { colors } from '@taller6mm/ui/tokens';
import { describe, expect, it } from 'vitest';
import { accionesMontar, candidatas, conPieza, ocupante, partesPara } from './candidatas';
import { catalogoDemo, montajeDemo } from './demo';
import { BANDEJA, type Caja, desplaza, ORDEN, ROTULOS, repartir, sitioDePrueba } from './geometria';
import { acentoLegible, textoSobre } from './tema';

const snap = catalogoDemo();
const ids = () => {
  let n = 0;
  return () => `01JFZ00000000000000000X${String(++n).padStart(3, '0')}`;
};

describe('candidatas de una ranura', () => {
  it('ofrece lo que se monta ahí y lo que no tiene datos, nunca los adaptadores sueltos', () => {
    expect(partesPara(snap, 'optic').map((p) => p.slug)).toEqual([
      'punto-rojo-tubular',
      'reflex-abierto',
      'mini-reflex',
      'prisma-compacto',
      'visor-anillas-11',
    ]);
  });

  it('el veredicto es el del motor y se ordena de lo que encaja a lo que no', () => {
    const build = montajeDemo('montada');
    const lista = candidatas(snap, build, 'optic', evaluate, evaluate(snap, build));
    expect(lista.map((c) => c.evaluacion?.verdict)).toEqual([
      'compatible',
      'compatible',
      'compatible_con_adaptador',
      'desconocido',
      'incompatible',
    ]);
    expect(lista.find((c) => c.montada)?.parte.slug).toBe('punto-rojo-tubular');
    expect(lista.every((c) => (c.evaluacion?.reason.length ?? 0) > 0)).toBe(true);
  });

  it('montar con adaptador es una sola tanda: sale la anterior, entra el adaptador y la pieza cuelga de él', () => {
    const build = montajeDemo('montada');
    const r = applyActions(build, accionesMontar(snap, build, 'optic', 'mini-reflex', ['montura-mini-reflex'], ids()));
    if (!r.ok) throw new Error(r.error);
    const quien = ocupante(r.state, 'optic');
    expect(quien?.primero.partSlug).toBe('montura-mini-reflex');
    expect(quien?.visible.partSlug).toBe('mini-reflex');
    expect(r.state.nodes.some((n) => n.partSlug === 'punto-rojo-tubular')).toBe(false);
    expect(evaluate(snap, r.state).verdict).toBe('compatible');
  });

  it('la pieza que cuelga de un adaptador se ve aunque su ranura se llame por la clase', () => {
    const nodo = (id: string, parentId: string, slotKey: string, partSlug: string) => ({
      id,
      parentId,
      slotKey,
      partSlug,
    });
    const build = {
      ...montajeDemo('base'),
      nodes: [
        nodo('01JF0000000000000000000001', 'root', 'rail.side.l', 'rail-mlok'),
        nodo('01JF0000000000000000000002', '01JF0000000000000000000001', 'rail.side', 'estuche'),
        nodo('01JF0000000000000000000003', '01JF0000000000000000000002', 'switch', 'interruptor'),
      ],
    };
    const quien = ocupante(build, 'rail.side.l');
    expect(quien?.visible.partSlug).toBe('estuche');
    expect(quien?.adaptadores).toEqual(['rail-mlok']);
  });

  it('el build hipotético quita también lo que colgaba de la pieza sustituida y no toca el original', () => {
    const build = montajeDemo('montada');
    const con = applyActions(
      build,
      accionesMontar(snap, build, 'optic', 'mini-reflex', ['montura-mini-reflex'], ids()),
    );
    if (!con.ok) throw new Error(con.error);
    const antes = structuredClone(con.state);
    const h = conPieza(con.state, 'optic', 'reflex-abierto');
    expect(h.nodes.filter((n) => n.slotKey === 'optic').map((n) => n.partSlug)).toEqual(['reflex-abierto']);
    expect(con.state).toEqual(antes);
  });
});

describe('geometría de la escena', () => {
  it('cada ranura de la réplica de ejemplo tiene rótulo y sitio en el orden de lectura', () => {
    expect([...ORDEN].sort()).toEqual(Object.keys(ROTULOS).sort());
    for (const s of snap.slots.filter((x) => x.owner.type === 'platform')) expect(ROTULOS[s.slotKey]).toBeDefined();
  });

  it('las piezas de la bandeja caben, van en orden y no se pisan', () => {
    for (const anchos of [[0.08], [0.07, 0.08], [0.07, 0.08, 0.05, 0.08, 0.22], Array(9).fill(0.12) as number[]]) {
      const xs = repartir(anchos).map((p) => p[0]);
      expect([...xs].sort((a, b) => a - b)).toEqual(xs);
      expect(Math.min(...xs)).toBeGreaterThan(BANDEJA.x0);
      expect(Math.max(...xs)).toBeLessThan(BANDEJA.x1);
    }
  });

  it('una pieza que se prueba no toca el ancla: queda apartada del lado que toca', () => {
    const cuerpo: Caja = [0.4, 0.7, 0.2, 0.1];
    const arriba = sitioDePrueba(cuerpo, [0.41, 0.27], 'optic');
    expect(arriba[1] + 0.05).toBeLessThan(0.27);
    const derecha = sitioDePrueba(cuerpo, [0.79, 0.35], 'muzzle');
    expect(derecha[0] - 0.1).toBeGreaterThan(0.79);
  });

  it('el desplazamiento lleva el centro del cuerpo al destino', () => {
    const [dx, dy] = desplaza({ archivo: 'x', caja: [0.3, 0.6, 0.4, 0.4], cuerpo: [0.4, 0.7, 0.2, 0.1] }, [0.2, 0.3]);
    expect([0.5 + dx, 0.75 + dy].map((v) => v.toFixed(6))).toEqual(['0.200000', '0.300000']);
  });
});

describe('tema del socio sobre el tapete', () => {
  it.each(['#0b5cad', '#000000', '#7a0019', '#ffd400', '#2e7d32'])('el acento %s se lee siempre', (acento) => {
    expect(contrastRatio(acentoLegible(acento, colors.grafito), colors.grafito)).toBeGreaterThanOrEqual(4.5);
  });
  it('un acento que ya se lee no se toca, y el texto del botón elige el que más contrasta', () => {
    expect(acentoLegible('#ffd400', colors.grafito)).toBe('#ffd400');
    expect(textoSobre('#ffd400', '#080c0f', '#efebe1')).toBe('#080c0f');
    expect(textoSobre('#0b5cad', '#080c0f', '#efebe1')).toBe('#efebe1');
  });
});
