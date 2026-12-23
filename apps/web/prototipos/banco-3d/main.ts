// Interfaz del prototipo local: la réplica original en el centro y, por cada parte, las piezas que se le pueden cambiar o añadir.
// El estado y los veredictos son los del Banco de verdad (`@taller6mm/banco` y `@taller6mm/compat`).
import type { BuildState, NodeEvaluation } from '@taller6mm/banco';
import { createBancoStore } from '@taller6mm/banco/store';
import { evaluate } from '@taller6mm/compat';
import { accionesMontar, conPieza, ocupante } from '../../src/components/banco/entorno/candidatas';
import { icono } from '../../src/components/banco/entorno/iconos';
import { VEREDICTOS } from '../../src/components/banco/entorno/textos';
import {
  crearPiezas,
  deSerie,
  type Ficha,
  GRUPOS,
  instantanea,
  type Pieza,
  type Ranura,
  REPLICAS,
  type Replica,
  ranurasCon,
  serie,
  sirve,
} from './catalogo';
import { type Colocada, crearEscena, crearMiniaturas } from './escena';
import './estilo.css';

const q = <T extends Element>(s: string): T => {
  const e = document.querySelector<T>(s);
  if (!e) throw new Error(`falta ${s}`);
  return e;
};
/** `append` no sirve: los tipos de Workers le ponen a `Element` el suyo, que no admite nodos. */
const mete = (padre: Node, ...hijos: (Node | string)[]) => {
  for (const h of hijos) padre.insertBefore(typeof h === 'string' ? document.createTextNode(h) : h, null);
};
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, clase = '', ...hijos: (Node | string)[]) => {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  mete(e, ...hijos);
  return e;
};
const boton = (texto: string, alPulsar: () => void, dibujo?: string) => {
  const b = el('button', 'b3-boton', ...(dibujo ? [icono(dibujo)] : []), texto);
  b.type = 'button';
  b.addEventListener('click', alPulsar);
  return b;
};

const fichas = JSON.parse(q('#fichas').textContent ?? '[]') as Ficha[];
const modelos = new Set(JSON.parse(q('#modelos').textContent ?? '[]') as string[]);
const piezas = crearPiezas(fichas);
const replicas = REPLICAS.filter((r) => modelos.has(r.archivo));
const store = createBancoStore({ evaluator: evaluate });
const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
const escena = crearEscena(q<HTMLCanvasElement>('[data-lienzo]'), reducido);
const miniatura = crearMiniaturas(escena.limpia);
const [marcas, guias, bandeja, barra, vivo, estado] = [
  q<HTMLElement>('[data-marcas]'),
  q<SVGSVGElement>('[data-guias]'),
  q<HTMLElement>('[data-bandeja]'),
  q<HTMLElement>('[data-barra]'),
  q<HTMLElement>('[data-vivo]'),
  q<HTMLElement>('[data-estado]'),
];

let replica = replicas[0] as Replica;
let abierta: Ranura | null = null;
let grupo = '';
let plena = false;
const guardados = new Map<string, BuildState>();

const pieza = (slug: string) => piezas.find((p) => p.slug === slug);
/** Lo que se puede poner en una ranura. */
const para = (s: Ranura) => piezas.filter((p) => sirve(replica, s, p));

