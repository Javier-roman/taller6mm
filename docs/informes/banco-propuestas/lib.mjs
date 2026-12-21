// Datos y piezas de dibujo compartidas por las tres propuestas del Banco v1.
// Todo sale de `catalogo/semilla-m4-tanda1.json` (datos de ejemplo). Lo que la semilla no trae no se inventa.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const semilla = JSON.parse(readFileSync(join(aqui, '..', '..', '..', 'catalogo', 'semilla-m4-tanda1.json'), 'utf8'));
const interfaces = JSON.parse(readFileSync(join(aqui, '..', '..', '..', 'catalogo', 'interfaces.json'), 'utf8'));

const PULGADA = 25.4;
const aMm = (v, u) => (v === null || v === undefined ? null : u === 'in' ? Math.round(v * PULGADA * 10) / 10 : v);
const coma = (n, dec = 1) => n.toFixed(dec).replace('.', ',');

export const replica = semilla.replicas.find((r) => r.id === 'aps-m4-cqb-style-kompetitor');
export const FECHA = replica.fuente.fecha_consulta; // 2026-12-15
export const FECHA_ES = '15-12-2026';
export const pasoPicatinny = interfaces.interfaces
  .find((i) => i.id === 'picatinny-mil-std-1913')
  .cotas.find((c) => c.nombre.startsWith('paso entre ranuras')).valor; // 10,01 mm: la regla de la lámina

function pieza(id, nombreCorto, extra = {}) {
  const a = semilla.accesorios.find((x) => x.id === id);
  if (!a) throw new Error(`Falta ${id} en la semilla`);
  const cota = (...claves) => {
    for (const k of claves) {
      const c = a.cotas.find((x) => x.clave === k);
      if (c && c.valor !== null) return { mm: aMm(c.valor, c.unidad), orig: `${coma(c.valor, c.unidad === 'in' ? 2 : 1)} ${c.unidad}`, c };
    }
    return null;
  };
  const largo = cota('largo del cuerpo', 'longitud total');
  const alto = cota('alto del cuerpo');
  return {
    id,
    nombre: a.nombre,
    corto: nombreCorto,
    marca: a.marca,
    familia: a.familia,
    requiere: a.requiere,
    fuente: a.fuente.url,
    notas: a.notas,
    largo,
    alto,
    ...extra,
  };
}

export const P = {
  hs515gm: pieza('holosun-hs515gm', 'HS515GM'),
  hs510c: pieza('holosun-hs510c', 'HS510C'),
  scrapper: pieza('vector-optics-scrapper-1x22', 'Scrapper 1x22'),
  hs407c: pieza('holosun-hs407c-x2', 'HS407C-X2'),
  hs407k: pieza('holosun-hs407k-x2', 'HS407K-X2'),
  sparc: pieza('vortex-sparc-ii-red-dot', 'SPARC II'),
  crossfire: pieza('vortex-crossfire-red-dot', 'Crossfire'),
  hm3x: pieza('holosun-hm3x', 'HM3X'),
  tlr1: pieza('streamlight-tlr-1-hl', 'TLR-1 HL'),
};

const FUENTE_HOLOSUN = `Ficha de Holosun, consultada el ${FECHA_ES}`;
const FUENTE_VORTEX = `Ficha de Vortex, consultada el ${FECHA_ES}`;
const FUENTE_VECTOR = `Ficha de Vector Optics, consultada el ${FECHA_ES}`;
const FUENTE_STREAM = `Ficha de Streamlight, consultada el ${FECHA_ES}`;
const ESTANDAR = ' y estándar Picatinny (MIL-STD-1913)';

