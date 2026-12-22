// Isla de /embed/banco (andamio de B4): conecta el estado del Banco con el DOM y con la página del socio. Pinta SOLO con
// `textContent` y atributos fijos (nunca HTML con datos externos) y no guarda nada en el navegador: el build vive en la URL
// del iframe (`#b=…`) y en la memoria. La interfaz visual definitiva sustituirá este archivo, no el estado ni el puente.
import { buildToFragment, createEmbedBridge, readFragment, themeToCssVars } from '@taller6mm/banco';
import { createBancoStore } from '@taller6mm/banco/store';
import {
  type BuildVerdict,
  type CatalogSnapshot,
  evaluate,
  type PartnerConfig,
  parseCatalogSnapshot,
  parsePartnerConfig,
  SlugSchema,
} from '@taller6mm/compat';
import type { ConfigEmbebido } from '../../lib/embed-banco';

// Sin `extends HTMLElement`: los tipos de Workers de la web redefinen `Element` y chocan con el DOM en el genérico.
const $ = <T = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`falta #${id}`);
  return el as unknown as T;
};

const VEREDICTO: Record<BuildVerdict, string> = {
  sin_piezas: 'Sin piezas: nada que comprobar',
  compatible: 'Compatible',
  compatible_con_adaptador: 'Compatible con adaptador',
  requiere_modificacion: 'Requiere modificación',
  incompatible: 'Incompatible',
  desconocido: 'No lo sé',
};
const CONFIANZA: Record<string, string> = { high: 'alta', medium: 'media', low: 'baja' };
const ERRORES_URL: Record<string, string> = {
  'demasiado-grande': 'El enlace del montaje es demasiado largo y se ha ignorado.',
  formato: 'El enlace del montaje no es válido y se ha ignorado.',
  'version-no-soportada': 'El enlace se creó con otra versión del Banco y no se puede abrir.',
  contrato: 'El enlace del montaje no cumple el formato y se ha ignorado.',
};

function leerConfig(): ConfigEmbebido | null {
  try {
    const raw: unknown = JSON.parse($('banco-config').textContent ?? '');
    const c = raw as ConfigEmbebido;
    // Se revalida con el contrato: la isla no se fía ni de lo que le dejó su propio servidor.
    const socio = parsePartnerConfig({
      schemaVersion: 1,
      allowedOrigins: c.origenes,
      ...c.socio,
      platforms: undefined,
    });
    return socio.ok ? c : null;
  } catch {
    return null;
  }
}

// Alto del contenido real (no del documento, que nunca baja del alto de la ventana del iframe).
const altoContenido = (): number => Math.ceil($('contenido').getBoundingClientRect().height);