/** El guardamanos puesto manda en lo que se le cuelga: de él salen las ranuras de abajo y de los lados, y la mira delantera. */
const guardaDe = (build: BuildState): Ficha | null => {
  const p = pieza(ocupante(build, 'handguard')?.visible.partSlug ?? '');
  return (p?.archivo && fichas.find((f) => f.id === p.archivo)) || null;
};
const montadas = new Map<string, { ranuras: Ranura[]; foto: ReturnType<typeof instantanea> }>();
function segun(r: Replica, build: BuildState) {
  const guarda = guardaDe(build);
  const clave = `${r.slug}:${guarda?.id ?? ''}`;
  let m = montadas.get(clave);
  if (!m) {
    const suyas = ranurasCon(r, guarda);
    m = { ranuras: suyas, foto: instantanea(r, suyas, piezas, fichas) };
    montadas.set(clave, m);
  }
  return m;
}
const ranuras = (): Ranura[] => {
  const build = store.$build.get();
  if (!build) return [];
  const conMagni = ocupante(build, 'rail.magni') !== null;
  // Con el magnificador detrás, la óptica se adelanta siete muescas para dejarle sitio.
  return segun(replica, build).ranuras.map((s) =>
    conMagni && s.clave === 'rail.top'
      ? { ...s, marca: [-0.0251, s.marca[1], 0], sitio: { ...s.sitio, en: [-0.0251, s.sitio.en[1], 0] } }
      : s,
  );
};
/** Una ranura sin alternativas no se señala: no habría nada que cambiar. */
const vivas = () => ranuras().filter((s) => para(s).some((p) => !p.serieDe));

// --- Del montaje a la escena ------------------------------------------------------------------------------------

function colocadas(build: BuildState): Colocada[] {
  const lista: Colocada[] = [];
  for (const s of ranuras()) {
    const o = ocupante(build, s.clave);
    const p = o && pieza(o.visible.partSlug);
    if (!o || !p?.archivo) continue;
    const base = { ranura: s.clave, sitio: s.sitio };
    const id = o.visible.id;
    const mete = (archivo: string, alza?: [number, number, number]) =>
      lista.push({ ...base, clave: `${id}:${archivo}`, archivo, ...(alza ? { alza } : {}) });
    const ficha = fichas.find((f) => f.id === p.archivo);
    const directa = s.acepta === 'mlok' && o.adaptadores.length === 0;
    // Los muebles vienen ya en los ejes de la réplica: se colocan sin girar. Las empuñaduras se modelaron con su apoyo en
    // (138, -22,4) mm: se llevan al del guardamanos puesto (el raíl añadido baja 8 mm; las que van directas, no).
    if (ficha?.enReplica) {
      for (const a of o.adaptadores) mete(a);
      const [x, y] = s.sitio.en;
      const en: [number, number, number] =
        p.grupo === 'mano' ? [x + (directa ? 0.02 : 0) - 0.138, y + (directa ? 0.008 : 0) + 0.0224, 0] : [0, 0, 0];
      lista.push({ clave: `${id}:${p.archivo}`, ranura: s.clave, archivo: p.archivo, sitio: { en, giro: 0 } });
      continue;
    }
    let alza: [number, number, number] | undefined = directa ? [0, -0.008, 0] : undefined;
    for (const a of o.adaptadores) {
      mete(a);
      alza = fichas.find((f) => f.id === a)?.sockets['micro'] ?? alza;
    }
    if (s.base) {
      mete(s.base);
      const k = fichas.find((f) => f.id === s.base)?.sockets;
      alza = k?.['picatinny'] ?? k?.['micro'] ?? k?.['rosca_14mm_ccw'] ?? alza;
      // Una micro mira sobre un carril necesita además su elevador.
      if (p.grupo === 'micro' && k?.['picatinny']) {
        mete('riser-micro-bajo', alza);
        const e = fichas.find((f) => f.id === 'riser-micro-bajo')?.sockets['micro'] ?? [0, 0, 0];
        alza = [0, (alza?.[1] ?? 0) + e[1], 0];
      }
    } else if (p.grupo === 'micro' && s.acepta === 'rail-picatinny' && o.adaptadores.length === 0) {
      mete('riser-micro-bajo');
      alza = fichas.find((f) => f.id === 'riser-micro-bajo')?.sockets['micro'];
    }
    mete(p.archivo, alza);
  }
  return lista;
}
/** Lo que se corre cada malla de serie cuando su sitio cambia con el guardamanos. */
const corridos = () =>
  Object.fromEntries(
    ranuras().flatMap((s) => {
      const era = replica.ranuras.find((x) => x.clave === s.clave);
      const dx = s.sitio.en[0] - (era?.sitio.en[0] ?? 0);
      return Math.abs(dx) > 0.002 ? (s.serie?.nodos ?? []).map((n) => [n, dx]) : [];
    }),
  );
