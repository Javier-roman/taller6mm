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
  ZONAS,
  type Zona,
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
const miniatura = crearMiniaturas();
const [marcas, guias, bandeja, barra, vivo, estado] = [
  q<HTMLElement>('[data-marcas]'),
  q<SVGSVGElement>('[data-guias]'),
  q<HTMLElement>('[data-bandeja]'),
  q<HTMLElement>('[data-barra]'),
  q<HTMLElement>('[data-vivo]'),
  q<HTMLElement>('[data-estado]'),
];
const zonasEl = q<HTMLElement>('[data-zonas]');

let replica = replicas[0] as Replica;
let abierta: Ranura | null = null;
/** Zona que se está mirando; `null` es la réplica entera. */
let zona: Zona | null = null;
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
/** Con pocas partes (pistolas) los nombres caben todos: no hace falta repartirlas. */
const conZonas = () => vivas().length > 5;
const deZona = (z: Zona) =>
  z.ranuras.flatMap((k) => {
    const s = vivas().find((x) => x.clave === k);
    return s ? [s] : [];
  });
const zonas = () => (conZonas() ? ZONAS.filter((z) => deZona(z).length > 0) : []);
/** Lo que lleva nombre ahora mismo: las zonas en la vista general; dentro de una, sus partes. */
interface Marca {
  clave: string;
  nombre: string;
  en: [number, number, number];
  arriba: boolean;
  suyas: Ranura[];
  abre: () => void;
}
function visibles(): Marca[] {
  if (!zona && conZonas())
    return zonas().flatMap((z) => {
      const suyas = deZona(z);
      const [s] = suyas;
      return s
        ? [{ clave: `zona:${z.clave}`, nombre: z.nombre, en: s.marca, arriba: z.arriba, suyas, abre: () => verZona(z) }]
        : [];
    });
  return (zona ? deZona(zona) : vivas()).map((s) => ({
    clave: s.clave,
    nombre: s.nombre,
    en: s.marca,
    arriba: s.arriba,
    suyas: [s],
    abre: () => (abierta?.clave === s.clave ? cerrar() : abrir(s)),
  }));
}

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
    if (s.acepta === 'canon-pistola-liso') {
      // Va pegado a la corredera: la punta del cañón y su adaptador de rosca quedan por dentro. La arandela sobresale 2,1 mm.
      const x = s.sitio.en[0] + (ficha?.arandela ? 0.0021 : 0);
      lista.push({ ...base, clave: `${id}:${p.archivo}`, archivo: p.archivo, sitio: { en: [x, 0, 0], giro: 0 } });
      continue;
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
/** El cañón asoma con un guardamanos más corto que el de serie. */
const alAire = (build: BuildState) => ((guardaDe(build)?.hasta ?? 1) < 0.26 ? ['canon'] : []);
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
  for (const v of visibles()) {
    // Lo cambiado, y si el motor no sabe si encaja.
    const nuevas = v.suyas.flatMap((s) => {
      const o = ocupante(build, s.clave);
      const p = o && pieza(o.visible.partSlug);
      if (!o || !p || p.serieDe) return [];
      const ev = informe?.nodes.find((n) => n.nodeId === o.visible.id);
      return [{ titulo: p.titulo, dudosa: ev?.verdict === 'desconocido' }];
    });
    const [una] = nuevas;
    const ocupada = v.suyas.some((s) => ocupante(build, s.clave));
    const dice = nuevas.length > 1 ? `${nuevas.length} cambios` : (una?.titulo ?? (ocupada ? 'De serie' : 'Añadir'));
    const b = el('button', 'b3-marca', el('span', 'b3-marca-ranura', v.nombre));
    b.type = 'button';
    b.dataset['ranura'] = v.clave;
    const texto = el('span', 'b3-marca-pieza', el('span', '', dice));
    const dudosas = nuevas.filter((n) => n.dudosa).length;
    if (dudosas > 0) mete(texto, el('em', '', `${nuevas.length > 1 ? `${dudosas} ` : ''}sin confirmar`));
    // Con la bandeja abierta la escena es más baja: solo el nombre de la parte.
    if (!abierta) mete(b, texto);
    const esta = abierta?.clave === v.clave;
    if (!v.clave.startsWith('zona:')) b.setAttribute('aria-pressed', String(esta));
    b.toggleAttribute('data-nueva', nuevas.length > 0);
    b.addEventListener('click', v.abre);
    const li = el('li', '', b);
    mete(marcas, li);
    const linea = document.createElementNS(NS, 'path');
    const punto = document.createElementNS(NS, 'circle');
    punto.setAttribute('r', '4');
    for (const x of [linea, punto]) {
      x.toggleAttribute('data-nueva', nuevas.length > 0);
      x.toggleAttribute('data-abierta', esta);
    }
    mete(guias, linea, punto);
    enPantalla.set(v.clave, { li, linea, punto });
  }
  colocarMarcas();
}

