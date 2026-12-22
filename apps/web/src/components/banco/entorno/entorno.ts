// Interfaz del entorno del Banco: une el estado (`@taller6mm/banco`), el motor y la escena. TypeScript a secas, sin framework: el
// embebido se descarga dentro de la web de una tienda y cada KB cuenta. Todo texto entra con `textContent`; nada de HTML.
import type { BuildState, EvaluationReport, Evaluator, NodeEvaluation } from '@taller6mm/banco';
import type { BancoStore } from '@taller6mm/banco/store';
import type { CatalogSnapshot } from '@taller6mm/compat';

type Parte = CatalogSnapshot['parts'][number];

import { accionesMontar, type Candidata, candidatas, ocupante } from './candidatas';
import { crearEscena } from './escena';
import {
  bordeHacia,
  centro,
  guia,
  type Manifiesto,
  ORDEN,
  type Punto,
  ROTULOS,
  repartir,
  sitioDePrueba,
} from './geometria';
import { icono } from './iconos';
import { CONFIANZA, FIDELIDAD, FUENTES, fecha, MONTAR, nombreRanura, SIN_ILUSTRAR, VEREDICTOS } from './textos';
import type { Vista3d } from './vista3d';

export interface OpcionesEntorno {
  store: BancoStore;
  evaluar: Evaluator;
  manifiesto: Manifiesto;
  url: (archivo: string) => string | null;
  replicasIlustradas: ReadonlySet<string>;
  cajaPieza: string;
  cajaReplica: string;
  /** Botón hacia la tienda del socio (solo embebido). */
  tienda?: { etiqueta: string; tiene: (slug: string) => boolean; pide: (slug: string) => void };
  /** Carga perezosa de la vista 3D (chunk aparte). */
  cargar3d?: () => Promise<{ crearVista3d: (host: HTMLElement, reducido: boolean) => Promise<Vista3d> }>;
  /** Se llama tras cada cambio del montaje. */
  alCambiar?: (build: BuildState, informe: EvaluationReport | null) => void;
  /** Enlace que se copia; sin él no hay botón. */
  enlace?: () => string;
}

export interface Entorno {
  /** Con el catálogo ya en el almacén: pinta. */
  listo(avisos?: readonly string[]): void;
  error(titulo: string, texto: string, reintentar?: () => void): void;
  /** Abre una ranura (y prueba una pieza): enlaces directos y demostración. */
  abrir(ranura: string, prueba?: string): void;
  verLista(si: boolean): void;
}

type Hijo = Node | string | null | false | undefined;
/** Añade al final. No usa `append`: los tipos de Workers le ponen a `Element` el suyo (HTMLRewriter), que no admite nodos. */
const mete = (padre: Node, ...hijos: (Node | string)[]) => {
  for (const h of hijos) padre.insertBefore(typeof h === 'string' ? document.createTextNode(h) : h, null);
};
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  clase: string | null,
  ...hijos: Hijo[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  for (const h of hijos) if (h) mete(e, h);
  return e;
}