const ocultos = (build: BuildState) =>
  new Set(
    replica.ranuras.flatMap((s) =>
      s.serie && ocupante(build, s.clave)?.visible.partSlug !== serie(replica, s) ? s.serie.nodos : [],
    ),
  );

// --- Marcas alrededor de la réplica -----------------------------------------------------------------------------

const NS = 'http://www.w3.org/2000/svg';
const enPantalla = new Map<string, { li: HTMLElement; linea: SVGPathElement; punto: SVGCircleElement }>();

function pintarMarcas(build: BuildState) {
  marcas.replaceChildren();
  guias.replaceChildren();
  enPantalla.clear();
  const informe = store.$report.get();
  for (const s of vivas()) {
    const o = ocupante(build, s.clave);
    const puesta = o && pieza(o.visible.partSlug);
    const ev = o && informe?.nodes.find((n) => n.nodeId === o.visible.id);
    const b = el('button', 'b3-marca', el('span', 'b3-marca-ranura', s.nombre));
    b.type = 'button';
    b.dataset['ranura'] = s.clave;
    const dice = !puesta ? 'Añadir' : puesta.serieDe ? 'De serie' : puesta.titulo;
    const texto = el('span', 'b3-marca-pieza', el('span', '', dice));
    if (puesta && !puesta.serieDe && ev?.verdict === 'desconocido') mete(texto, el('em', '', 'sin confirmar'));
    // Con la bandeja abierta la escena es más baja: solo el nombre de la parte.
    if (!abierta) mete(b, texto);
    b.setAttribute('aria-pressed', String(abierta?.clave === s.clave));
    b.toggleAttribute('data-nueva', Boolean(puesta && !puesta.serieDe));
    b.addEventListener('click', () => (abierta?.clave === s.clave ? cerrar() : abrir(s)));
    const li = el('li', '', b);
    mete(marcas, li);
    const linea = document.createElementNS(NS, 'path');
    const punto = document.createElementNS(NS, 'circle');
    punto.setAttribute('r', '4');
    for (const x of [linea, punto]) {
      x.toggleAttribute('data-nueva', Boolean(puesta && !puesta.serieDe));
      x.toggleAttribute('data-abierta', abierta?.clave === s.clave);
    }
    mete(guias, linea, punto);
    enPantalla.set(s.clave, { li, linea, punto });
  }
  colocarMarcas();
}

/** Dos filas, encima y debajo de la réplica: cada nombre sigue a su punto en horizontal y se aparta si pisa al vecino. */
function colocarMarcas() {
  const ancho = marcas.clientWidth;
  const alto = marcas.clientHeight;
  for (const arriba of [true, false]) {
    const fila = vivas()
      .filter((s) => s.arriba === arriba)
      .flatMap((s) => {
        const m = enPantalla.get(s.clave);
        const p = escena.proyecta(s.marca);
        const dentro = p.x > 12 && p.x < ancho - 12 && p.y > 0 && p.y < alto;
        if (m) for (const x of [m.li, m.linea, m.punto]) x.toggleAttribute('data-fuera', !dentro);
        return m && dentro ? [{ m, p, w: m.li.offsetWidth, h: m.li.offsetHeight, x: p.x - m.li.offsetWidth / 2 }] : [];
      })
      .sort((a, b) => a.p.x - b.p.x);
    const aire = 12;
    let min = 24;
    for (const f of fila) {
      f.x = Math.max(f.x, min);
      min = f.x + f.w + aire;
    }
    let max = ancho - 24;
    for (const f of fila.toReversed()) {
      f.x = Math.min(f.x, max - f.w);
      max = f.x - aire;
    }
    for (const { m, p, w, h, x } of fila) {
      const y = arriba ? 16 : alto - 12 - Math.max(h, abierta ? 0 : 60);
      m.li.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      const sale = Math.min(Math.max(p.x, x + 10), x + w - 10);
      const yy = arriba ? y + h + 4 : y - 4;
      m.linea.setAttribute('d', `M${sale} ${yy}L${p.x} ${p.y}`);
      m.punto.setAttribute('cx', String(p.x));
      m.punto.setAttribute('cy', String(p.y));
      m.punto.toggleAttribute('data-detras', p.detras);
    }
  }
}

