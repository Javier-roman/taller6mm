// Genera las tres propuestas (a, b, c) y la hoja de estados a partir de la semilla de ejemplo.
// Uso: node docs/informes/banco-propuestas/generar.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ADAPTADOR,
  CANDIDATAS_OPTICA,
  FECHA_ES,
  P,
  RANURAS,
  VEREDICTOS,
  boton,
  coma,
  compat,
  esc,
  hojaSvg,
  ultimo,
  ic,
  insigniaT0,
  marcadorT0,
  motivo3d,
  pasoPicatinny,
  replica,
} from './lib.mjs';
import { paginaEstados } from './estados.mjs';
import { variantes } from './variantes.mjs';

const raiz = dirname(fileURLToPath(import.meta.url));

// ───────────────────────── escenarios ─────────────────────────
const SERIE = { magazine: 'serie', grip: 'serie', stock: 'serie' };
export const ESCENARIOS = {
  principal: {
    montadas: { optic: 'hs515gm', magnifier: 'hm3x', light: 'tlr1' },
    sel: 'optic',
    vista: null,
    estados: { ...SERIE },
    cand: 'hs515gm',
  },
  'no-encaja': {
    montadas: { light: 'tlr1' },
    sel: 'optic',
    vista: { ranura: 'optic', pieza: 'hs407c', tipo: 'adaptador' },
    estados: { ...SERIE, optic: 'aviso' },
    cand: 'hs407c',
  },
  'no-se': {
    montadas: { light: 'tlr1' },
    sel: 'optic',
    vista: { ranura: 'optic', pieza: 'sparc', tipo: 'duda' },
    estados: { ...SERIE, optic: 'duda' },
    cand: 'sparc',
  },
};

// ───────────────────────── piezas de interfaz comunes ─────────────────────────
const ESTADO_TXT = { vacia: 'Vacía', ocupada: 'Montada', serie: 'De serie', aviso: 'Con adaptador', duda: 'Sin datos', bloqueada: 'Bloqueada' };
const ICO_EST = { vacia: ic.mas, ocupada: ic.check, serie: '', aviso: ic.adaptador, duda: ic.desconocido, bloqueada: ic.candado };

export function estadoRanura(esc_, k) {
  if (esc_.estados[k]) return esc_.estados[k];
  return esc_.montadas[k] ? 'ocupada' : 'vacia';
}

export function listaRanuras(esc_, { corta = false } = {}) {
  const items = RANURAS.map((r) => {
    const est = estadoRanura(esc_, r.k);
    const id = esc_.montadas[r.k] ?? (esc_.vista && esc_.vista.ranura === r.k ? esc_.vista.pieza : null);
    const det = id ? `<b>${esc(P[id].marca)} ${esc(P[id].corto)}</b>${esc_.vista && esc_.vista.ranura === r.k ? ' · vista previa' : ''}` : esc(r.det);
    const cur = esc_.sel === r.k ? ' aria-current="true"' : '';
    const ico = est === 'serie' ? '<span aria-hidden="true">·</span>' : ICO_EST[est];
    return `<li><button type="button" class="ranura"${cur}><span class="ranura__ico ranura__ico--${est}">${ico}</span><span class="ranura__txt"><span class="ranura__nombre">${r.n}</span><span class="ranura__det">${corta ? '' : det}</span></span><span class="ranura__estado">${ESTADO_TXT[est]}</span></button></li>`;
  });
  return `<ul class="ranuras">${items.join('')}</ul>`;
}

const datosCandidata = (p) => {
  const l = p.largo ? `Largo ${coma(p.largo.mm)} mm` : 'Largo sin dato';
  return `${l} · ficha ${esc(p.marca)}`;
};

/** Tarjeta de candidata. `abierta`: con veredicto completo y acciones. */
export function tarjetaCand(id, { abierta = false, montada = false, acciones = '' } = {}) {
  const p = P[id];
  const cur = abierta ? ' aria-current="true"' : '';
  const cabeza = `<div class="cand__cab">${marcadorT0(p)}<div><p class="cand__marca">${esc(p.marca)}</p><h3 class="cand__nombre">${esc(p.corto)}</h3><p class="cand__datos">${datosCandidata(p)}</p></div></div>`;
  if (!abierta) {
    return `<li class="cand">${cabeza}<div class="cand__tira">${compat(id, { compacta: true })}${montada ? '<span class="t6-chip t6-chip--ok">Montada</span>' : boton('Probar', 'acero', '', 't6-boton--pequeno')}</div></li>`;
  }
  return `<li class="cand"${cur}>${cabeza}${compat(id)}${acciones}</li>`;
}