/** Dos filas, encima y debajo de la réplica: cada nombre sigue a su punto en horizontal y se aparta si pisa al vecino. */
function colocarMarcas() {
  const ancho = marcas.clientWidth;
  const alto = marcas.clientHeight;
  const todas = visibles();
  for (const arriba of [true, false]) {
    const fila = todas
      .filter((s) => s.arriba === arriba)
      .flatMap((s) => {
        const m = enPantalla.get(s.clave);
        const p = escena.proyecta(s.en);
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

/** Encuadra una zona y pone nombre a sus partes. Si solo tiene una, la abre: no hay nada que elegir. */
function verZona(z: Zona | null) {
  abierta = null;
  zona = z;
  const suyas = z ? deZona(z) : [];
  const [sola] = suyas;
  if (sola && suyas.length === 1) return abrir(sola);
  encuadra();
  pintar();
  zonasEl.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
}
function encuadra() {
  if (!zona) return escena.general();
  const puntos = deZona(zona).map((s) => s.marca);
  const eje = (i: 0 | 1) => {
    const v = puntos.map((p) => p[i]);
    return [Math.min(...v), Math.max(...v)] as const;
  };
  const [x0, x1] = eje(0);
  const [y0, y1] = eje(1);
  escena.ir(
    zona.mirada,
    [(x0 + x1) / 2, (y0 + y1) / 2, 0],
    Math.min(replica.ancho, Math.max(0.5, (x1 - x0) * 1.5, (y1 - y0) * 3.8)),
  );
}
function pintarZonas() {
  const foco = document.activeElement?.getAttribute('data-foco');
  const lista = zonas();
  zonasEl.hidden = lista.length === 0;
  zonasEl.replaceChildren(
    ...[null, ...lista].map((z) => {
      const b = boton(z?.nombre ?? 'Toda', () => verZona(z));
      b.dataset['foco'] = `ver:${z?.clave ?? 'toda'}`;
      b.setAttribute('aria-pressed', String(z?.clave === zona?.clave));
      return b;
    }),
  );
  if (foco?.startsWith('ver:')) zonasEl.querySelector<HTMLElement>(`[data-foco="${foco}"]`)?.focus();
}

function abrir(s: Ranura) {
  abierta = s;
  zona = conZonas() ? (ZONAS.find((z) => z.ranuras.includes(s.clave)) ?? null) : null;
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
  // Una zona de una sola parte no tiene vista propia: se vuelve a la réplica entera.
  if (zona && deZona(zona).length < 2) zona = null;
  encuadra();
  pintar();
  const vuelve = marcas.querySelector<HTMLElement>(`[data-ranura="${era}"]`);
  (vuelve ?? zonasEl.querySelector<HTMLElement>('[aria-pressed="true"]'))?.focus();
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
  const mira = (dir: [number, number, number]) => () => {
    // Girar la réplica entera saca de la zona: los nombres vuelven a ser los generales.
    if (!abierta) {
      zona = null;
      pintar();
    }
    escena.general(dir);
  };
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
  document.body.toggleAttribute('data-cerca', zona !== null);
  pintarZonas();
  pintarMarcas(build);
  pintarBandeja(build);
  pintarBarra();
  void escena.viste(colocadas(build), ocultos(build), corridos(), alAire(build)).then(() => {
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
  zona = null;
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
  if (ev.key !== 'Escape') return;
  if (abierta) cerrar();
  else if (zona) verZona(null);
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