// --- Bandeja: las piezas de una ranura --------------------------------------------------------------------------

function abrir(s: Ranura) {
  abierta = s;
  aviso = '';
  const build = store.$build.get();
  const o = build && ocupante(build, s.clave);
  grupo = (o && pieza(o.visible.partSlug)?.grupo) || (s.grupos.find((g) => piezas.some((p) => p.grupo === g)) ?? '');
  const [cx, cy, cz] = replica.centro;
  const [mx, my, mz] = s.marca;
  const a = 0.7;
  escena.ir(
    s.mirada,
    [cx + (mx - cx) * a, cy + (my - cy) * a * 0.5 + 0.012, cz + (mz - cz) * a],
    replica.ancho * (replica.ancho > 0.5 ? (s.clave === 'magazine' ? 0.74 : 0.62) : 0.85),
  );
  pintar();
  bandeja.querySelector<HTMLElement>('h2')?.focus();
}
function cerrar() {
  const era = abierta?.clave;
  abierta = null;
  escena.general();
  pintar();
  if (era) marcas.querySelector<HTMLElement>(`[data-ranura="${era}"]`)?.focus();
}

const HIPOTESIS = '01JFZZZZZZZZZZZZZZZZZZZZZZ';
function evaluacion(build: BuildState, s: Ranura, p: Pieza): NodeEvaluation | null {
  const foto = store.$snapshot.get();
  if (!foto) return null;
  return evaluate(foto, conPieza(build, s.clave, p.slug, HIPOTESIS)).nodes.find((n) => n.nodeId === HIPOTESIS) ?? null;
}

function poner(s: Ranura, p: Pieza, ev: NodeEvaluation | null) {
  const build = store.$build.get();
  const foto = store.$snapshot.get();
  if (!build || !foto || ev?.verdict === 'incompatible') return;
  const con = (e: NodeEvaluation | null | undefined) => e?.adapters?.[0]?.parts.map((x) => x.partSlug) ?? [];
  const acciones = accionesMontar(foto, build, s.clave, p.slug, con(ev), store.newId);
  const fuera: string[] = [];
  if (s.clave === 'handguard') {
    // Lo que colgaba del guardamanos anterior se vuelve a colgar del nuevo, con su adaptador o sin él. Si ya no hay dónde,
    // se quita y se dice. Todo es un solo paso de deshacer.
    const luego = conPieza(build, s.clave, p.slug, store.newId());
    const nuevo = segun(replica, luego);
    for (const r of replica.ranuras.filter((x) => /^rail\.(side|bottom|bipod)/.test(x.clave))) {
      const o = ocupante(build, r.clave);
      if (!o) continue;
      if (!nuevo.ranuras.some((x) => x.clave === r.clave)) {
        acciones.push({ type: 'remove-part', nodeId: o.primero.id });
        fuera.push(r.nombre.toLowerCase());
        continue;
      }
      const slug = o.visible.partSlug;
      const e = evaluate(nuevo.foto, conPieza(luego, r.clave, slug, HIPOTESIS)).nodes.find(
        (n) => n.nodeId === HIPOTESIS,
      );
      acciones.push(...accionesMontar(nuevo.foto, build, r.clave, slug, con(e), store.newId));
    }
  }
  store.transact(acciones);
  aviso = fuera.length > 0 ? `Este guardamanos no tiene dónde sujetarlo: se ha quitado ${fuera.join(' y ')}.` : '';
  vivo.textContent = `${p.titulo}, puesta. ${aviso}`;
  if (aviso) pintar();
}
let aviso = '';
function quitar(s: Ranura) {
  const build = store.$build.get();
  const o = build && ocupante(build, s.clave);
  if (!o) return;
  store.dispatch({ type: 'remove-part', nodeId: o.primero.id });
  vivo.textContent = `${s.nombre}: vacía.`;
}