export function bloqueAdaptador() {
  return `<div class="adaptador"><h4>${ic.adaptador} Se añade contigo: ${esc(ADAPTADOR.nombre)}</h4><p>Tipo de pieza propuesta. Todavía no tiene ficha en el catálogo de ejemplo, así que aquí no se nombra ninguna marca ni modelo.</p></div>`;
}

/** Devuelve { cuerpo, pie }: lo que se explica y la acción principal (el pie va fijo y visible sin desplazarse). */
export function accionesCand(id, { montada = false, siguiente = '' } = {}) {
  const v = VEREDICTOS[id].v;
  const ficha = `<a class="t6-boton t6-boton--acero" href="#ficha" aria-label="Ficha del fabricante">Ficha ${ic.externo}</a>`;
  if (montada) return { cuerpo: '', pie: `${siguiente}<div class="cand__tira">${boton('Quitar', 'acero', ic.cruz)}${ficha}</div>` };
  if (v === 'compatible') return { cuerpo: '', pie: `<div class="cand__tira">${boton('Montar en la óptica', 'laton', ic.check)}${ficha}</div>` };
  if (v === 'adaptador') {
    return {
      cuerpo: `${bloqueAdaptador()}<p class="atajos">Se añaden dos piezas en un clic. Se puede deshacer (<span class="kbd">Ctrl+Z</span>).</p>`,
      pie: `${boton('Montar óptica y montura', 'laton', ic.adaptador)}<div class="cand__tira">${boton('Elegir otra óptica', 'acero')}${ficha}</div>`,
    };
  }
  return {
    cuerpo: `<dl class="sabemos">${sabemos(id)}</dl><p class="atajos">Si la montas sin verificar, queda marcada así en tu montaje y en el enlace que compartas.</p>`,
    pie: `${boton('Ver las 3 que sí encajan', 'laton', ic.filtro)}<div class="cand__tira">${boton('Montar sin verificar', 'acero')}${ficha}</div>`,
  };
}

function sabemos(id) {
  const p = P[id];
  const filas = [];
  if (p.largo) filas.push(['Largo del cuerpo', `${p.largo.orig} (${coma(p.largo.mm)} mm)`]);
  if (p.alto) filas.push(['Alto del cuerpo', `${p.alto.orig}`]);
  filas.push(['Fuente', `Ficha de ${esc(p.marca)}, <time style="white-space:nowrap">${FECHA_ES}</time>`]);
  const normal = filas.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  return `${normal}<div class="falta"><dt>Cómo se monta (interfaz)</dt><dd>La ficha no lo dice</dd></div>`;
}

export function barraDatos(esc_, { nota = true } = {}) {
  const n = Object.keys(esc_.montadas).length;
  const nVista = esc_.vista ? 1 : 0;
  const hayDuda = esc_.vista && esc_.vista.tipo === 'duda';
  const hayAd = esc_.vista && esc_.vista.tipo === 'adaptador';
  const estado = hayDuda
    ? `<span class="estado-global" style="color:var(--estado-desconocido)">${ic.desconocido} ${n} encajan · 1 sin datos</span>`
    : hayAd
      ? `<span class="estado-global" style="color:var(--estado-aviso)">${ic.adaptador} ${n} encajan · 1 necesita montura</span>`
      : `<span class="estado-global">${ic.check} Todo encaja (${n} ${n === 1 ? 'pieza' : 'piezas'})</span>`;
  void nVista;
  return `<dl class="datos">
    <div><dt>Montaje</dt><dd>${estado}</dd></div>
    <div><dt>Longitud total</dt><dd>Sin dato</dd>${nota ? '<small>La ficha de APS no la aclara</small>' : ''}</div>
    <div><dt>Peso de la réplica</dt><dd>2,8 kg</dd>${nota ? `<small>Ficha de APS · ${FECHA_ES}</small>` : ''}</div>
    <div><dt>Peor nivel de fidelidad</dt><dd>${insigniaT0(true)}</dd></div>
  </dl>`;
}

