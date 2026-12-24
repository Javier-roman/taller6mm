// Estabilidad entre versiones del catálogo (plan B3, criterio 4 de «configurador perfecto»). Un build guardado o compartido
// lleva el `catalogEpoch` con el que se hizo. Se comprueba SIEMPRE, también con el mismo epoch: la huella es pública y cualquiera
// puede escribir un enlace (o un `set-build`) que la lleve junto a piezas inventadas.
//   - se CONSERVA todo lo que sigue existiendo (las piezas se referencian por slug estable, ADR-0012);
//   - lo que ya no existe se quita Y SE AVISA («pieza retirada»), junto con lo que colgaba de ello: nunca se sustituye por
//     otra pieza parecida ni se inventa nada;
//   - el build pasa a llevar el epoch actual (el motor lo evaluará contra el catálogo de hoy y marcará `epochMatches`).
import type { BuildNode, BuildTree, CatalogSnapshot } from '@taller6mm/compat';

export interface RetiredNode {
  nodeId: string;
  partSlug: string;
  /** `retirada`: la pieza ya no está en el catálogo. `huerfana`: su padre se retiró y no puede quedarse colgando. */
  reason: 'retirada' | 'huerfana';
}

export interface Reconciliation {
  build: BuildTree;
  /** El build se hizo con otro catálogo (el aviso «el catálogo ha cambiado» se enseña aunque no se pierda nada). */
  epochChanged: boolean;
  retired: RetiredNode[];
  /** La réplica o la plataforma raíz ya no existen: no hay forma honesta de conservar el build. */
  rootRetired: boolean;
}

export function reconcileWithCatalog(build: BuildTree, snapshot: CatalogSnapshot): Reconciliation {
  const epochChanged = build.catalogEpoch !== snapshot.catalogEpoch;
  const rootRetired =
    build.root.platformSlug !== snapshot.platform.slug ||
    !snapshot.replicas.some((r) => r.slug === build.root.replicaSlug);
  if (rootRetired) return { build, epochChanged, retired: [], rootRetired: true };

  const parts = new Set(snapshot.parts.map((p) => p.slug));
  const retired: RetiredNode[] = [];
  const kept: BuildNode[] = [];
  const keptIds = new Set<string>();
  // Los padres van antes que los hijos: una pasada decide todo.
  for (const n of build.nodes) {
    if (!parts.has(n.partSlug)) retired.push({ nodeId: n.id, partSlug: n.partSlug, reason: 'retirada' });
    else if (n.parentId !== 'root' && !keptIds.has(n.parentId))
      retired.push({ nodeId: n.id, partSlug: n.partSlug, reason: 'huerfana' });
    else {
      kept.push(n);
      keptIds.add(n.id);
    }
  }
  // Nada que cambiar: el mismo objeto, para no apuntar un paso de historial.
  if (!epochChanged && retired.length === 0) return { build, epochChanged, retired, rootRetired: false };
  return {
    build: { ...build, catalogEpoch: snapshot.catalogEpoch, nodes: kept },
    epochChanged,
    retired,
    rootRetired: false,
  };
}