let asoma: IntersectionObserver | null = null;
function pintarBandeja(build: BuildState) {
  const s = abierta;
  bandeja.hidden = !s;
  if (!s) return;
  const foco = document.activeElement?.getAttribute('data-foco');
  const antes = bandeja.querySelector('.b3-cartas')?.scrollLeft ?? 0;
  const deAntes = bandeja.dataset['de'];
  bandeja.dataset['de'] = `${s.clave}:${grupo}`;

  const o = ocupante(build, s.clave);
  const puesta = o && pieza(o.visible.partSlug);
  const titulo = el('h2', '', s.nombre);
  titulo.id = 'b3-ranura';
  titulo.tabIndex = -1;
  const ficha = el('div', 'b3-ficha', titulo);
  const ev = o && store.$report.get()?.nodes.find((n) => n.nodeId === o.visible.id);
  if (puesta) {
    mete(ficha, el('p', 'b3-ficha-pieza', puesta.titulo));
    if (puesta.serieDe) mete(ficha, el('p', 'b3-nota', 'La que trae la réplica.'));
    else if (ev) {
      // Ya montada, el motor habla de la pieza y su adaptador; lo que importa decir es que lo necesita.
      const con = ev.verdict === 'compatible' && o && o.adaptadores.length > 0;
      const verdict = con ? 'compatible_con_adaptador' : ev.verdict;
      const v = VEREDICTOS[verdict];
      const linea = el('p', 'b3-veredicto', icono(v.icono), v.titular);
      linea.dataset['v'] = verdict;
      mete(ficha, linea, el('p', 'b3-nota', ev.reason));
      if (s.base) mete(ficha, el('p', 'b3-nota', 'La base que la sujeta es solo para verla puesta.'));
      if (ev.verdict !== 'desconocido') mete(ficha, el('p', 'b3-nota', 'Dato de ejemplo, sin fuente publicada.'));
    }
  } else mete(ficha, el('p', 'b3-nota', 'Vacía. Elige una pieza para ponerla.'));
  if (aviso && s.clave === 'handguard') mete(ficha, el('p', 'b3-nota', aviso));
  const choque = el('div', 'b3-choque');
  choque.hidden = true;
  choque.dataset['choque'] = '';
  mete(ficha, choque);
  if (o) {
    const b = boton('Quitar', () => quitar(s));
    b.dataset['foco'] = 'quitar';
    mete(ficha, b);
  }

  const todas = para(s);
  const presentes = s.grupos.filter((g) => todas.some((p) => p.grupo === g));
  const fila = el('div', 'b3-grupos');
  fila.setAttribute('role', 'group');
  fila.setAttribute('aria-label', 'Tipo de pieza');
  for (const g of presentes) {
    const n = todas.filter((p) => p.grupo === g).length;
    const b = boton(GRUPOS[g] ?? g, () => {
      grupo = g;
      pintar();
    });
    mete(b, el('span', 'b3-cuenta', String(n)));
    b.setAttribute('aria-pressed', String(g === grupo));
    b.dataset['foco'] = `grupo:${g}`;
    mete(fila, b);
  }
  const cerrarB = boton('Cerrar', cerrar);
  cerrarB.classList.add('b3-cerrar');
  const cabeza = el('div', 'b3-cabeza', fila, cerrarB);

  // Con decenas de piezas, cada miniatura se dibuja cuando su tarjeta asoma, y el motor contesta una vez por tipo de sujeción.
  const cartas = el('ul', 'b3-cartas');
  asoma?.disconnect();
  const pendientes = new Map<Element, () => void>();
  asoma = new IntersectionObserver(
    (vistas) => {
      for (const x of vistas) {
        if (!x.isIntersecting) continue;
        asoma?.unobserve(x.target);
        pendientes.get(x.target)?.();
      }
    },
    { root: cartas, rootMargin: '0px 240px' },
  );
  const dichas = new Map<string, NodeEvaluation | null>();
  const deTipo = (p: Pieza) => {
    const k = `${p.interfaz}|${p.clase}`;
    if (!dichas.has(k)) dichas.set(k, evaluacion(build, s, p));
    return dichas.get(k) ?? null;
  };
  for (const p of todas.filter((x) => x.grupo === grupo)) {
    const esta = puesta?.slug === p.slug;
    const v = esta ? (ev ?? null) : deTipo(p);
    const img = el('img');
    img.alt = '';
    img.width = 168;
    img.height = 104;
    const nodos =
      p.serieDe && !p.archivo ? (replica.ranuras.find((x) => x.clave === p.serieDe?.ranura)?.serie?.nodos ?? []) : null;
    const giraria = p.archivo === 'empunadura' || p.grupo === 'bipode';
    const de = replica.archivo;
    pendientes.set(img, () => {
      void miniatura(p.slug, p.archivo ?? de, nodos, giraria).then((u) => {
        img.src = u;
      });
    });
    asoma.observe(img);
    const conAdaptador = esta && v?.verdict === 'compatible' && o && o.adaptadores.length > 0;
    const veredicto = conAdaptador ? 'compatible_con_adaptador' : (v?.verdict ?? 'desconocido');
    const dice = VEREDICTOS[veredicto];
    const sello = el('span', 'b3-sello', icono(dice.icono), p.serieDe ? 'De serie' : dice.corto);
    sello.dataset['v'] = veredicto;
    const b = el('button', 'b3-carta', img, el('span', 'b3-carta-nombre', p.titulo), sello);
    b.type = 'button';
    b.dataset['foco'] = `pieza:${p.slug}`;
    b.setAttribute('aria-pressed', String(esta));
    b.addEventListener('click', () => {
      if (!esta) poner(s, p, v);
    });
    mete(cartas, el('li', '', b));
  }
  const sigue = deAntes === bandeja.dataset['de'];
  bandeja.replaceChildren(ficha, el('div', 'b3-elegir', cabeza, cartas));
  if (sigue) cartas.scrollLeft = antes;
  else cartas.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  if (foco) bandeja.querySelector<HTMLElement>(`[data-foco="${foco}"]`)?.focus({ preventScroll: true });
}