// Veredictos de la ranura «Óptica» (y los de las otras ranuras con pieza montada). Los textos siguen la
// regla de ADR-0016 §6: `compatible` pide evidencia en cada eslabón y la norma «pendiente de fuente primaria»
// nunca da confianza alta; un dato nulo da «sin datos suficientes» con el motivo concreto.
export const VEREDICTOS = {
  hs515gm: {
    v: 'compatible',
    motivo: 'Se monta directo sobre el raíl Picatinny de la parte superior, que es el que tiene esta réplica.',
    fuente: FUENTE_HOLOSUN + ESTANDAR,
    confianza: 'media',
  },
  hs510c: {
    v: 'compatible',
    motivo: 'Se monta directo sobre el raíl Picatinny de la parte superior.',
    fuente: FUENTE_HOLOSUN + ESTANDAR,
    confianza: 'media',
  },
  scrapper: {
    v: 'compatible',
    motivo: 'La ficha admite raíl Weaver y Picatinny, y la ranura es Picatinny.',
    fuente: FUENTE_VECTOR + ESTANDAR,
    confianza: 'media',
  },
  hs407c: {
    v: 'adaptador',
    motivo:
      'No encaja directo: tiene la huella de montaje «RMR» y tu ranura es Picatinny. Con una montura de huella RMR a Picatinny sí encaja; la propia ficha del fabricante dice que va aparte.',
    fuente: FUENTE_HOLOSUN,
    confianza: 'media',
  },
  hs407k: {
    v: 'desconocido',
    motivo:
      'No sé si encaja: tiene la huella «Holosun K» y en el catálogo todavía no hay ninguna montura de esa huella a Picatinny.',
    fuente: FUENTE_HOLOSUN,
    confianza: 'baja',
  },
  sparc: {
    v: 'desconocido',
    motivo:
      'No sé si encaja: la ficha del fabricante no dice cómo se monta (interfaz de montaje), así que no puedo compararla con tu raíl Picatinny.',
    fuente: FUENTE_VORTEX,
    confianza: 'baja',
  },
  crossfire: {
    v: 'desconocido',
    motivo:
      'No sé si encaja: la ficha del fabricante no indica la interfaz de montaje ni el objetivo, así que no puedo compararla con tu raíl Picatinny.',
    fuente: FUENTE_VORTEX,
    confianza: 'baja',
  },
  hm3x: {
    v: 'compatible',
    motivo: 'Montura abatible de liberación rápida para raíl Picatinny; va detrás de la óptica.',
    fuente: FUENTE_HOLOSUN + ESTANDAR,
    confianza: 'media',
  },
  tlr1: {
    v: 'compatible',
    motivo: 'Incluye llave para raíl Picatinny y la réplica tiene raíles RIS en el guardamanos (4 raíles publicados).',
    fuente: `${FUENTE_STREAM}; ficha de APS, consultada el ${FECHA_ES}${ESTANDAR}`,
    confianza: 'media',
  },
};

export const ADAPTADOR = {
  nombre: 'Montura de huella RMR a Picatinny',
  nota: 'Tipo de pieza propuesta por la compatibilidad. Todavía no tiene ficha en el catálogo de ejemplo: aquí no se muestra ninguna marca ni modelo.',
};

export const NOMBRES_V = {
  compatible: 'Compatible',
  adaptador: 'Con adaptador',
  incompatible: 'Incompatible',
  desconocido: 'Sin datos suficientes',
};
export const CONFIANZAS = { alta: 'Alta', media: 'Media', baja: 'Baja' };

// Ranuras de la réplica, por orden de uso. `est`: vacia, ocupada, serie (la trae la réplica), bloqueada, aviso, duda.
export const RANURAS = [
  { k: 'optic', n: 'Óptica', det: 'Raíl superior' },
  { k: 'magnifier', n: 'Aumento', det: 'Detrás de la óptica' },
  { k: 'light', n: 'Linterna', det: 'Raíl lateral' },
  { k: 'foregrip', n: 'Empuñadura delantera', det: 'Raíl inferior' },
  { k: 'muzzle', n: 'Bocacha', det: 'Boca del cañón' },
  { k: 'magazine', n: 'Cargador', det: 'De serie: 300 bolas' },
  { k: 'grip', n: 'Pistolete', det: 'De serie' },
  { k: 'stock', n: 'Culata', det: 'De serie' },
];

// Candidatas para la ranura Óptica, por orden: lo que encaja, luego lo que necesita algo, luego lo que no se sabe.
export const CANDIDATAS_OPTICA = ['hs515gm', 'hs510c', 'scrapper', 'hs407c', 'hs407k', 'sparc', 'crossfire'];

// ───────────────────────── iconos del sistema (packages/ui/src/components/iconos.tsx) ─────────────────────────
const ICONO = (d, extra = '') =>
  `<svg class="t6-icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true" focusable="false">${d}${extra}</svg>`;