export function vistas(esc_) {
  return `<div class="vistas" role="group" aria-label="Tipo de vista"><button type="button" aria-pressed="true">${ic.plano} 2D</button><button type="button" aria-disabled="true" aria-describedby="m3d">${ic.cubo} 3D</button></div><p class="motivo-3d" id="m3d">${motivo3d(esc_.montadas)}</p>`;
}

export function hoja(esc_, modo, extra = {}) {
  const svg = hojaSvg({ montadas: esc_.montadas, vista: esc_.vista, sel: esc_.sel, estados: esc_.estados, modo, titulo: `Plano esquemático de la ${replica.marca} ${replica.modelo}. ${resumenTexto(esc_)}`, ...extra });
  return `<div class="hoja">${svg}<div class="hoja__pie"><span class="regla"><i></i> Escala: ranura Picatinny = ${coma(pasoPicatinny, 2)} mm</span><span>${insigniaT0(true)} Plano ilustrativo, sin cotas de la réplica</span></div></div>`;
}

export function resumenTexto(esc_) {
  const m = Object.entries(esc_.montadas).map(([k, id]) => `${RANURAS.find((r) => r.k === k).n}: ${P[id].marca} ${P[id].corto}`);
  return m.length ? `Montado: ${m.join('; ')}.` : 'Sin piezas montadas.';
}

export function shell({ titulo, css, cuerpo, bodyClass = '', tema = '', extraHead = '', enRaiz = false }) {
  const ui = enRaiz ? '../../../packages/ui/src/styles' : '../../../../packages/ui/src/styles';
  const comun = enRaiz ? '_comun' : '../_comun';
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(titulo)}</title>
<link rel="stylesheet" href="${ui}/tokens.css">
<link rel="stylesheet" href="${ui}/base.css">
<link rel="stylesheet" href="${ui}/nucleo.css">
<link rel="stylesheet" href="${ui}/componentes.css">
<link rel="stylesheet" href="${ui}/controles.css">
<link rel="stylesheet" href="${ui}/datos.css">
<link rel="stylesheet" href="${comun}/fuentes.css">
<link rel="stylesheet" href="${comun}/banco.css">
<link rel="stylesheet" href="${css}">
${tema}${extraHead}
</head>
<body class="${bodyClass}">
${cuerpo}
</body>
</html>
`;
}

export const banda = `<div class="demo-banda"><b>Datos de ejemplo</b> Prototipo de diseño con la semilla de ejemplo del catálogo (consulta del ${FECHA_ES}). No es el producto.</div>`;

export function cabeceraReplica() {
  return `<div class="migas"><a href="#armeria">${ic.atras} La Armería</a><span aria-hidden="true">/</span><strong>${esc(replica.marca)} ${esc(replica.modelo)}</strong><span class="t6-chip">${replica.mecanismo}</span></div>`;
}
export const deshacerRehacer = `<div class="fila"><button type="button" class="t6-boton t6-boton--acero" aria-label="Deshacer (Ctrl+Z)">${ic.deshacer}<span>Deshacer</span></button><button type="button" class="t6-boton t6-boton--acero" aria-label="Rehacer (Ctrl+Mayús+Z)">${ic.rehacer}</button></div>`;
export const compartir = `<button type="button" class="t6-boton t6-boton--acero">${ic.enlace} Compartir enlace</button>`;

export const util = {
  ultimo,
  boton,
  compat,
  ic,
  esc,
  insigniaT0,
  marcadorT0,
  motivo3d,
  coma,
  replica,
  P,
  RANURAS,
  VEREDICTOS,
  CANDIDATAS_OPTICA,
  FECHA_ES,
  listaRanuras,
  tarjetaCand,
  accionesCand,
  barraDatos,
  vistas,
  hoja,
  shell,
  banda,
  cabeceraReplica,
  deshacerRehacer,
  compartir,
  resumenTexto,
  ESCENARIOS,
  bloqueAdaptador,
  estadoRanura,
};

// ───────────────────────── generación ─────────────────────────
for (const [id, v] of Object.entries(variantes)) {
  mkdirSync(join(raiz, id), { recursive: true });
  for (const [pagina, html] of Object.entries(v(util))) {
    writeFileSync(join(raiz, id, `${pagina}.html`), html);
  }
}
writeFileSync(join(raiz, 'estados.html'), paginaEstados({ ...util, hojaSvg }));
console.log('Propuestas generadas.');
