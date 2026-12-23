// Qué piezas se ofrecen para una ranura y qué dice el motor de cada una ANTES de montarla. Lógica pura: el veredicto sale
// siempre del evaluador (aquí no se decide si algo encaja), con el build que quedaría al poner la pieza.
import type { BuildAction, BuildState, EvaluationReport, Evaluator, NodeEvaluation } from '@taller6mm/banco';
import type { CatalogSnapshot } from '@taller6mm/compat';

type Parte = CatalogSnapshot['parts'][number];

export interface Candidata {
  parte: Parte;
  evaluacion: NodeEvaluation | null;
  montada: boolean;
}

/** Id fijo del nodo hipotético: nunca sale de aquí (solo existe en el build que se evalúa). */
const HIPOTESIS = '01JFZZZZZZZZZZZZZZZZZZZZZZ';
const ORDEN_VEREDICTO = [
  'compatible',
  'compatible_con_adaptador',
  'requiere_modificacion',
  'desconocido',
  'incompatible',
] as const;

const claseEncaja = (clase: string, ranura: string) => ranura === clase || ranura.startsWith(`${clase}.`);

/** Lo que ocupa una ranura de la réplica: el nodo raíz, la pieza final que se ve y los adaptadores que hay entre medias. */
export function ocupante(build: BuildState, ranura: string) {
  const primero = build.nodes.find((n) => n.parentId === 'root' && n.slotKey === ranura);
  if (!primero) return null;
  let visible = primero;
  const adaptadores: string[] = [];
  for (;;) {
    // El adaptador puede ofrecer su ranura con el nombre de la clase: `rail.side` dentro de `rail.side.l`.
    const hijo = build.nodes.find((n) => n.parentId === visible.id && claseEncaja(n.slotKey, ranura));
    if (!hijo) return { primero, visible, adaptadores };
    adaptadores.push(visible.partSlug);
    visible = hijo;
  }
}

/** Piezas que tiene sentido enseñar en una ranura: las que declaran montarse ahí y las que no declaran nada (su familia lo sugiere). */
export function partesPara(snapshot: CatalogSnapshot, ranura: string): Parte[] {
  const adaptadores = new Set(snapshot.adapters.map((a) => a.partSlug));
  return snapshot.parts.filter((p) => {
    if (adaptadores.has(p.slug)) return false; // un adaptador se propone con la pieza que lo necesita
    const suyos = snapshot.mounts.filter((m) => m.partSlug === p.slug);
    return suyos.length > 0 ? suyos.some((m) => claseEncaja(m.slotClass, ranura)) : p.familySlug === ranura;
  });
}

/** Build que quedaría al montar `partSlug` en `ranura` en lugar de lo que haya. */
export function conPieza(build: BuildState, ranura: string, partSlug: string, id = HIPOTESIS): BuildState {
  const fuera = new Set<string>();
  const actual = ocupante(build, ranura);
  if (actual) fuera.add(actual.primero.id);
  // Los hijos van siempre después de su padre: una pasada basta.
  for (const n of build.nodes) if (fuera.has(n.parentId)) fuera.add(n.id);
  return {
    ...build,
    nodes: [...build.nodes.filter((n) => !fuera.has(n.id)), { id, parentId: 'root', slotKey: ranura, partSlug }],
  };
}

export function candidatas(
  snapshot: CatalogSnapshot,
  build: BuildState,
  ranura: string,
  evaluar: Evaluator,
  informe: EvaluationReport | null,
): Candidata[] {
  const puesta = ocupante(build, ranura)?.visible;
  const lista = partesPara(snapshot, ranura).map((parte): Candidata => {
    if (puesta?.partSlug === parte.slug)
      return { parte, evaluacion: informe?.nodes.find((n) => n.nodeId === puesta.id) ?? null, montada: true };
    const r = evaluar(snapshot, conPieza(build, ranura, parte.slug));
    return { parte, evaluacion: r.nodes.find((n) => n.nodeId === HIPOTESIS) ?? null, montada: false };
  });
  const peso = (c: Candidata) => ORDEN_VEREDICTO.indexOf(c.evaluacion?.verdict ?? 'desconocido');
  return lista.sort((a, b) => peso(a) - peso(b));
}

/** Acciones (un solo paso de deshacer) para montar una pieza, con el adaptador propuesto si lo necesita. */
export function accionesMontar(
  snapshot: CatalogSnapshot,
  build: BuildState,
  ranura: string,
  partSlug: string,
  adaptadores: readonly string[],
  newId: () => string,
): BuildAction[] {
  const acciones: BuildAction[] = [];
  const actual = ocupante(build, ranura);
  if (actual) acciones.push({ type: 'remove-part', nodeId: actual.primero.id });
  let parentId = 'root';
  let slotKey = ranura;
  for (const a of adaptadores) {
    const nodeId = newId();
    acciones.push({ type: 'add-part', nodeId, parentId, slotKey, partSlug: a });
    parentId = nodeId;
    // La ranura que ofrece el adaptador puede llamarse de otra forma: manda el catálogo.
    slotKey = snapshot.slots.find((s) => s.owner.type === 'part' && s.owner.slug === a)?.slotKey ?? ranura;
  }
  acciones.push({ type: 'add-part', nodeId: newId(), parentId, slotKey, partSlug });
  return acciones;
}