export const ic = {
  check: ICONO('<path d="m5 12.5 4.5 4.5L19 7.5" />'),
  cruz: ICONO('<path d="m6 6 12 12M18 6 6 18" />'),
  desconocido: ICONO(
    '<circle cx="12" cy="12" r="9" stroke-dasharray="3 2.5" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17v.5" />',
  ),
  adaptador: ICONO('<path d="M3 9h5v6H3zM16 9h5v6h-5z" /><path d="M8 12h8M11 9v6M13 9v6" />'),
  info: ICONO('<circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" />'),
  flecha: ICONO('<path d="M4 12h15M14 7l5 5-5 5" />'),
  atras: ICONO('<path d="M20 12H5M10 7l-5 5 5 5" />'),
  mas: ICONO('<path d="M12 5v14M5 12h14" />'),
  candado: ICONO('<rect x="5" y="11" width="14" height="9" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />'),
  deshacer: ICONO('<path d="M9 5 4 10l5 5" /><path d="M4 10h10a5 5 0 0 1 0 10h-3" />'),
  rehacer: ICONO('<path d="m15 5 5 5-5 5" /><path d="M20 10H10a5 5 0 0 0 0 10h3" />'),
  enlace: ICONO('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />'),
  lista: ICONO('<path d="M9 6h11M9 12h11M9 18h11M4 6h.5M4 12h.5M4 18h.5" />'),
  cubo: ICONO('<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z" /><path d="M4 7.5 12 12l8-4.5M12 12v9" />'),
  plano: ICONO('<path d="M3 14h13l2-3h3v3l-2 2H3z" /><path d="M3 19h18M3 17.5v3M21 17.5v3" />'),
  externo: ICONO('<path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v6H4V6h6" />'),
  filtro: ICONO('<path d="M4 6h16M7 12h10M10 18h4" />'),
  reintentar: ICONO('<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5" />'),
};
const ICONO_V = { compatible: ic.check, adaptador: ic.adaptador, incompatible: ic.cruz, desconocido: ic.desconocido };

// ───────────────────────── componentes HTML (mismas clases que packages/ui) ─────────────────────────
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function insigniaT0(compacta = false) {
  return `<span class="t6-insignia t6-insignia--t0" data-nivel="T0"><i class="t6-insignia__nivel" aria-hidden="true"></i><span class="t6-sr">Fidelidad: </span><span class="t6-insignia__codigo">T0</span>${compacta ? '<span class="t6-sr"> · Ilustrativa</span>' : '<span class="t6-insignia__nombre">Ilustrativa</span>'}</span>`;
}

/** Insignia de compatibilidad completa (con motivo, fuente y confianza) o compacta. */
export function compat(id, { compacta = false, sinMotivo = false } = {}) {
  const d = VEREDICTOS[id];
  const nombre = NOMBRES_V[d.v];
  const cabeza = `<p class="t6-compat__veredicto">${ICONO_V[d.v]}${nombre}</p>`;
  if (compacta) {
    return `<div class="t6-compat t6-compat--${d.v} t6-compat--compacta">${cabeza}<p class="t6-sr">${esc(d.motivo)} Fuente: ${esc(d.fuente)}. Confianza ${CONFIANZAS[d.confianza].toLowerCase()}.</p></div>`;
  }
  return `<div class="t6-compat t6-compat--${d.v}">${cabeza}${sinMotivo ? '' : `<p class="t6-compat__motivo">${esc(d.motivo)}</p>`}<dl class="t6-compat__meta"><div><dt>Fuente</dt><dd>${esc(d.fuente)}</dd></div><div><dt>Confianza</dt><dd data-confianza="${d.confianza}"><span class="t6-compat__nivel" aria-hidden="true"><i></i><i></i><i></i></span>${CONFIANZAS[d.confianza]}</dd></div></dl></div>`;
}

export const boton = (txt, variante = 'acero', icono = '', cls = '') =>
  `<button type="button" class="t6-boton t6-boton--${variante}${cls ? ' ' + cls : ''}">${icono}${txt}</button>`;

