// Arranque común del entorno (página propia y embebido): almacén + motor real + escena + montaje en la URL (`#b=…`). No guarda
// nada en el navegador: el montaje vive en el fragmento de la dirección, que nunca llega al servidor.
import { buildToFragment, readFragment } from '@taller6mm/banco';
import { type BancoStore, createBancoStore } from '@taller6mm/banco/store';
import { evaluate } from '@taller6mm/compat';
import { type Entorno, montarEntorno, type OpcionesEntorno } from './entorno';
import {
  CAJA_PIEZA,
  CAJA_REPLICA,
  MANIFIESTO,
  PLATAFORMAS_CON_PLANTILLA,
  REPLICAS_ILUSTRADAS,
  urlLamina,
} from './laminas';

const ERRORES_URL: Record<string, string> = {
  'demasiado-grande': 'El enlace del montaje es demasiado largo y se ha ignorado.',
  formato: 'El enlace del montaje no es válido y se ha ignorado.',
  'version-no-soportada': 'El enlace se creó con otra versión del Banco y no se puede abrir.',
  contrato: 'El enlace del montaje no cumple el formato y se ha ignorado.',
};

export interface Arranque {
  store: BancoStore;
  entorno: Entorno;
  /** Avisos de la lectura del enlace, para enseñarlos al pintar. */
  avisos: string[];
}

/** Carga el montaje de la dirección en el almacén (si lo hay) y devuelve el aviso que toque. */
export function leerUrl(store: BancoStore): string[] {
  const leido = readFragment(location.hash);
  if (leido.ok) store.load(leido.build);
  else if (leido.code !== 'vacio') return [ERRORES_URL[leido.code] ?? 'El enlace del montaje se ha ignorado.'];
  return [];
}

/** Avisos tras alinear el montaje con el catálogo actual (piezas retiradas, catálogo más nuevo). */
export function alinear(store: BancoStore): string[] {
  const rec = store.reconcile({ undoable: false });
  if (!rec) return [];
  const nombre = (slug: string) => store.$snapshot.get()?.parts.find((p) => p.slug === slug)?.name ?? slug;
  const avisos: string[] = [];
  if (rec.epochChanged) avisos.push('El catálogo ha cambiado desde que se creó este montaje.');
  for (const r of rec.retired) avisos.push(`Pieza retirada del catálogo: ${nombre(r.partSlug)}.`);
  if (rec.rootRetired) avisos.push('La réplica de este montaje ya no está en el catálogo.');
  return avisos;
}

export function arrancar(
  raiz: HTMLElement,
  extra: Pick<OpcionesEntorno, 'tienda' | 'enlace' | 'alCambiar' | 'ficticio'>,
): Arranque {
  const store = createBancoStore({ evaluator: evaluate });
  const avisos = leerUrl(store);
  const entorno = montarEntorno(raiz, {
    ...extra,
    store,
    evaluar: evaluate,
    manifiesto: MANIFIESTO,
    url: urlLamina,
    replicasIlustradas: REPLICAS_ILUSTRADAS,
    plantillas: PLATAFORMAS_CON_PLANTILLA,
    cajaPieza: CAJA_PIEZA,
    cajaReplica: CAJA_REPLICA,
    cargar3d: () => import('./vista3d'),
    alCambiar: (build, informe) => {
      history.replaceState(history.state, '', buildToFragment(build));
      extra.alCambiar?.(build, informe);
    },
  });
  return { store, entorno, avisos };
}

export const raizBanco = (): HTMLElement => {
  const raiz = document.querySelector('[data-banco]');
  if (!raiz) throw new Error('falta el entorno del Banco');
  return raiz as unknown as HTMLElement;
};