async function main(): Promise<void> {
  const estado = $('banco-estado');
  const config = leerConfig();
  if (!config) {
    estado.textContent = 'No se pudo leer la configuración del configurador.';
    return;
  }
  const socio = config.socio as Pick<PartnerConfig, 'skus' | 'theme'>;
  const store = createBancoStore({ evaluator: evaluate });

  const aplicarTema = (t: PartnerConfig['theme']) => {
    for (const [k, v] of Object.entries(themeToCssVars(t))) document.documentElement.style.setProperty(k, v);
  };
  aplicarTema(socio.theme);

  // Puente con la página del socio: solo responde a `hello` de un origen permitido (ver packages/banco/src/bridge.ts).
  const bridge = createEmbedBridge({
    allowedOrigins: config.origenes,
    skus: socio.skus,
    post: (m, to) => window.parent.postMessage(m, to),
    onSetBuild: (b) => {
      if (config.socio.platforms.length > 0 && !config.socio.platforms.includes(b.root.platformSlug)) return;
      store.load(b);
      store.reconcile({ undoable: false });
    },
    onSetTheme: aplicarTema,
    catalogEpoch: () => store.$snapshot.get()?.catalogEpoch ?? '0000000000000000',
    platformSlug: () => store.$build.get()?.root.platformSlug ?? config.plataforma,
  });
  window.addEventListener('message', (ev) => {
    // Defensa en profundidad: el puente también lo comprueba, pero aquí se corta antes de tocar nada.
    if (ev.source !== window.parent || !config.origenes.includes(ev.origin)) return;
    bridge.receive({ origin: ev.origin, data: ev.data, fromParent: true });
  });

  // Build inicial desde la URL (si la hay).
  const leido = readFragment(location.hash);
  let aviso = '';
  if (leido.ok) store.load(leido.build);
  else if (leido.code !== 'vacio') aviso = ERRORES_URL[leido.code] ?? '';

  const plataforma = SlugSchema.safeParse(leido.ok ? leido.build.root.platformSlug : config.plataforma);
  if (!plataforma.success) {
    estado.textContent = 'Falta indicar la plataforma (parámetro «plataforma»).';
    return;
  }
  if (config.socio.platforms.length > 0 && !config.socio.platforms.includes(plataforma.data)) {
    estado.textContent = 'Esta plataforma no está disponible en esta tienda.';
    return;
  }

  let snapshot: CatalogSnapshot;
  try {
    const r = await fetch(`/api/v1/banco/catalogo?plataforma=${encodeURIComponent(plataforma.data)}`, {
      credentials: 'omit',
    });
    if (!r.ok) throw new Error('http');
    const parsed = parseCatalogSnapshot(await r.json());
    if (!parsed.ok) throw new Error('contrato');
    snapshot = parsed.value;
  } catch {
    estado.textContent = 'No se pudo cargar el catálogo. Inténtalo de nuevo en unos minutos.';
    return;
  }
  store.setSnapshot(snapshot);
  const rec = store.reconcile({ undoable: false });
  estado.textContent = '';
  $('banco-inicio').hidden = store.$build.get() !== null;
  $('banco-build').hidden = store.$build.get() === null;

  // --- Pintado --------------------------------------------------------------------------------------------------
  const selReplica = $<HTMLSelectElement>('sel-replica');
  for (const r of snapshot.replicas) selReplica.appendChild(new Option(r.name, r.slug));
  $('btn-empezar').addEventListener('click', () => {
    if (!selReplica.value) return;
    store.start(snapshot.platform.slug, selReplica.value);
  });

  const selPieza = $<HTMLSelectElement>('sel-pieza');
  for (const p of snapshot.parts) selPieza.appendChild(new Option(p.name, p.slug));
  const nombre = (slug: string) => snapshot.parts.find((p) => p.slug === slug)?.name ?? slug;

  const selRanura = $<HTMLSelectElement>('sel-ranura');
  // `click` y no `submit`: el iframe va con sandbox sin `allow-forms`, que cancelaría el envío del formulario.
  $('btn-anadir').addEventListener('click', () => {
    const [owner, slotKey] = selRanura.value.split('|');
    if (!owner || !slotKey || !selPieza.value) return;
    const r = store.dispatch({
      type: 'add-part',
      nodeId: store.newId(),
      parentId: owner,
      slotKey,
      partSlug: selPieza.value,
    });
    if (!r.ok) $('banco-aviso').textContent = 'No se pudo añadir la pieza.';
  });
  $('btn-deshacer').addEventListener('click', () => store.undo());
  $('btn-rehacer').addEventListener('click', () => store.redo());
  $('btn-2d').addEventListener('click', () => store.setView('2d'));
  $('btn-3d').addEventListener('click', () => store.setView('3d'));

  const li = (texto: string, ...botones: HTMLButtonElement[]) => {
    const el = document.createElement('li');
    el.appendChild(document.createTextNode(texto));
    for (const b of botones) el.appendChild(b);
    return el;
  };
  const boton = (texto: string, onClick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = texto;
    b.addEventListener('click', onClick);
    return b;
  };

  const pintar = () => {
    const build = store.$build.get();
    $('banco-inicio').hidden = build !== null;
    $('banco-build').hidden = build === null;
    if (!build) return;
    const report = store.$report.get();
    const views = store.$views.get();

    $<HTMLButtonElement>('btn-deshacer').disabled = !store.$canUndo.get();
    $<HTMLButtonElement>('btn-rehacer').disabled = !store.$canRedo.get();
    const activa = store.$activeView.get();
    $('btn-2d').setAttribute('aria-pressed', String(activa === '2d'));
    $('btn-3d').setAttribute('aria-pressed', String(activa === '3d'));
    $<HTMLButtonElement>('btn-3d').disabled = !views?.['3d'].available;
    const v = views?.[activa];
    $('banco-vistas').textContent = v
      ? `Vista ${activa.toUpperCase()}: fidelidad ${v.label ?? 'sin dato'}${v.level ? ` (${v.level})` : ''}.${
          views?.['3d'].available
            ? ''
            : ` 3D no disponible: falta modelo de ${views?.['3d'].missing.map((m) => m.name).join(', ')}.`
        }${v.credits.length > 0 ? ` Créditos: ${v.credits.join('; ')}.` : ''}`
      : '';

    const avisos: string[] = [];
    if (aviso) avisos.push(aviso);
    if (rec?.epochChanged) avisos.push('El catálogo ha cambiado desde que se creó este montaje.');
    for (const r of rec?.retired ?? []) avisos.push(`Pieza retirada del catálogo: ${r.partSlug}.`);
    if (rec?.rootRetired) avisos.push('La réplica de este montaje ya no está en el catálogo.');
    if (store.$evaluatorFailed.get()) avisos.push('No se pudo calcular la compatibilidad.');
    $('banco-aviso').textContent = avisos.join(' ');

    $('banco-global').textContent = report ? `Estado global: ${VEREDICTO[report.verdict]}.` : '';
    const lista = $('banco-lista');
    lista.replaceChildren(
      ...build.nodes.map((n) => {
        const nr = report?.nodes.find((x) => x.nodeId === n.id);
        const texto = `${nombre(n.partSlug)} → ${n.slotKey}: ${VEREDICTO[nr?.verdict ?? 'desconocido']}. ${nr?.reason ?? ''}${
          nr?.confidence ? ` (confianza ${CONFIANZA[nr.confidence]})` : ''
        } `;
        const botones = [boton('Quitar', () => store.dispatch({ type: 'remove-part', nodeId: n.id }))];
        if (Object.hasOwn(socio.skus, n.partSlug))
          botones.push(boton('Ir a la tienda', () => bridge.requestShop('go-to-shop', n.partSlug)));
        return li(texto, ...botones);
      }),
    );

    selRanura.replaceChildren(
      ...store.$slots
        .get()
        .filter((s) => s.free)
        .map(
          (s) =>
            new Option(
              `${s.slotKey}${s.ownerNodeId === 'root' ? '' : ` (de ${nombre(build.nodes.find((n) => n.id === s.ownerNodeId)?.partSlug ?? '')})`}`,
              `${s.ownerNodeId}|${s.slotKey}`,
            ),
        ),
    );

    $('banco-debug').textContent = JSON.stringify(
      {
        build,
        informe: report && { verdict: report.verdict, epochMatches: report.epochMatches, nodes: report.nodes },
        url: buildToFragment(build),
      },
      null,
      2,
    );
    history.replaceState(null, '', buildToFragment(build));
    if (report) bridge.notifyBuildChanged(build, report);
    requestAnimationFrame(() => bridge.notifyResize(altoContenido()));
  };

  for (const a of [store.$build, store.$report, store.$activeView, store.$canUndo, store.$canRedo]) a.listen(pintar);
  pintar();
  new ResizeObserver(() => bridge.notifyResize(altoContenido())).observe($('contenido'));
}

void main();