/** Cuando dos piezas se cruzan en el modelo se dice y se ofrece quitar la otra: no se arregla a escondidas. */
function pintarChoque() {
  const caja = bandeja.querySelector<HTMLElement>('[data-choque]');
  const build = store.$build.get();
  if (!caja || !abierta || !build || !ocupante(build, abierta.clave)) return;
  const todas = ranuras();
  const nodos = Object.fromEntries(todas.flatMap((s) => (s.serie ? [[s.clave, s.serie.nodos]] : [])));
  // Las partes del cuerpo se tocan siempre. Solo importa que un guardamanos largo llegue a tapar la boca.
  const cuenta = (a: Ranura, b: Ranura) =>
    (!a.cuerpo && !b.cuerpo) || [a.clave, b.clave].sort().join() === 'handguard,muzzle';
  const mia = todas.find((s) => s.clave === abierta?.clave);
  const con = escena
    .choques(abierta.clave, nodos)
    .flatMap((k) => todas.find((s) => s.clave === k && mia && cuenta(mia, s) && ocupante(build, k)) ?? []);
  caja.hidden = con.length === 0;
  if (con.length === 0) return;
  const nombres = con.map((s) => s.nombre.toLowerCase()).join(' y ');
  caja.replaceChildren(
    el('p', '', icono('aviso'), `En este modelo se cruza con: ${nombres}.`),
    ...con.filter((s) => !s.cuerpo).map((s) => boton(`Quitar ${s.nombre.toLowerCase()}`, () => quitar(s))),
  );
}

// --- Barra y réplicas -------------------------------------------------------------------------------------------

