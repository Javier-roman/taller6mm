// Deshacer/rehacer (docs/03 §4): historial ilimitado EN LA SESIÓN (no se guarda; los estados comparten estructura, así que
// cuesta poca memoria). Es genérico y no sabe nada del Banco. El modo de vista (2D/3D) NO va aquí: cambiarlo no es un
// paso que se deshaga ni borra el futuro, y deshacer no cambia de vista.
export interface History<S> {
  readonly past: readonly S[];
  readonly present: S;
  readonly future: readonly S[];
}

export const createHistory = <S>(present: S): History<S> => ({ past: [], present, future: [] });

/** Apunta un paso nuevo. Si no cambia (misma referencia) devuelve el mismo historial. Un paso nuevo descarta el futuro. */
export function commit<S>(h: History<S>, next: S): History<S> {
  if (Object.is(next, h.present)) return h;
  return { past: [...h.past, h.present], present: next, future: [] };
}

export function undo<S>(h: History<S>): History<S> {
  const prev = h.past[h.past.length - 1];
  if (h.past.length === 0 || prev === undefined) return h;
  return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] };
}

export function redo<S>(h: History<S>): History<S> {
  const [next, ...rest] = h.future;
  if (next === undefined) return h;
  return { past: [...h.past, h.present], present: next, future: rest };
}

export const canUndo = <S>(h: History<S>) => h.past.length > 0;
export const canRedo = <S>(h: History<S>) => h.future.length > 0;

/** Sustituye el estado actual SIN apuntar un paso (por ejemplo, al reconciliar con el catálogo al cargar). */
export const replacePresent = <S>(h: History<S>, present: S): History<S> =>
  Object.is(present, h.present) ? h : { ...h, present };