/** Miniatura honesta de una pieza sin ilustración: marcador T0 con la cota publicada (nunca una imagen). */
export function marcadorT0(p, { grande = false } = {}) {
  const cota = p.largo ? `${coma(p.largo.mm)} mm de largo` : 'sin medida publicada';
  return `<span class="marcador-t0${grande ? ' marcador-t0--grande' : ''}" role="img" aria-label="Sin ilustración todavía. ${cota}"><span class="marcador-t0__caja"></span><span class="marcador-t0__txt">${grande ? 'Sin ilustración todavía' : 'Sin ilustración'}</span><span class="marcador-t0__cota">${cota}</span></span>`;
}

// ───────────────────────── la lámina: plano esquemático T0 con profundidad ─────────────────────────
// Escala: 1 unidad = 1 mm, fijada por el paso de ranura Picatinny (10,01 mm, interfaces.json): las piezas con
// cota publicada se dibujan a esa escala; el cuerpo de la réplica es una silueta ilustrativa, sin cotas.
// Luz: el flexo, arriba a la derecha → las sombras caen abajo a la izquierda.
const NODOS_BASE = {
  optic: { x: 395, y: 52 },
  magnifier: { x: 520, y: 52 },
  light: { x: 214, y: 78 },
  foregrip: { x: 250, y: 166 },
  muzzle: { x: 55, y: 123 },
  magazine: { x: 407, y: 262 },
  grip: { x: 548, y: 268 },
  stock: { x: 720, y: 142 },
};
const ALTO_SIN_DATO = 30;
const RAIL_Y = 84;

function volumenT0(p, x, y, { fantasma = false, aviso = false } = {}) {
  const w = p.largo ? p.largo.mm : 60;
  const h = p.alto ? p.alto.mm : ALTO_SIN_DATO;
  const cls = `vol${fantasma ? ' vol--fantasma' : ''}`;
  const sinAlto = !p.alto ? '<path class="vol__sin-dato" d="M0 0h' + w + '" />' : '';
  const cara = `<rect class="vol__cara" x="-5" y="5" width="${w}" height="${h}" />`;
  const cuerpo = `<rect class="vol__cuerpo" x="0" y="0" width="${w}" height="${h}" />`;
  const rayas = `<rect x="0" y="0" width="${w}" height="${h}" fill="url(#rayado)" />`;
  const rotulo = `<text class="vol__txt" x="${w / 2}" y="${h / 2 + 4}" text-anchor="middle">${esc(p.corto)}</text>`;
  void aviso;
  return `<g class="${cls}" transform="translate(${x} ${y})"><g class="capa-alta">${cara}${cuerpo}${rayas}${sinAlto}</g>${rotulo}</g>`;
}

function nodo(p, est, { sel, modo, numero }) {
  const cls = `nodo nodo--${est}${sel ? ' nodo--sel' : ''}`;
  const glifos = {
    vacia: '<path d="M-5 0h10M0-5v10" />',
    ocupada: '<path d="m-5 0 3.5 3.5L5-4" />',
    aviso: '<path d="M-7-3h5v6h-5zM2-3h5v6H2zM-2 0h4" />',
    duda: '<text y="4.5" text-anchor="middle" class="nodo__q">?</text>',
    bloqueada: '<rect x="-4.5" y="-1" width="9" height="6.5" /><path d="M-2.5-1v-2.5a2.5 2.5 0 0 1 5 0V-1" />',
    serie: '<circle r="2.2" class="nodo__punto" />',
  };
  const interior = modo === 'numeros' && est !== 'serie' ? `<text y="4.5" text-anchor="middle" class="nodo__num">${numero}</text>` : glifos[est];
  return `<g class="${cls}" transform="translate(${p.x} ${p.y})">${sel ? '<circle class="nodo__halo" r="19" />' : ''}<circle class="nodo__aro" r="12.5" />${interior}</g>`;
}

const ETIQUETA = {
  optic: ['top', 'Óptica'],
  magnifier: ['top', 'Aumento'],
  light: ['top', 'Linterna'],
  muzzle: ['top', 'Bocacha'],
  stock: ['top', 'Culata'],
  foregrip: ['bot', 'Empuñadura delantera'],
  magazine: ['bot', 'Cargador'],
  grip: ['bot', 'Pistolete'],
};