function pintarBarra() {
  const foco = document.activeElement?.getAttribute('data-foco');
  const f = (b: HTMLButtonElement, id: string, activo = true) => {
    b.dataset['foco'] = id;
    b.disabled = !activo;
    return b;
  };
  const luz = f(
    boton(
      'Más luz',
      () => {
        plena = !plena;
        document.body.toggleAttribute('data-plena', plena);
        escena.luz(plena);
        pintarBarra();
      },
      'luz',
    ),
    'luz',
  );
  luz.setAttribute('aria-pressed', String(plena));
  const mira = (dir: [number, number, number]) => () => escena.general(dir);
  barra.replaceChildren(
    el(
      'div',
      'b3-tramo',
      f(
        boton('Deshacer', () => store.undo(), 'deshacer'),
        'deshacer',
        store.$canUndo.get(),
      ),
      f(
        boton('Rehacer', () => store.redo(), 'rehacer'),
        'rehacer',
        store.$canRedo.get(),
      ),
      f(
        boton('Volver a la de serie', () => {
          store.load(deSerie(replica));
          vivo.textContent = 'Réplica de serie.';
        }),
        'serie',
        cambiada(),
      ),
    ),
    el(
      'div',
      'b3-tramo',
      f(boton('Derecha', mira([0, 0.06, 1])), 'derecha'),
      f(boton('Izquierda', mira([0, 0.06, -1])), 'izquierda'),
      f(boton('Tres cuartos', mira([0.95, 0.4, 1])), 'tres'),
      luz,
    ),
  );
  if (foco) barra.querySelector<HTMLElement>(`[data-foco="${foco}"]`)?.focus();
}
const cambiada = () => {
  const b = store.$build.get();
  const s = deSerie(replica);
  return (
    !b ||
    b.nodes
      .map((n) => n.partSlug)
      .sort()
      .join() !==
      s.nodes
        .map((n) => n.partSlug)
        .sort()
        .join()
  );
};

function pintar() {
  const build = store.$build.get();
  if (!build) return;
  document.body.toggleAttribute('data-abierta', abierta !== null);
  pintarMarcas(build);
  pintarBandeja(build);
  pintarBarra();
  void escena.viste(colocadas(build), ocultos(build), corridos()).then(() => {
    // Con las piezas ya en su sitio (termina de entrar en 420 ms) se mira si alguna se cruza.
    setTimeout(pintarChoque, reducido ? 0 : 480);
    if (!abierta && document.body.dataset['listo'] !== replica.slug) escena.general(undefined, true);
    document.body.dataset['listo'] = replica.slug;
  });
}

async function elegir(r: Replica) {
  const b = store.$build.get();
  if (b) guardados.set(replica.slug, b);
  delete document.body.dataset['listo'];
  estado.hidden = false;
  abierta = null;
  await escena.pon(r);
  replica = r;
  q('[data-titulo]').textContent = r.nombre;
  const suyo = guardados.get(r.slug) ?? deSerie(r);
  store.setSnapshot(segun(r, suyo).foto);
  store.load(suyo);
  escena.general(undefined, true);
  estado.hidden = true;
  pintarReplicas();
  pintar();
}
function pintarReplicas() {
  const zona = q<HTMLElement>('[data-replicas]');
  zona.replaceChildren(
    ...replicas.map((r) => {
      const x = boton(r.corto, () => void elegir(r));
      x.setAttribute('aria-pressed', String(r === replica));
      return x;
    }),
  );
}

escena.alDibujar(colocarMarcas);
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && abierta) cerrar();
});
store.$build.listen((build) => {
  if (!document.body.dataset['listo'] || !build) return;
  // Deshacer puede devolver otro guardamanos: el catálogo va siempre con el que está puesto.
  const { foto, ranuras: suyas } = segun(replica, build);
  if (store.$snapshot.get() !== foto) store.setSnapshot(foto);
  if (abierta) abierta = suyas.find((s) => s.clave === abierta?.clave) ?? null;
  pintar();
});
elegir(replica).catch((e: unknown) => {
  estado.hidden = false;
  estado.textContent = `No se ha podido abrir el banco: ${e instanceof Error ? e.message : String(e)}`;
});
