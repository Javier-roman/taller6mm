// Adaptador reactivo para las islas (nanostores, ~1 KB gz): una capa fina sobre el núcleo puro. Aquí vive la única E/S del
// paquete: la generación de ids (reloj y `crypto`), que se puede inyectar para los tests. Toda la lógica está en el núcleo.
import type { BuildTree, CatalogSnapshot } from '@taller6mm/compat';
import { atom, computed, type ReadableAtom } from 'nanostores';
import {
  applyAction,
  applyActions,
  type BuildAction,
  type BuildState,
  emptyBuild,
  type ReduceResult,
} from './actions.ts';
import type { EvaluationReport, Evaluator } from './evaluator.ts';
import { canRedo, canUndo, commit, createHistory, type History, redo, replacePresent, undo } from './history.ts';
import { type Reconciliation, reconcileWithCatalog } from './reconcile.ts';
import {
  availableSlots,
  type BuildNotices,
  noticesOf,
  type SlotView,
  type ViewMode,
  type ViewsAvailable,
  vistasDisponibles,
} from './selectors.ts';
import { randomUlid } from './ulid.ts';

export interface BancoStoreOptions {
  evaluator: Evaluator;
  /** Generador de ids de nodo. Por defecto, ULID con `crypto`. */
  newId?: () => string;
}

export interface BancoStore {
  readonly $build: ReadableAtom<BuildState | null>;
  readonly $snapshot: ReadableAtom<CatalogSnapshot | null>;
  readonly $canUndo: ReadableAtom<boolean>;
  readonly $canRedo: ReadableAtom<boolean>;
  /** Informe del motor; `null` sin build o sin catálogo, o si el evaluador falló (`$evaluatorFailed`). */
  readonly $report: ReadableAtom<EvaluationReport | null>;
  readonly $evaluatorFailed: ReadableAtom<boolean>;
  readonly $notices: ReadableAtom<BuildNotices | null>;
  readonly $slots: ReadableAtom<SlotView[]>;
  readonly $views: ReadableAtom<ViewsAvailable | null>;
  /** Vista pedida por el usuario (se conserva al deshacer y al editar). */
  readonly $viewRequested: ReadableAtom<ViewMode>;
  /** Vista que de verdad se enseña: la pedida si está disponible; si no, 2D (el build no se toca). */
  readonly $activeView: ReadableAtom<ViewMode>;
  /** Último resultado de reconciliar con el catálogo (avisos de «pieza retirada»). */
  readonly $reconciliation: ReadableAtom<Reconciliation | null>;
  newId(): string;
  start(platformSlug: string, replicaSlug: string): void;
  /** Carga un build (URL, socio, almacenamiento) y REINICIA el historial. */
  load(build: BuildTree): void;
  dispatch(action: BuildAction): ReduceResult;
  /** Varias acciones como UN paso de historial (cambiar una pieza por otra, montar con su adaptador). O todas o ninguna. */
  transact(actions: readonly BuildAction[]): ReduceResult;
  undo(): void;
  redo(): void;
  setSnapshot(snapshot: CatalogSnapshot): void;
  setView(view: ViewMode): void;
  /** Alinea el build con el catálogo actual. `undoable: false` (carga inicial) no apunta paso de historial. */
  reconcile(options?: { undoable?: boolean }): Reconciliation | null;
}

export function createBancoStore(options: BancoStoreOptions): BancoStore {
  const newId = options.newId ?? randomUlid;
  const $history = atom<History<BuildState> | null>(null);
  const $snapshot = atom<CatalogSnapshot | null>(null);
  const $viewRequested = atom<ViewMode>('2d');
  const $reconciliation = atom<Reconciliation | null>(null);

  const $build = computed($history, (h) => h?.present ?? null);
  const $canUndo = computed($history, (h) => (h ? canUndo(h) : false));
  const $canRedo = computed($history, (h) => (h ? canRedo(h) : false));

  // El evaluador es código inyectado: si lanza, la interfaz sigue viva y lo dice (nunca un veredicto inventado).
  const $evaluation = computed([$snapshot, $build], (snapshot, build) => {
    if (!snapshot || !build) return { report: null, failed: false };
    try {
      return { report: options.evaluator(snapshot, build), failed: false };
    } catch {
      return { report: null, failed: true };
    }
  });
  const $report = computed($evaluation, (e) => e.report);
  const $evaluatorFailed = computed($evaluation, (e) => e.failed);
  const $notices = computed($report, (r) => (r ? noticesOf(r) : null));
  const $slots = computed([$snapshot, $build], (s, b) => (s && b ? availableSlots(s, b) : []));
  const $views = computed([$snapshot, $build], (s, b) => (s && b ? vistasDisponibles(s, b) : null));
  const $activeView = computed([$viewRequested, $views], (requested, views) =>
    requested === '3d' && views?.['3d'].available ? '3d' : '2d',
  );

  const knownParts = (): ReadonlySet<string> | undefined => {
    const s = $snapshot.get();
    return s ? new Set(s.parts.map((p) => p.slug)) : undefined;
  };

  return {
    $build,
    $snapshot,
    $canUndo,
    $canRedo,
    $report,
    $evaluatorFailed,
    $notices,
    $slots,
    $views,
    $viewRequested,
    $activeView,
    $reconciliation,
    newId,
    start(platformSlug, replicaSlug) {
      const epoch = $snapshot.get()?.catalogEpoch ?? '0'.repeat(16);
      $history.set(createHistory(emptyBuild(epoch, platformSlug, replicaSlug)));
      $reconciliation.set(null);
    },
    load(build) {
      $history.set(createHistory(build));
      $reconciliation.set(null);
    },
    dispatch(action) {
      const h = $history.get();
      if (!h) return { ok: false, error: 'nodo-inexistente' };
      const known = knownParts();
      const r = applyAction(h.present, action, known ? { knownParts: known } : {});
      if (r.ok) $history.set(commit(h, r.state));
      return r;
    },
    transact(actions) {
      const h = $history.get();
      if (!h) return { ok: false, error: 'nodo-inexistente' };
      const known = knownParts();
      const r = applyActions(h.present, actions, known ? { knownParts: known } : {});
      if (r.ok) $history.set(commit(h, r.state));
      return r;
    },
    undo() {
      const h = $history.get();
      if (h) $history.set(undo(h));
    },
    redo() {
      const h = $history.get();
      if (h) $history.set(redo(h));
    },
    setSnapshot(snapshot) {
      $snapshot.set(snapshot);
    },
    setView(view) {
      $viewRequested.set(view);
    },
    reconcile(opts = {}) {
      const h = $history.get();
      const s = $snapshot.get();
      if (!h || !s) return null;
      const result = reconcileWithCatalog(h.present, s);
      $reconciliation.set(result);
      if (!result.rootRetired) {
        const next = opts.undoable === false ? replacePresent(h, result.build) : commit(h, result.build);
        $history.set(next);
      }
      return result;
    },
  };
}