/**
 * @param {object} o
 * @param {Record<string,string>} o.montadas  ranura → id de pieza montada
 * @param {{ranura:string, pieza:string, tipo:'adaptador'|'duda'|'ok'}|null} o.vista  pieza en vista previa
 * @param {string|null} o.sel  ranura seleccionada
 * @param {'etiquetas'|'numeros'|'pines'} o.modo
 * @param {Record<string,string>} o.estados  ranura → estado del nodo
 */
export const ultimo = { nodos: null };
export function hojaSvg({ montadas = {}, vista = null, sel = null, modo = 'etiquetas', estados = {}, titulo = '' }) {
  const NODOS = structuredClone(NODOS_BASE);
  const piezas = [];
  const pos = {
    optic: (p) => [345, RAIL_Y - (p.alto ? p.alto.mm : ALTO_SIN_DATO)],
    magnifier: (p) => [445, RAIL_Y - (p.alto ? p.alto.mm : ALTO_SIN_DATO)],
    light: () => [168, 100],
  };
  for (const [k, id] of Object.entries(montadas)) {
    const p = P[id];
    const [x, y] = pos[k](p);
    piezas.push(volumenT0(p, x, y));
    const ancho = p.largo ? p.largo.mm : 60;
    NODOS[k] = { ...NODOS[k], x: x + ancho / 2, y: Math.max(y - 22, 30) };
    if (k === 'light') NODOS[k] = { x: x + ancho / 2, y: y - 20 };
  }
  let fantasma = '';
  if (vista) {
    const p = P[vista.pieza];
    const [x, y] = pos[vista.ranura](p);
    if (vista.tipo === 'adaptador') {
      const h = p.alto ? p.alto.mm : ALTO_SIN_DATO;
      const w = p.largo ? p.largo.mm : 60;
      fantasma = `<g class="vista vista--adaptador"><g transform="translate(${x} ${RAIL_Y - 10})"><rect class="vista__adaptador" x="-6" y="0" width="${w + 12}" height="10" /></g>${volumenT0(p, x, RAIL_Y - 10 - h, { fantasma: true })}</g>`;
      NODOS[vista.ranura] = { x: x + w / 2, y: Math.max(RAIL_Y - 10 - h - 22, 30) };
    } else {
      fantasma = `<g class="vista vista--${vista.tipo}">${volumenT0(p, x, y, { fantasma: true })}</g>`;
      const w = p.largo ? p.largo.mm : 60;
      NODOS[vista.ranura] = { x: x + w / 2, y: Math.max(y - 22, 30) };
    }
  }
  ultimo.nodos = NODOS;
  const nodos = Object.keys(NODOS)
    .map((k, i) => {
      const est = estados[k] ?? (montadas[k] ? 'ocupada' : 'vacia');
      const numero = RANURAS.findIndex((r) => r.k === k) + 1;
      return nodo(NODOS[k], est, { sel: sel === k, modo, numero: numero || i + 1 });
    })
    .join('');
  let etiquetas = '';
  if (modo === 'etiquetas') {
    for (const [k, [lado, nombre]] of Object.entries(ETIQUETA)) {
      const n = NODOS[k];
      const ly = lado === 'top' ? -22 : 336;
      const id = montadas[k] ?? (vista && vista.ranura === k ? vista.pieza : null);
      const sub = id ? P[id].corto + (vista && vista.ranura === k && vista.tipo === 'adaptador' ? ' + montura' : '') : estados[k] === 'serie' ? 'de serie' : 'vacía';
      const y1 = lado === 'top' ? n.y - 13 : n.y + 13;
      const yt = lado === 'top' ? ly : ly;
      etiquetas += `<g class="etq${sel === k ? ' etq--sel' : ''}"><path class="etq__linea" d="M${n.x} ${y1}V${lado === 'top' ? ly + 8 : ly - 22}" /><text class="etq__n" x="${n.x}" y="${yt - (lado === 'top' ? 10 : -4)}" text-anchor="middle">${nombre}</text><text class="etq__s" x="${n.x}" y="${yt + (lado === 'top' ? 4 : 18)}" text-anchor="middle">${esc(sub)}</text></g>`;
    }
  }
  if (modo === 'pines' && sel) {
    // solo la etiqueta de lo seleccionado: el lienzo queda limpio
    const [, nombre] = ETIQUETA[sel];
    const n = NODOS[sel];
    etiquetas = `<g class="etq etq--sel"><text class="etq__n" x="${n.x}" y="${n.y - 26}" text-anchor="middle">${nombre}</text></g>`;
  }
  // Silueta: capas de atrás adelante. La sombra de cada capa la da `filter: drop-shadow` en CSS (banco.css).
  const ticks = (x0, x1, y, h) => {
    let d = '';
    for (let x = x0; x <= x1; x += pasoPicatinny) d += `M${x.toFixed(1)} ${y}v${h}`;
    return d;
  };
  const cuerpo = `
  <g class="capa-suelo"><ellipse class="sombra-suelo" cx="415" cy="318" rx="395" ry="10" /></g>
  <g class="capa-fondo">
    <path class="ln fill-b" d="M378 206h58l8 90q-26 6-60 2z" />
    <path class="hach" d="M392 206l4 88M404 206l4 90M416 206l4 90M428 206l4 90" />
    <path class="ln-f fill-b" d="M630 118L782 102Q792 101 792 111L795 184Q795 193 786 191L630 152Z" />
  </g>
  <g class="capa-1">
    <path class="ln fill-b" d="M560 120h90v26h-90z" />
    <path class="hach" d="M572 146v-26M584 146v-26M596 146v-26M608 146v-26" />
    <path class="ln" d="M776 104l4 86M640 126l134-16" />
    <path class="ln fill-c" d="M662 154l40 14v-8l-40-14z" />
  </g>
  <g class="capa-2">
    <path class="ln fill-a" d="M512 206h48l30 82q2 8-6 8l-38 6q-8 0-10-8l-18-44z" />
    <path class="hach" d="M540 252l8 36M552 250l8 36M564 248l8 36" />
    <path class="ln" d="M452 200q0 30 30 30l22-26" />
    <path class="ln fill-a" d="M345 162h215v44H372v-6h-27z" />
    <circle class="ln fill-c" cx="530" cy="184" r="7" />
  </g>
  <g class="capa-3">
    <path class="ln fill-c" d="M30 112h50v22H30z" />
    <path class="ln" d="M38 112v22M46 112v22M54 112v22M62 112v22" />
    <path class="ln fill-a" d="M80 118h52v10H80z" />
    <path class="ln-f fill-a" d="M130 92h215l8 4q4 2 4 6v52h-227z" />
    <path class="hach" d="M146 144h180M146 134h180" />
    <path class="ln" d="M150 110h20v30h-20zM182 110h20v30h-20zM214 110h20v30h-20zM246 110h20v30h-20zM278 110h20v30h-20z" />
    <path class="ln-f fill-a" d="M345 92h215v70H345z" />
    <path class="ln fill-c" d="M400 112h70v28h-70z" />
    <path class="ln" d="M486 118h22v14h-22z" />
    <path class="ln" d="M540 96l36 0 0 8-36 0z" />
    <path class="hach" d="M351 150h203M351 156h203" />
  </g>
  <g class="capa-riel">
    <path class="ln-f fill-c" d="M110 ${RAIL_Y}h450v8H110z" />
    <path class="rl" d="${ticks(112, 556, RAIL_Y, 8)}" />
    <path class="ln fill-c" d="M130 162h215v7H130z" />
    <path class="rl" d="${ticks(133, 342, 162, 7)}" />
  </g>`;
  return `<svg class="hoja-svg" viewBox="${modo === 'etiquetas' ? '0 -52 840 400' : '10 4 820 318'}" role="img" aria-label="${esc(titulo || 'Plano esquemático de la réplica con sus ranuras')}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <pattern id="rayado" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path class="rayado" d="M0 0v6" /></pattern>
  </defs>
  ${cuerpo}
  <g class="capa-piezas">${piezas.join('')}${fantasma}</g>
  <g class="capa-nodos">${etiquetas}${nodos}</g>
</svg>`;
}

/** Texto del interruptor 2D/3D: el 3D solo si todas las piezas montadas tienen modelo (ADR-0016). Hoy: ninguna. */
export function motivo3d(montadas) {
  const n = Object.keys(montadas).length;
  return n === 0
    ? '3D no disponible: la réplica todavía no tiene modelo 3D'
    : `3D no disponible: 0 de ${n + 1} piezas (réplica incluida) tienen modelo 3D`;
}

export { coma };