export function montarEntorno(raiz: HTMLElement, o: OpcionesEntorno): Entorno {
  const { store, manifiesto } = o;
  const q = (s: string) => {
    const e = raiz.querySelector(`[data-${s}]`);
    if (!e) throw new Error(`falta data-${s}`);
    return e as unknown as HTMLElement;
  };
  const lamina = raiz.querySelector('.bt-lamina') as unknown as HTMLElement;
  const [zRanuras, zBandeja, zLista, zMargen, zMensaje, zVivo, zGuias] = [
    q('ranuras'),
    q('bandeja'),
    q('lista'),
    q('margen'),
    q('mensaje'),
    q('vivo'),
    q('guias'),
  ];
  const escena = crearEscena(raiz, manifiesto, o.url);
  const reducido = matchMedia('(prefers-reduced-motion: reduce)');

  let ranura: string | null = null;
  let prueba: string | null = null;
  let vuelo: string | null = null;
  let lista = false;
  let plena = false;
  let arrancado = false;
  let avisos: readonly string[] = [];
  let vista: Vista3d | null = null;
  let cargando3d = false;
  let opciones: Candidata[] = [];
  let sitios: Punto[] = [];

  /** Por debajo de esto los rótulos no caben sobre la escena: se pasa a la lista (mismo contenido, texto corrido). */
  const ANCHO_ESCENA = 896;
  const estrecho = () => raiz.clientWidth < ANCHO_ESCENA;
  let eraEstrecho = estrecho();

  const ancla = (r: string): Punto => {
    const a = manifiesto.anclas[r];
    return [a?.[0] ?? 0.5, a?.[1] ?? 0.4];
  };
  const girada = () => raiz.dataset['vista'] === '3d' && ranura === null && vista?.movida() === true;
  const anclaViva = (r: string): Punto => {
    const build = store.$build.get();
    const libre = build && !ocupante(build, r) ? ROTULOS[r]?.libre : undefined;
    // Los puntos de ranura vacía están tomados sobre la lámina: con la réplica girada manda el ancla del modelo.
    if (libre && !girada()) return libre;
    return (raiz.dataset['vista'] === '3d' && vista?.ancla(r)) || ancla(r);
  };
  let estabaGirada = false;
  /** En cada fotograma del 3D: las marcas siguen a la réplica; al volver a su sitio, vuelven los rótulos. */
  const seMueve = () => {
    const ahora = girada();
    if (ahora !== estabaGirada) {
      estabaGirada = ahora;
      pintar();
      return;
    }
    if (ahora)
      for (const li of zRanuras.children) {
        const e = li as unknown as HTMLElement;
        const [x, y] = anclaViva(e.dataset['ranura'] ?? '');
        e.style.setProperty('--x', x.toFixed(4));
        e.style.setProperty('--y', y.toFixed(4));
      }
    pintarGuias();
  };
  const parte = (slug: string) => store.$snapshot.get()?.parts.find((p) => p.slug === slug);
  const nombre = (slug: string) => parte(slug)?.name ?? slug;
  /**
   * ¿Las láminas y mallas horneadas son DE esta pieza? Hoy todas son genéricas y de ejemplo: un producto real que se llamara igual no
   * puede salir con nuestra forma, así que hace falta que la ficha lo diga, no que coincida el nombre.
   */
  const dibujada = (slug: string) => {
    const p = parte(slug);
    return p?.isDemo === true && p.view2d.kind === 'render';
  };
  const montadaDe = (slug: string) => (dibujada(slug) ? manifiesto.piezas[slug]?.montada : undefined);
  const decir = (t: string) => {
    zVivo.textContent = t;
  };

  // --- Piezas de texto comunes ----------------------------------------------------------------------------------

  /** Sin ilustración no hay nivel que dar: calificaría una imagen que no existe. */
  const nivel = (p: Parte) => {
    if (!dibujada(p.slug)) return null;
    const s = el('span', 'bt-t', p.level);
    s.title = `Fidelidad visual: ${FIDELIDAD[p.fidelity].toLowerCase()}`;
    mete(s, el('span', 'bt-oculto', ` ${FIDELIDAD[p.fidelity].toLowerCase()}`));
    return s;
  };
  /**
   * Unido al anillo por su línea: el nombre de la ranura, el nivel de la pieza puesta (nunca se esconde) y, si no encaja sin más, el
   * icono de su veredicto.
   */
  const marcaDeNivel = (p: Parte | undefined, e: NodeEvaluation | null, r: string) => {
    const s = el('span', 'bt-marca-nivel', nombreRanura(r), p && dibujada(p.slug) && el('span', 'bt-t', p.level));
    const [dx, dy] = ROTULOS[r]?.marca ?? [0, -56];
    s.style.setProperty('--ox', `${dx}px`);
    s.style.setProperty('--oy', `${dy}px`);
    if (dx < 0) s.dataset['lado'] = 'izquierda';
    if (e && e.verdict !== 'compatible') {
      const v = VEREDICTOS[e.verdict].icono;
      mete(s, el('span', `bt-v bt-v-${v}`, icono(v)));
    }
    s.setAttribute('aria-hidden', 'true');
    return s;
  };
  const veredicto = (e: NodeEvaluation | null, forma: 'corto' | 'titular') => {
    const v = VEREDICTOS[e?.verdict ?? 'desconocido'];
    return el('span', `bt-v bt-v-${v.icono}`, icono(v.icono), v[forma]);
  };
  /** El adaptador también es una pieza montada: se nombra, con su nivel. */
  const conAdaptadores = (slugs: readonly string[] | undefined) =>
    slugs?.length
      ? el(
          'span',
          'bt-nota',
          'con ',
          ...slugs.flatMap((s) => [nombre(s), ' ', parte(s) ? nivel(parte(s) as Parte) : null]),
        )
      : null;
  const sinIlustrar = (slug: string) => !dibujada(slug) && el('span', 'bt-nota', SIN_ILUSTRAR);
  const fuente = (e: NodeEvaluation | null) => {
    if (!e) return null;
    const trozos: string[] = [];
    // Un dato inventado no tiene ni confianza ni fecha de comprobación que enseñar.
    if (e.demo || e.source?.isDemo) return el('p', 'bt-fuente', 'Dato de ejemplo: nadie lo ha comprobado');
    if (e.source) {
      const sitios = new Set(e.source.sources.map((u) => new URL(u).hostname.replace(/^www\./, '')));
      trozos.push([FUENTES[e.source.kind] ?? 'fuente', ...sitios].join(', '));
    }
    if (e.confidence) trozos.push(`confianza ${CONFIANZA[e.confidence]}`);
    if (e.source?.checkedOn) trozos.push(`comprobado el ${fecha(e.source.checkedOn)}`);
    if (trozos.length === 0) trozos.push('Sin fuente: por eso no lo afirmamos');
    const t = trozos.join(' · ');
    return el('p', 'bt-fuente', t.charAt(0).toUpperCase() + t.slice(1));
  };
  const boton = (texto: string, foco: string, alPulsar: () => void, clase = 'bt-boton') => {
    const b = el('button', clase, texto);
    b.type = 'button';
    b.dataset['foco'] = foco;
    b.addEventListener('click', alPulsar);
    return b;
  };

  // --- Acciones -------------------------------------------------------------------------------------------------

  const abrir = (r: string | null, probar: string | null = null) => {
    ranura = r;
    prueba = probar;
    pintar();
    if (r && probar) anunciaPrueba();
  };
  const anunciaPrueba = () => {
    const c = opciones.find((x) => x.parte.slug === prueba);
    if (c)
      decir(
        `${c.parte.name}: ${VEREDICTOS[c.evaluacion?.verdict ?? 'desconocido'].titular}. ${c.evaluacion?.reason ?? ''}`,
      );
  };
  const montar = (r: string, slug: string) => {
    const snap = store.$snapshot.get();
    const build = store.$build.get();
    if (!snap || !build) return;
    const c = candidatas(snap, build, r, o.evaluar, store.$report.get()).find((x) => x.parte.slug === slug);
    const adaptadores =
      c?.evaluacion?.verdict === 'compatible_con_adaptador'
        ? (c.evaluacion.adapters?.[0]?.parts.map((p) => p.partSlug) ?? [])
        : [];
    const tieneLamina = montadaDe(slug) && manifiesto.piezas[slug]?.suelta;
    if (!reducido.matches && !lista && ranura === r && tieneLamina && raiz.dataset['vista'] === '2d') vuelo = slug;
    prueba = null;
    const res = store.transact(accionesMontar(snap, build, r, slug, adaptadores, () => store.newId()));
    if (!res.ok) {
      vuelo = null;
      decir('No se ha podido montar la pieza.');
      pintar();
      return;
    }
    if (vuelo) {
      setTimeout(() => {
        vuelo = null;
        pintar();
      }, 420);
    }
    decir(`${nombre(slug)}, montada. ${VEREDICTOS[c?.evaluacion?.verdict ?? 'desconocido'].titular}.`);
  };
  const quitar = (r: string) => {
    const build = store.$build.get();
    const quien = build && ocupante(build, r);
    if (!quien) return;
    store.dispatch({ type: 'remove-part', nodeId: quien.primero.id });
    decir(`${nombre(quien.visible.partSlug)}, fuera de la réplica.`);
  };
  const elegir = (c: Candidata) => {
    if (!ranura || c.montada) return;
    if (c.evaluacion?.verdict === 'compatible') montar(ranura, c.parte.slug);
    else {
      prueba = prueba === c.parte.slug ? null : c.parte.slug;
      pintar();
      anunciaPrueba();
    }
  };

  // --- Rótulos de ranura y veredicto ----------------------------------------------------------------------------

  const pintarRanuras = (build: BuildState, informe: EvaluationReport | null) => {
    const claves = ORDEN.filter((r) => store.$slots.get().some((s) => s.ownerNodeId === 'root' && s.slotKey === r));
    zRanuras.replaceChildren(
      ...claves.map((r) => {
        const puesto = ocupante(build, r);
        const quien = puesto?.visible;
        const p = quien && parte(quien.partSlug);
        const e = informe?.nodes.find((n) => n.nodeId === quien?.id) ?? null;
        const activa = ranura === r;
        const probada = activa ? opciones.find((c) => c.parte.slug === prueba) : undefined;
        const sitio = ROTULOS[r];
        const li = el('li', 'bt-ranura');
        li.dataset['ranura'] = r;
        if (activa) li.dataset['activa'] = '';
        // En reposo, todos los rótulos. Con una ranura abierta (o con la réplica girada en 3D), marcas sobre la réplica.
        const suelto = girada();
        const enMarca = suelto || (ranura !== null && !activa);
        li.toggleAttribute('data-marca', enMarca);
        const [x, y] = (enMarca ? anclaViva(r) : activa ? sitio?.abierto.en : sitio?.en) ?? [0, 0];
        li.style.setProperty('--x', String(x));
        li.style.setProperty('--y', String(y));
        if (activa) li.style.setProperty('--ancho', String(sitio?.abierto.ancho ?? 0.2));
        const b = el(
          'button',
          'bt-rotulo',
          el('span', p ? 'bt-marca' : 'bt-marca bt-marca-libre'),
          enMarca && marcaDeNivel(p, e, r),
          el('span', 'bt-rotulo-ranura', nombreRanura(r)),
          probada
            ? el('span', 'bt-rotulo-pieza', probada.parte.name, ' ', nivel(probada.parte))
            : p
              ? el('span', 'bt-rotulo-pieza', p.name, ' ', nivel(p))
              : el(
                  'span',
                  'bt-rotulo-pieza bt-vacia',
                  el('span', 'bt-mas'),
                  activa ? 'Elige una pieza' : 'Elegir pieza',
                ),
          !probada && conAdaptadores(puesto?.adaptadores),
          p && !probada && sinIlustrar(p.slug),
          !activa && e && e.verdict !== 'compatible' && veredicto(e, 'corto'),
        );
        b.type = 'button';
        b.dataset['foco'] = `ranura:${r}`;
        b.setAttribute('aria-expanded', String(activa));
        b.addEventListener('click', () => abrir(activa ? null : r));
        mete(li, b);
        if (activa && (probada || quien)) mete(li, detalle(r, probada, e, quien?.partSlug));
        return li;
      }),
    );
  };

  const detalle = (r: string, probada: Candidata | undefined, e: NodeEvaluation | null, puesta?: string) => {
    const ev = probada ? probada.evaluacion : e;
    const caja = el('div', 'bt-detalle', el('p', 'bt-titular', veredicto(ev, 'titular')));
    if (ev?.reason) mete(caja, el('p', 'bt-motivo', ev.reason));
    const f = fuente(ev);
    if (f) mete(caja, f);
    const acciones = el('div', 'bt-acciones');
    if (probada) {
      const adaptador = ev?.verdict === 'compatible_con_adaptador' ? ev.adapters?.[0]?.parts : undefined;
      const texto = MONTAR[ev?.verdict ?? 'desconocido'];
      // Solo se destaca lo que está comprobado: lo demás se puede montar, pero sin empujar a hacerlo.
      if (texto)
        mete(
          acciones,
          boton(
            texto,
            'montar',
            () => montar(r, probada.parte.slug),
            adaptador ? 'bt-boton bt-boton-principal' : 'bt-boton',
          ),
        );
      mete(
        acciones,
        boton('Dejarla en el banco', 'dejar', () => {
          prueba = null;
          pintar();
        }),
      );
    } else if (puesta) {
      if (o.tienda?.tiene(puesta))
        mete(
          acciones,
          boton(o.tienda.etiqueta, 'tienda', () => o.tienda?.pide(puesta), 'bt-boton bt-boton-principal'),
        );
      mete(
        acciones,
        boton('Quitar', 'quitar', () => quitar(r)),
      );
    }
    mete(caja, acciones);
    return caja;
  };

  // --- Bandeja: las piezas que caben en la ranura, tumbadas en el tapete -----------------------------------------

  const laminaDe = (slug: string) => (dibujada(slug) && manifiesto.piezas[slug]?.suelta ? slug : o.cajaPieza);

  const pintarBandeja = (build: BuildState) => {
    const vivas = new Set<string>();
    zBandeja.hidden = ranura === null;
    if (ranura) {
      const r = ranura;
      const texto = el(
        'div',
        'bt-bandeja-cabecera',
        el('h2', null, nombreRanura(r)),
        el('p', null, opciones.length === 1 ? '1 pieza en el banco' : `${opciones.length} piezas en el banco`),
        boton('Cerrar', 'cerrar', () => cerrar()),
      );
      const h2 = texto.firstElementChild;
      if (h2) h2.id = 'bt-bandeja-titulo';
      // Si alguna lleva nota, todas reservan esa línea: los nombres quedan a la misma altura.
      const hayNota = opciones.some((c) => !dibujada(c.parte.slug));
      const ul = el('ul', 'bt-piezas');
      opciones.forEach((c, i) => {
        const slug = c.parte.slug;
        const sitio = sitios[i] ?? [0.5, 0.78];
        const clave = `s:${r}:${slug}`;
        const enPrueba = prueba === slug;
        let destino: Punto = sitio;
        let estado: 'visible' | 'hueco' = c.montada ? 'hueco' : 'visible';
        const cuerpo = manifiesto.piezas[laminaDe(slug)]?.suelta?.penumbra?.cuerpo;
        if (vuelo === slug) {
          const m = montadaDe(slug)?.penumbra;
          if (m) destino = centro(m.cuerpo);
          estado = 'visible';
        } else if (enPrueba && cuerpo) destino = sitioDePrueba(cuerpo, ancla(r), r);
        if (escena.suelta(clave, laminaDe(slug), destino, estado)) vivas.add(clave);

        const li = el('li', 'bt-pieza');
        li.style.setProperty('--x', String(sitio[0]));
        li.style.setProperty('--w', String(Math.max((cuerpo?.[2] ?? 0.08) + 0.015, 0.12)));
        const b = el(
          'button',
          'bt-pieza-boton',
          el('span', 'bt-pieza-nombre', c.parte.name, ' ', nivel(c.parte)),
          c.montada
            ? el('span', 'bt-v', prueba ? 'Apartada mientras pruebas' : 'Puesta en la réplica')
            : veredicto(c.evaluacion, 'corto'),
          hayNota && el('span', 'bt-pieza-nota', dibujada(c.parte.slug) ? '\u00a0' : SIN_ILUSTRAR),
        );
        b.type = 'button';
        b.dataset['foco'] = `pieza:${slug}`;
        b.setAttribute('aria-pressed', String(c.montada || enPrueba));
        if (c.montada) b.setAttribute('aria-disabled', 'true');
        b.addEventListener('click', () => elegir(c));
        const mira = () => {
          if (!enPrueba && !c.montada) escena.realza(clave);
          if (!prueba) escena.foco([sitio[0], sitio[1] - 0.12]);
        };
        const deja = () => {
          escena.realza(null);
          enfocar();
        };
        b.addEventListener('pointerenter', mira);
        b.addEventListener('focus', mira);
        b.addEventListener('pointerleave', deja);
        b.addEventListener('blur', deja);
        mete(li, b);
        mete(ul, li);
      });
      zBandeja.replaceChildren(texto, ul);
    } else zBandeja.replaceChildren();

    // Piezas montadas que no se pueden dibujar puestas (no encajan o no tienen lámina): se quedan junto a su ranura.
    for (const { r, slug, en } of apartadas(build)) {
      const clave = `p:${r}:${slug}`;
      if (escena.suelta(clave, laminaDe(slug), en, 'visible')) vivas.add(clave);
    }
    escena.quitarSueltas(vivas);
  };

  /** Montadas que no se pueden dibujar en su sitio (en 2D y en 3D). Si en su ranura se está probando otra, se apartan del todo. */
  const apartadas = (build: BuildState) =>
    ORDEN.flatMap((r) => {
      const slug = ocupante(build, r)?.visible.partSlug;
      if (!slug || (ranura === r && prueba) || (montadaDe(slug) && !noEncaja(build, r))) return [];
      const cuerpo = manifiesto.piezas[laminaDe(slug)]?.suelta?.penumbra?.cuerpo;
      return cuerpo ? [{ r, slug, en: sitioDePrueba(cuerpo, ancla(r), r) }] : [];
    });
  const noEncaja = (build: BuildState, r: string) => {
    const id = ocupante(build, r)?.visible.id;
    return store.$report.get()?.nodes.find((n) => n.nodeId === id)?.verdict === 'incompatible';
  };

  const pintarFijas = (build: BuildState) => {
    escena.fija('base', manifiesto.base, 1);
    const puestas = new Set<string>();
    ORDEN.forEach((r, i) => {
      const slug = ocupante(build, r)?.visible.partSlug;
      const l = slug && montadaDe(slug);
      // Mientras se prueba otra en su ranura, la que estaba puesta se aparta; al dejarla, vuelve.
      if (slug && l && vuelo !== slug && !noEncaja(build, r) && !(ranura === r && prueba)) {
        puestas.add(slug);
        escena.fija(`m:${slug}`, l, 2 + i);
      }
    });
    for (const slug of Object.keys(manifiesto.piezas)) if (!puestas.has(slug)) escena.fija(`m:${slug}`, null);
  };

  /** Sin lámina propia no queda NADA de la réplica anterior: enseñar otra detrás de la lista sería hacerla pasar por esta. */
  const despejar = () => {
    escena.fija('base', null);
    for (const slug of Object.keys(manifiesto.piezas)) escena.fija(`m:${slug}`, null);
    escena.quitarSueltas(new Set());
    zRanuras.replaceChildren();
    zGuias.replaceChildren();
    zBandeja.hidden = true;
  };

  const enfocar = () => {
    const [x, y] = ranura ? ancla(ranura) : [0.43, 0.41];
    const p: Punto = [x + 0.02, y - 0.01];
    escena.foco(p);
    vista?.foco(p);
  };

  // --- Líneas guía ----------------------------------------------------------------------------------------------

  const pintarGuias = () => {
    const W = lamina.clientWidth;
    const H = lamina.clientHeight;
    if (!W || !H) return;
    zGuias.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const NS = 'http://www.w3.org/2000/svg';
    const trazos: SVGElement[] = [];
    for (const li of zRanuras.children) {
      const e = li as unknown as HTMLElement;
      const r = e.dataset['ranura'] ?? '';
      const sitio = ROTULOS[r];
      if (!sitio) continue;
      const pega = (d: string, x: number, y: number, clase: string) => {
        const linea = document.createElementNS(NS, 'path');
        linea.setAttribute('d', d);
        const punto = document.createElementNS(NS, 'circle');
        punto.setAttribute('cx', String(x));
        punto.setAttribute('cy', String(y));
        punto.setAttribute('r', '3');
        if (clase) for (const t of [linea, punto]) t.setAttribute('class', clase);
        trazos.push(linea, punto);
      };
      if ('marca' in e.dataset) {
        const [ax, ay] = anclaViva(r);
        const [x, y] = [ax * W, ay * H];
        const [dx, dy] = sitio.marca;
        pega(`M${x} ${y}L${x + dx} ${y + dy}`, x, y, '');
        continue;
      }
      const cuerpo =
        prueba && 'activa' in e.dataset ? manifiesto.piezas[laminaDe(prueba)]?.suelta?.penumbra?.cuerpo : undefined;
      // Probando una pieza, la línea va a la pieza; si no, a su ranura.
      const a = cuerpo
        ? bordeHacia(cuerpo, sitioDePrueba(cuerpo, ancla(r), r), [e.offsetLeft / W, e.offsetTop / H])
        : anclaViva(r);
      // Probando una pieza, la línea sale del nombre (lo primero que se lee); si no, del bloque entero, para no cruzar su texto.
      const texto = (cuerpo ? (e.firstElementChild ?? e) : e) as unknown as HTMLElement;
      const caja = [e.offsetLeft / W, e.offsetTop / H, texto.offsetWidth / W, texto.offsetHeight / H] as const;
      const [p, f] = guia(caja, a);
      pega(
        `M${p[0] * W} ${p[1] * H}L${f[0] * W} ${f[1] * H}`,
        f[0] * W,
        f[1] * H,
        'activa' in e.dataset ? 'bt-guia-activa' : '',
      );
    }
    zGuias.replaceChildren(...trazos);
  };

  // --- Margen impreso del tapete: acciones ----------------------------------------------------------------------

  const accion = (clave: string, ic: string, texto: string, alPulsar: () => void) => {
    const b = el('button', 'bt-accion', icono(ic), el('span', null, texto));
    b.type = 'button';
    b.dataset['foco'] = `accion:${clave}`;
    b.addEventListener('click', alPulsar);
    mete(zMargen, b);
    return b;
  };
  const bDeshacer = accion('deshacer', 'deshacer', 'Deshacer', () => store.undo());
  const bRehacer = accion('rehacer', 'rehacer', 'Rehacer', () => store.redo());
  const bLuz = accion('luz', 'luz', 'Más luz', () => {
    plena = !plena;
    pintar();
  });
  const b3d = o.cargar3d ? accion('3d', 'volumen', 'Vista 3D', () => void alternar3d()) : null;
  const bLista = accion('lista', 'lista', 'Ver como lista', () => {
    lista = !lista;
    pintar();
  });
  const pista = el('p', 'bt-pista');
  pista.id = 'bt-pista';
  if (o.enlace) {
    const b = accion('enlace', 'enlace', 'Copiar enlace', () => {
      const t = b.lastElementChild;
      void navigator.clipboard.writeText(o.enlace?.() ?? '').then(
        () => {
          if (t) t.textContent = 'Enlace copiado';
          decir('Enlace del montaje copiado.');
          setTimeout(() => {
            if (t) t.textContent = 'Copiar enlace';
          }, 2400);
        },
        () => decir('El navegador no deja copiar: copia la dirección de la página, que ya lleva el montaje.'),
      );
    });
  }
  mete(zMargen, pista);

  const alternar3d = async () => {
    if (store.$viewRequested.get() === '3d') return store.setView('2d');
    if (!store.$views.get()?.['3d'].available || !o.cargar3d || cargando3d) return;
    if (!vista) {
      cargando3d = true;
      pintar();
      try {
        const m = await o.cargar3d();
        vista = await m.crearVista3d(q('3d'), reducido.matches);
        vista.alMover(seMueve);
      } catch {
        vista = null;
        cargando3d = false;
        pista.textContent = 'La vista 3D no ha podido cargarse. Sigues en 2D.';
        decir(pista.textContent);
        pintar();
        return;
      }
      cargando3d = false;
    }
    store.setView('3d');
  };

  const pintarMargen = (enLista: boolean) => {
    zMargen.hidden = false;
    bDeshacer.disabled = !store.$canUndo.get();
    bRehacer.disabled = !store.$canRedo.get();
    bLuz.setAttribute('aria-pressed', String(plena));
    bLista.setAttribute('aria-pressed', String(enLista));
    const v = store.$views.get()?.['3d'];
    if (b3d) {
      const activa = store.$activeView.get() === '3d' && vista !== null;
      b3d.setAttribute('aria-pressed', String(activa));
      b3d.setAttribute('aria-disabled', String(!v?.available || enLista));
      b3d.setAttribute('aria-describedby', pista.id);
      const t = b3d.lastElementChild;
      if (t) t.textContent = cargando3d ? 'Preparando el 3D…' : 'Vista 3D';
      const faltan = v?.missing.map((m) => m.name).join(', ');
      if (!cargando3d)
        pista.textContent =
          v && !v.available
            ? `Sin 3D: falta el modelo de ${faltan}.`
            : activa
              ? ranura
                ? 'Cierra la ranura (Esc) para girar la réplica'
                : 'Arrastra o usa las flechas para girarla'
              : enLista
                ? ''
                : ranura
                  ? 'Elige una pieza del tapete para probarla'
                  : 'Elige una ranura para ver qué piezas le van';
    }
  };

  // --- Ver como lista -------------------------------------------------------------------------------------------

  const pintarLista = (
    snap: CatalogSnapshot,
    build: BuildState,
    informe: EvaluationReport | null,
    enLista: boolean,
  ) => {
    zLista.hidden = !enLista;
    if (!enLista) return zLista.replaceChildren();
    const puesto = (r: string) => (ORDEN as readonly string[]).indexOf(r) + 1 || 99;
    const ranuras = store.$slots
      .get()
      .filter((s) => s.ownerNodeId === 'root')
      .sort((a, b) => puesto(a.slotKey) - puesto(b.slotKey));
    zLista.replaceChildren(
      el('h2', null, 'El montaje, ranura a ranura'),
      ...(ranuras.length > 0
        ? []
        : [
            el(
              'p',
              'bt-motivo',
              'Todavía no tenemos datos de las ranuras de esta réplica, así que no podemos proponerte piezas.',
            ),
          ]),
      el(
        'ol',
        'bt-lista-ranuras',
        ...ranuras.map((s) => {
          const r = s.slotKey;
          const puesto = ocupante(build, r);
          const quien = puesto?.visible;
          const p = quien && parte(quien.partSlug);
          const e = informe?.nodes.find((n) => n.nodeId === quien?.id) ?? null;
          const li = el('li', null, el('h3', null, nombreRanura(r)));
          mete(
            li,
            p
              ? el(
                  'p',
                  'bt-lista-puesta',
                  p.name,
                  ' ',
                  nivel(p),
                  ' ',
                  veredicto(e, 'corto'),
                  conAdaptadores(puesto?.adaptadores),
                  sinIlustrar(p.slug),
                )
              : el('p', 'bt-lista-puesta bt-vacia', 'Sin pieza'),
          );
          if (e) mete(li, el('p', 'bt-motivo', e.reason));
          const f = p && fuente(e);
          if (f) mete(li, f);
          if (quien)
            mete(
              li,
              boton('Quitar', `lista:quitar:${r}`, () => quitar(r)),
            );
          const otras = candidatas(snap, build, r, o.evaluar, informe).filter((c) => !c.montada);
          if (otras.length > 0)
            mete(
              li,
              el(
                'ul',
                'bt-lista-otras',
                ...otras.map((c) => {
                  const texto = MONTAR[c.evaluacion?.verdict ?? 'desconocido'];
                  const fila = el(
                    'li',
                    null,
                    el(
                      'p',
                      null,
                      c.parte.name,
                      ' ',
                      nivel(c.parte),
                      ' ',
                      veredicto(c.evaluacion, 'corto'),
                      sinIlustrar(c.parte.slug),
                    ),
                  );
                  if (texto) {
                    const b = boton(texto, `lista:${r}:${c.parte.slug}`, () => montar(r, c.parte.slug));
                    b.setAttribute('aria-label', `${texto}: ${c.parte.name} en ${nombreRanura(r).toLowerCase()}`);
                    mete(fila, b);
                  }
                  if (c.evaluacion?.reason) mete(fila, el('p', 'bt-motivo', c.evaluacion.reason));
                  const suya = fuente(c.evaluacion);
                  if (suya) mete(fila, suya);
                  return fila;
                }),
              ),
            );
          return li;
        }),
      ),
    );
  };

  // --- Mensajes: vacío, cargando y error ------------------------------------------------------------------------

  const mensaje = (titulo: string, texto: string, ...acciones: Node[]) => {
    zMensaje.hidden = titulo === '';
    q('mensaje-titulo').textContent = titulo;
    q('mensaje-texto').textContent = texto;
    q('mensaje-acciones').replaceChildren(...acciones);
  };

  const pintarVacio = (snap: CatalogSnapshot) => {
    raiz.dataset['estado'] = 'vacio';
    zRanuras.replaceChildren();
    zGuias.replaceChildren();
    zBandeja.hidden = true;
    zLista.hidden = true;
    escena.fija('base', null);
    escena.quitarSueltas(new Set(['caja']));
    escena.suelta('caja', o.cajaReplica, [0.45, 0.4], 'visible');
    escena.foco([0.45, 0.42]);
    const sacar = (slug: string) => () => store.start(snap.platform.slug, slug);
    const acciones = snap.replicas
      .slice(0, 1)
      .map((r) => boton('Sacarla de la caja', 'sacar', sacar(r.slug), 'bt-boton bt-boton-principal'));
    if (snap.replicas.length > 1) {
      const sel = el('select', 'bt-select');
      sel.setAttribute('aria-label', 'Réplica');
      for (const r of snap.replicas)
        mete(sel, new Option(`${r.name} · ${o.replicasIlustradas.has(r.slug) ? r.level : 'sin ilustrar'}`, r.slug));
      acciones.splice(
        0,
        1,
        boton('Sacarla de la caja', 'sacar', () => sacar(sel.value)(), 'bt-boton bt-boton-principal'),
      );
      mensaje('El banco está libre', 'Elige una réplica y empieza a montarla.', sel, ...acciones);
    } else {
      const r = snap.replicas[0];
      mensaje(
        'El banco está libre',
        r ? `${r.name}: sácala y empieza a montarla.` : 'Este catálogo todavía no tiene réplicas.',
        ...acciones,
      );
    }
  };

  // --- Pintado general ------------------------------------------------------------------------------------------

  const pintar = () => {
    const snap = store.$snapshot.get();
    if (!arrancado || !snap) return;
    const build = store.$build.get();
    const informe = store.$report.get();
    const foco = (document.activeElement as unknown as HTMLElement | null)?.dataset?.['foco'];
    raiz.dataset['luz'] = plena ? 'plena' : 'foco';
    zMargen.hidden = !build;
    if (!build) {
      ranura = null;
      prueba = null;
      pintarVacio(snap);
      return;
    }
    const replica = snap.replicas.find((r) => r.slug === build.root.replicaSlug);
    q('titulo').textContent = replica?.name ?? build.root.replicaSlug;
    const v = store.$views.get()?.[store.$activeView.get()];
    const ilustrada = o.replicasIlustradas.has(build.root.replicaSlug);
    q('ejemplo').hidden = !(snap.platform.isDemo || replica?.isDemo || snap.parts.some((p) => p.isDemo));
    const n = build.nodes.length;
    q('nivel').textContent = [
      prueba && replica
        ? replica.level
        : !ilustrada
          ? SIN_ILUSTRAR
          : v?.level && v.label
            ? `${FIDELIDAD[v.label]} (${v.level})`
            : 'Fidelidad sin dato',
      // El motor llama a esto `sin_piezas`: una réplica desnuda no «encaja» con nada.
      prueba ? `probando: ${nombre(prueba)}` : n === 0 ? 'sin piezas' : n === 1 ? '1 pieza' : `${n} piezas`,
      n > 0 && !prueba && informe?.verdict === 'compatible' ? 'todo encaja' : null,
    ]
      .filter(Boolean)
      .join(' · ');

    const soloLista = !ilustrada || estrecho();
    const enLista = lista || soloLista;
    bLista.disabled = soloLista;
    raiz.dataset['estado'] = enLista ? 'lista' : 'montando';
    const tresD = store.$activeView.get() === '3d' && vista !== null && !enLista;
    raiz.dataset['vista'] = tresD ? '3d' : '2d';
    q('3d').hidden = !tresD;
    mensaje('', '');

    if (ranura && enLista) {
      ranura = null;
      prueba = null;
    }
    opciones = ranura ? candidatas(snap, build, ranura, o.evaluar, informe) : [];
    if (prueba && !opciones.some((c) => c.parte.slug === prueba && !c.montada)) prueba = null;
    sitios = repartir(
      opciones.map((c) => manifiesto.piezas[laminaDe(c.parte.slug)]?.suelta?.penumbra?.cuerpo[2] ?? 0.08),
    );

    zRanuras.hidden = enLista;
    zGuias.toggleAttribute('hidden', enLista);
    if (ilustrada) {
      pintarFijas(build);
      pintarRanuras(build, informe);
      pintarBandeja(build);
    } else despejar();
    if (tresD && vista) {
      const fuera = apartadas(build);
      const puestas = ORDEN.flatMap((r) =>
        (ranura === r && prueba) || fuera.some((f) => f.r === r) ? [] : (ocupante(build, r)?.visible.partSlug ?? []),
      );
      const candidatasSueltas = opciones.flatMap((c, i) => {
        const slug = c.parte.slug;
        const cuerpo = manifiesto.piezas[laminaDe(slug)]?.suelta?.penumbra?.cuerpo;
        if (c.montada || !cuerpo) return [];
        const en =
          prueba === slug && ranura ? sitioDePrueba(cuerpo, ancla(ranura), ranura) : (sitios[i] ?? [0.5, 0.78]);
        return [{ slug, malla: laminaDe(slug), en }];
      });
      const sueltas = [...candidatasSueltas, ...fuera.map(({ slug, en }) => ({ slug, malla: laminaDe(slug), en }))];
      vista.pon(puestas, sueltas, plena);
      vista.fijaCamara(ranura !== null);
    }
    pintarLista(snap, build, informe, enLista);
    pintarMargen(enLista);
    if (avisos.length > 0) pista.textContent = avisos.join(' ');
    enfocar();
    if (foco && !document.activeElement?.matches('[data-foco]')) recuperaFoco(foco);
    requestAnimationFrame(pintarGuias);
  };

  // Al repintar, el foco vuelve al mismo control; si ya no existe (se montó la pieza), a su ranura.
  const recuperaFoco = (clave: string) => {
    const busca = (k: string) =>
      [...raiz.querySelectorAll('[data-foco]')].find(
        (e) => (e as unknown as HTMLElement).dataset['foco'] === k,
      ) as unknown as HTMLElement | undefined;
    (busca(clave) ?? (ranura ? busca(`ranura:${ranura}`) : undefined))?.focus({ preventScroll: true });
  };

  /** Deja la prueba si la hay y, si no, cierra la ranura; el foco vuelve a su rótulo. */
  const cerrar = (soloPrueba = false) => {
    if (!ranura) return;
    const r = ranura;
    if (!(soloPrueba && prueba)) ranura = null;
    prueba = null;
    pintar();
    recuperaFoco(`ranura:${r}`);
  };
  raiz.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') cerrar(true);
  });
  // Pulsar el tapete vacío también cierra: es el gesto que todo el mundo prueba primero.
  lamina.addEventListener('click', (ev) => {
    const t = ev.target as unknown as HTMLElement;
    if (!t.closest('button, .bt-detalle, .bt-pieza, .bt-bandeja-cabecera')) cerrar(true);
  });
  new ResizeObserver(() => {
    if (eraEstrecho !== estrecho()) {
      eraEstrecho = !eraEstrecho;
      pintar();
    } else pintarGuias();
  }).observe(raiz);

  const cambia = () => {
    pintar();
    const b = store.$build.get();
    // Quitar piezas que ya no están en el catálogo no es un cambio del usuario: si la tienda lo guardara, perdería su montaje.
    const rec = store.$reconciliation.get();
    if (rec && rec.retired.length > 0 && rec.build === b) return;
    if (b && arrancado) o.alCambiar?.(b, store.$report.get());
  };
  store.$build.listen(cambia);
  store.$activeView.listen(pintar);

  return {
    listo(a = []) {
      avisos = a;
      // Una sola réplica, y con ilustración: no hay nada que elegir, así que ya está sobre el tapete.
      const snap = store.$snapshot.get();
      const unica = snap?.replicas.length === 1 ? snap.replicas[0] : undefined;
      const sola = !store.$build.get() && unica !== undefined && o.replicasIlustradas.has(unica.slug);
      if (snap && unica && sola) store.start(snap.platform.slug, unica.slug);
      arrancado = true;
      // Sacarla nosotros no es un cambio del usuario: avisar de un montaje vacío podría pisar el que la tienda tenga guardado.
      if (sola) pintar();
      else cambia();
    },
    error(titulo, texto, reintentar) {
      raiz.dataset['estado'] = 'error';
      mensaje(
        titulo,
        texto,
        ...(reintentar ? [boton('Reintentar', 'reintentar', reintentar, 'bt-boton bt-boton-principal')] : []),
      );
      decir(`${titulo}. ${texto}`);
    },
    abrir: (r, p) => abrir(r, p ?? null),
    verLista(si) {
      lista = si;
      pintar();
    },
  };
}
