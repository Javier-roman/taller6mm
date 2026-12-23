// Isla de /embed/banco: el entorno del Banco dentro de la página de un socio. Aquí solo está lo propio del embebido: revalidar la
// configuración, el tema de la tienda, el puente `postMessage` y la carga del catálogo. Pinta SOLO con `textContent` y no guarda
// nada en el navegador: el montaje vive en la URL del iframe (`#b=…`).
import { createEmbedBridge, type EmbedBridge, themeToCssVars } from '@taller6mm/banco';
import {
  type CatalogSnapshot,
  type PartnerConfig,
  parseCatalogSnapshot,
  parsePartnerConfig,
  SlugSchema,
} from '@taller6mm/compat';
import type { ConfigEmbebido } from '../../lib/embed-banco';
import { alinear, arrancar, raizBanco } from './entorno/arranque';
import { aplicarTema } from './entorno/tema';

/** Plataforma del catálogo ficticio (`entorno/demo.ts`). */
const PLATAFORMA_EJEMPLO = 'm4-ejemplo';

function leerConfig(): ConfigEmbebido | null {
  try {
    const raw: unknown = JSON.parse(document.getElementById('banco-config')?.textContent ?? '');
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

async function cargarCatalogo(plataforma: string, ejemplo: boolean): Promise<CatalogSnapshot> {
  // Tienda de demostración (nunca en producción: `cargarSocios` la descarta): catálogo de ejemplo, marcado como tal.
  if (ejemplo) return (await import('./entorno/demo')).catalogoDemo();
  const r = await fetch(`/api/v1/banco/catalogo?plataforma=${encodeURIComponent(plataforma)}`, { credentials: 'omit' });
  if (!r.ok) throw new Error('http');
  const parsed = parseCatalogSnapshot(await r.json());
  if (!parsed.ok) throw new Error('contrato');
  return parsed.value;
}

async function main(): Promise<void> {
  const raiz = raizBanco();
  const config = leerConfig();
  const socio = config?.socio as Pick<PartnerConfig, 'skus' | 'theme' | 'texts'> | undefined;

  let puente: EmbedBridge | null = null;
  const { store, entorno, avisos } = arrancar(raiz, {
    ...(socio && {
      tienda: {
        etiqueta: socio.texts.shopLabel ?? 'Ir a la tienda',
        tiene: (slug: string) => Object.hasOwn(socio.skus, slug),
        pide: (slug: string) => void puente?.requestShop('go-to-shop', slug),
      },
    }),
    ficticio: () => store.$snapshot.get()?.platform.slug === PLATAFORMA_EJEMPLO,
    alCambiar: (build, informe) => {
      if (informe) puente?.notifyBuildChanged(build, informe);
    },
  });
  if (!config || !socio)
    return entorno.error('El configurador no está bien instalado', 'La configuración de la tienda no es válida.');

  const { ejemplo } = config;
  const tema = (t: PartnerConfig['theme']) => {
    for (const [k, v] of Object.entries(themeToCssVars(t))) document.documentElement.style.setProperty(k, v);
    aplicarTema(raiz, t);
  };
  tema(socio.theme);

  // Puente con la página del socio: solo responde a `hello` de un origen permitido (ver packages/banco/src/bridge.ts).
  const permitida = (slug: string) => config.socio.platforms.length === 0 || config.socio.platforms.includes(slug);
  const bridge = createEmbedBridge({
    allowedOrigins: config.origenes,
    skus: socio.skus,
    baseTheme: socio.theme,
    post: (m, to) => window.parent.postMessage(m, to),
    onSetBuild: (b) => {
      if (!permitida(b.root.platformSlug)) return;
      store.load(b);
      // Puede llegar antes que el catálogo o ser de otra plataforma: entonces primero se carga el suyo.
      if (store.$snapshot.get()?.platform.slug === b.root.platformSlug) entorno.listo(alinear(store));
      else void cargar(b.root.platformSlug);
    },
    onSetTheme: tema,
    catalogEpoch: () => store.$snapshot.get()?.catalogEpoch ?? '0000000000000000',
    platformSlug: () => store.$build.get()?.root.platformSlug ?? config.plataforma,
  });
  puente = bridge;
  // El alto que se pide depende SOLO del ancho (la escena es 16:10): así no hay bucle entre el iframe y su contenido.
  const avisarAlto = () => bridge.notifyResize(Math.min(960, Math.max(640, Math.round(raiz.clientWidth / 1.6))));
  new ResizeObserver(avisarAlto).observe(raiz);
  window.addEventListener('message', (ev) => {
    // Defensa en profundidad: el puente también lo comprueba, pero aquí se corta antes de tocar nada.
    if (ev.source !== window.parent || !config.origenes.includes(ev.origin)) return;
    if (bridge.receive({ origin: ev.origin, data: ev.data, fromParent: true }) === 'handled') avisarAlto();
  });

  // Si llegan dos peticiones seguidas (la de la página y un montaje de la tienda), solo pinta la última.
  let turno = 0;
  async function cargar(plataforma: string): Promise<void> {
    const mio = ++turno;
    let catalogo: CatalogSnapshot;
    try {
      catalogo = await cargarCatalogo(plataforma, ejemplo && plataforma === PLATAFORMA_EJEMPLO);
    } catch {
      if (mio === turno)
        entorno.error(
          'No se ha podido cargar el catálogo',
          'Inténtalo de nuevo en unos minutos.',
          () => void cargar(plataforma),
        );
      return;
    }
    if (mio !== turno) return;
    store.setSnapshot(catalogo);
    entorno.listo([...avisos.splice(0), ...alinear(store)]);
  }

  const inicial = SlugSchema.safeParse(store.$build.get()?.root.platformSlug ?? config.plataforma);
  if (!inicial.success)
    return entorno.error('Falta elegir la plataforma', 'La tienda no ha indicado qué réplicas enseñar.');
  if (!permitida(inicial.data))
    return entorno.error('Plataforma no disponible', 'Esta tienda no trabaja con la plataforma de este montaje.');
  await cargar(inicial.data);
}

void main();
