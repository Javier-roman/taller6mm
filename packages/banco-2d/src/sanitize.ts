// Saneado de fragmentos SVG que llegan del resolutor de activos (ADR-0011: nada entra sin pasar la puerta).
// Método: tokenizador XML mínimo y propio → árbol → RE-SERIALIZACIÓN desde cero con lista blanca de elementos y de
// atributos. Nunca se «filtra el texto en su sitio»: lo que no está en la lista blanca simplemente no existe en la salida.
// Se RECHAZA el fragmento entero (no se limpia) ante cualquier cosa que huela a ataque: comentarios, CDATA, DOCTYPE,
// entidades, `<script>`, `<style>`, `<foreignObject>`, `<use>`, `<image>`, animaciones, `on*`, `style`, `href` no local,
// `url()` que no sea `#id` del propio fragmento. Los atributos inofensivos que no conocemos se descartan y se cuentan.
// Sin `new RegExp` armadas con texto: solo comparaciones, conjuntos y recorridos de caracteres.

export const MAX_FRAGMENT_LENGTH = 40_000;
export const MAX_FRAGMENT_ELEMENTS = 300;
export const MAX_FRAGMENT_DEPTH = 10;
/** Magnitud máxima de cualquier número: más allá solo sirve para desbordar el rasterizador. */
export const MAX_FRAGMENT_NUMBER = 100_000;

export interface SanitizeOptions {
  /** Prefijo de los `id` del fragmento (evita colisiones entre dos SVG o entre piezas de la misma página). */
  readonly idPrefix: string;
  readonly maxLength?: number;
}

export type SanitizeResult =
  | {
      readonly ok: true;
      /** viewBox del fragmento (`[x, y, ancho, alto]`); si no trae `<svg>` raíz, 0 0 100 100. */
      readonly viewBox: readonly [number, number, number, number];
      /** Contenido saneado, listo para ir dentro de un `<g>` o `<svg>` nuestro. */
      readonly markup: string;
      readonly descartados: number;
    }
  | { readonly ok: false; readonly motivo: string };

const ELEMENTS: ReadonlyMap<string, string> = new Map(
  [
    'svg',
    'g',
    'path',
    'rect',
    'circle',
    'ellipse',
    'line',
    'polyline',
    'polygon',
    'defs',
    'linearGradient',
    'radialGradient',
    'stop',
    'clipPath',
    'title',
    'desc',
  ].map((n) => [n.toLowerCase(), n]),
);

/** Elementos que, de aparecer, invalidan todo el fragmento (no se descartan en silencio). */
const FORBIDDEN = new Set([
  'script',
  'style',
  'foreignobject',
  'use',
  'image',
  'a',
  'iframe',
  'object',
  'embed',
  'animate',
  'animatemotion',
  'animatetransform',
  'set',
  'feimage',
  'filter',
  'mask',
  'pattern',
  'symbol',
  'marker',
  'switch',
  'view',
  'text',
  'tspan',
  'textpath',
  'audio',
  'video',
  'canvas',
  'link',
  'meta',
  'base',
  'html',
  'body',
]);

type Kind = 'num' | 'list' | 'paint' | 'transform' | 'path' | 'id' | 'ref' | 'url' | 'enum';

const ATTRS: ReadonlyMap<string, { kind: Kind; values?: readonly string[] }> = new Map([
  ['x', { kind: 'num' }],
  ['y', { kind: 'num' }],
  ['width', { kind: 'num' }],
  ['height', { kind: 'num' }],
  ['cx', { kind: 'num' }],
  ['cy', { kind: 'num' }],
  ['r', { kind: 'num' }],
  ['rx', { kind: 'num' }],
  ['ry', { kind: 'num' }],
  ['x1', { kind: 'num' }],
  ['y1', { kind: 'num' }],
  ['x2', { kind: 'num' }],
  ['y2', { kind: 'num' }],
  ['fx', { kind: 'num' }],
  ['fy', { kind: 'num' }],
  ['offset', { kind: 'num' }],
  ['opacity', { kind: 'num' }],
  ['fill-opacity', { kind: 'num' }],
  ['stroke-opacity', { kind: 'num' }],
  ['stop-opacity', { kind: 'num' }],
  ['stroke-width', { kind: 'num' }],
  ['stroke-miterlimit', { kind: 'num' }],
  ['d', { kind: 'path' }],
  ['points', { kind: 'list' }],
  ['stroke-dasharray', { kind: 'list' }],
  ['viewbox', { kind: 'list' }],
  ['transform', { kind: 'transform' }],
  ['gradienttransform', { kind: 'transform' }],
  ['fill', { kind: 'paint' }],
  ['stroke', { kind: 'paint' }],
  ['stop-color', { kind: 'paint' }],
  ['clip-path', { kind: 'url' }],
  ['id', { kind: 'id' }],
  ['href', { kind: 'ref' }],
  ['xlink:href', { kind: 'ref' }],
  ['stroke-linecap', { kind: 'enum', values: ['butt', 'round', 'square'] }],
  ['stroke-linejoin', { kind: 'enum', values: ['miter', 'round', 'bevel'] }],
  ['fill-rule', { kind: 'enum', values: ['nonzero', 'evenodd'] }],
  ['clip-rule', { kind: 'enum', values: ['nonzero', 'evenodd'] }],
  ['gradientunits', { kind: 'enum', values: ['userSpaceOnUse', 'objectBoundingBox'] }],
  ['clippathunits', { kind: 'enum', values: ['userSpaceOnUse', 'objectBoundingBox'] }],
  ['spreadmethod', { kind: 'enum', values: ['pad', 'reflect', 'repeat'] }],
]);

/** Nombre canónico (con mayúsculas) de los atributos que lo necesitan al serializar. */
const ATTR_CANON: ReadonlyMap<string, string> = new Map([
  ['viewbox', 'viewBox'],
  ['gradienttransform', 'gradientTransform'],
  ['gradientunits', 'gradientUnits'],
  ['clippathunits', 'clipPathUnits'],
  ['spreadmethod', 'spreadMethod'],
]);

interface XNode {
  readonly tag: string;
  readonly attrs: Map<string, string>;
  readonly children: XNode[];
  text: string;
}

const isDigit = (c: string) => c >= '0' && c <= '9';
const isAlpha = (c: string) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
const isWs = (c: string) => c === ' ' || c === '\n' || c === '\t' || c === '\r';
const isNameChar = (c: string) => isAlpha(c) || isDigit(c) || c === '-' || c === '_' || c === ':';

class Rechazo extends Error {}
const rechaza = (motivo: string): never => {
  throw new Rechazo(motivo);
};

/** Número SVG: signo opcional, dígitos y punto, exponente opcional y `%` final opcional. */
export function isSvgNumber(s: string): boolean {
  const t = s.trim();
  if (t === '' || t.length > 24) return false;
  let i = 0;
  if (t[i] === '+' || t[i] === '-') i++;
  let digitos = 0;
  while (i < t.length && isDigit(t[i] ?? '')) {
    i++;
    digitos++;
  }
  if (t[i] === '.') {
    i++;
    while (i < t.length && isDigit(t[i] ?? '')) {
      i++;
      digitos++;
    }
  }
  if (digitos === 0) return false;
  if (t[i] === 'e' || t[i] === 'E') {
    i++;
    if (t[i] === '+' || t[i] === '-') i++;
    let exp = 0;
    while (i < t.length && isDigit(t[i] ?? '')) {
      i++;
      exp++;
    }
    if (exp === 0) return false;
  }
  const finNumero = i;
  if (t[i] === '%') i++;
  return i === t.length && Math.abs(Number(t.slice(0, finNumero))) <= MAX_FRAGMENT_NUMBER;
}

/** Fin del número que empieza en `i` (signo, dígitos, punto y exponente), o -1 si ahí no hay ninguno. */
function finDeNumero(s: string, i: number): number {
  let j = i;
  if (s[j] === '+' || s[j] === '-') j++;
  const ini = j;
  while (isDigit(s[j] ?? '')) j++;
  let digitos = j - ini;
  if (s[j] === '.') {
    j++;
    const dec = j;
    while (isDigit(s[j] ?? '')) j++;
    digitos += j - dec;
  }
  if (digitos === 0) return -1;
  if (s[j] === 'e' || s[j] === 'E') {
    let k = j + 1;
    if (s[k] === '+' || s[k] === '-') k++;
    const exp = k;
    while (isDigit(s[k] ?? '')) k++;
    if (k === exp) return -1;
    j = k;
  }
  return j;
}

/** Lista de números (separados por espacio o coma). Con `letras`, admite además los comandos de trazo de `d`. */
function validNumberList(s: string, letras: string): boolean {
  if (s.length > 20_000) return false;
  let i = 0;
  while (i < s.length) {
    const c = s[i] ?? '';
    if (isWs(c) || c === ',' || letras.includes(c)) {
      i++;
      continue;
    }
    const fin = finDeNumero(s, i);
    if (fin < 0 || Math.abs(Number(s.slice(i, fin))) > MAX_FRAGMENT_NUMBER) return false;
    i = fin;
  }
  return true;
}

const TRANSFORM_FUNCTIONS = new Set(['translate', 'scale', 'rotate', 'matrix', 'skewX', 'skewY']);

/** Solo `funcion(números)`, una detrás de otra. */
function validTransform(s: string): boolean {
  if (s.length > 400) return false;
  let i = 0;
  while (i < s.length) {
    if (isWs(s[i] ?? '') || s[i] === ',') {
      i++;
      continue;
    }
    const abre = s.indexOf('(', i);
    const cierra = s.indexOf(')', abre);
    if (abre < 0 || cierra < 0) return false;
    if (!TRANSFORM_FUNCTIONS.has(s.slice(i, abre).trim())) return false;
    if (!validNumberList(s.slice(abre + 1, cierra), '')) return false;
    i = cierra + 1;
  }
  return true;
}

function validColor(v: string): boolean {
  if (v === 'none' || v === 'currentColor' || v === 'transparent') return true;
  if (v[0] !== '#') return false;
  const h = v.slice(1);
  if (h.length !== 3 && h.length !== 6) return false;
  for (const ch of h) {
    const ok = isDigit(ch) || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F');
    if (!ok) return false;
  }
  return true;
}

/** `id` válido: letra inicial y hasta 32 letras, dígitos, `-` o `_`. */
function validId(v: string): boolean {
  if (v.length === 0 || v.length > 32 || !isAlpha(v[0] ?? '')) return false;
  for (const ch of v) if (!(isAlpha(ch) || isDigit(ch) || ch === '-' || ch === '_')) return false;
  return true;
}

/** `url(#id)` → `id`, o `null` si no tiene exactamente esa forma. */
function localUrlId(v: string): string | null {
  const t = v.trim();
  if (!t.startsWith('url(') || !t.endsWith(')')) return null;
  const inner = t.slice(4, -1).trim();
  if (inner[0] !== '#') return null;
  const id = inner.slice(1);
  return validId(id) ? id : null;
}

const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escAttr = (s: string) => s.replace(/[&<>"]/g, (c) => ESCAPES[c] ?? '');
const escText = (s: string) => s.replace(/[&<>]/g, (c) => ESCAPES[c] ?? '');

const ENTIDADES: ReadonlyMap<string, string> = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
]);

function decodeText(raw: string): string {
  if (!raw.includes('&')) return raw;
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i] ?? '';
    if (c !== '&') {
      out += c;
      continue;
    }
    const fin = raw.indexOf(';', i);
    if (fin < 0 || fin - i > 6) return rechaza('entidad no admitida');
    const nombre = raw.slice(i + 1, fin);
    const v = ENTIDADES.get(nombre);
    if (v === undefined) return rechaza('entidad no admitida');
    out += v;
    i = fin;
  }
  return out;
}

/**
 * Caracteres que no pintan nada pero cambian lo que se lee o rompen el texto: controles C0/C1, marcas bidi (U+061C,
 * U+200E/F, U+202A-202E, U+2066-2069), invisibles (U+200B-200D, U+2060, U+FEFF), separadores de línea y sustitutos sueltos.
 */
export function esCaracterPeligroso(c: number): boolean {
  return (
    (c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d) ||
    (c >= 0x7f && c < 0xa0) ||
    c === 0x061c ||
    (c >= 0x200b && c <= 0x200f) ||
    (c >= 0x2028 && c <= 0x202e) ||
    (c >= 0x2060 && c <= 0x206f) ||
    c === 0xfeff ||
    (c >= 0xd800 && c <= 0xdfff)
  );
}

function hayPeligrosos(s: string): boolean {
  // El iterador de cadenas une los pares sustitutos: un código D800-DFFF aquí es siempre un sustituto suelto.
  for (const ch of s) if (esCaracterPeligroso(ch.codePointAt(0) ?? 0)) return true;
  return false;
}

function parse(src: string): XNode[] {
  const raiz: XNode = { tag: '#raiz', attrs: new Map(), children: [], text: '' };
  const pila: XNode[] = [raiz];
  let elementos = 0;
  let i = 0;
  while (i < src.length) {
    const actual = pila[pila.length - 1] as XNode;
    if (src[i] !== '<') {
      const fin = src.indexOf('<', i);
      const texto = src.slice(i, fin < 0 ? src.length : fin);
      i = fin < 0 ? src.length : fin;
      if (texto.trim() === '') continue;
      if (actual.tag !== 'title' && actual.tag !== 'desc') rechaza('texto fuera de title/desc');
      actual.text += decodeText(texto);
      continue;
    }
    const sig = src[i + 1] ?? '';
    if (sig === '!' || sig === '?') rechaza('comentario, CDATA, DOCTYPE o instrucción de proceso');
    if (sig === '/') {
      const fin = src.indexOf('>', i);
      if (fin < 0) rechaza('etiqueta de cierre sin terminar');
      const nombre = src
        .slice(i + 2, fin)
        .trim()
        .toLowerCase();
      if (pila.length < 2 || (pila[pila.length - 1] as XNode).tag.toLowerCase() !== nombre)
        rechaza('cierre sin pareja');
      pila.pop();
      i = fin + 1;
      continue;
    }
    // Apertura.
    let j = i + 1;
    while (j < src.length && isNameChar(src[j] ?? '')) j++;
    const nombreOriginal = src.slice(i + 1, j);
    const nombre = nombreOriginal.toLowerCase();
    if (nombre === '') rechaza('etiqueta sin nombre');
    if (FORBIDDEN.has(nombre)) rechaza(`elemento prohibido <${nombre}>`);
    const canonico = ELEMENTS.get(nombre);
    if (canonico === undefined) rechaza(`elemento no admitido <${nombre}>`);
    if (actual.tag === 'title' || actual.tag === 'desc') rechaza('elemento dentro de title/desc');
    if (canonico === 'svg' && pila.length > 1) rechaza('<svg> anidado');
    elementos++;
    if (elementos > MAX_FRAGMENT_ELEMENTS) rechaza('demasiados elementos');
    const attrs = new Map<string, string>();
    let autocierre = false;
    for (;;) {
      while (j < src.length && isWs(src[j] ?? '')) j++;
      const c = src[j] ?? '';
      if (c === '') rechaza('etiqueta sin terminar');
      if (c === '>') {
        j++;
        break;
      }
      if (c === '/' && src[j + 1] === '>') {
        autocierre = true;
        j += 2;
        break;
      }
      let k = j;
      while (k < src.length && isNameChar(src[k] ?? '')) k++;
      const an = src.slice(j, k).toLowerCase();
      if (an === '') rechaza('atributo mal formado');
      if (src[k] !== '=') rechaza('atributo sin valor');
      const q = src[k + 1] ?? '';
      if (q !== '"' && q !== "'") rechaza('atributo sin comillas');
      const cierre = src.indexOf(q, k + 2);
      if (cierre < 0) rechaza('atributo sin cerrar');
      const valor = src.slice(k + 2, cierre);
      if (attrs.has(an)) rechaza('atributo repetido');
      attrs.set(an, valor);
      j = cierre + 1;
    }
    const nodo: XNode = { tag: canonico as string, attrs, children: [], text: '' };
    actual.children.push(nodo);
    if (!autocierre) {
      pila.push(nodo);
      if (pila.length - 1 > MAX_FRAGMENT_DEPTH) rechaza('demasiado anidado');
    }
    i = j;
  }
  if (pila.length !== 1) rechaza('elementos sin cerrar');
  return raiz.children;
}

interface Contexto {
  readonly prefijo: string;
  /** `id` → elemento que lo lleva (para comprobar que una referencia apunta al tipo que toca). */
  readonly ids: Map<string, string>;
  /** Referencias en orden: desde qué `id` contenedores salen, a cuál van y de qué tipo son. */
  readonly refs: { readonly desde: readonly string[]; readonly a: string; readonly uso: 'pintura' | 'recorte' }[];
  /** `id` de los antecesores (y del propio nodo) mientras se recorre el árbol. */
  readonly abiertos: string[];
  descartados: number;
}

/** Toda referencia existe, apunta al tipo que toca y no forma un ciclo (un ciclo de `href` cuelga a algún motor). */
function compruebaReferencias(ctx: Contexto): void {
  const salidas = new Map<string, string[]>();
  for (const { desde, a, uso } of ctx.refs) {
    const destino = ctx.ids.get(a);
    if (destino === undefined) rechaza('referencia a un id que no existe en el fragmento');
    const valido =
      uso === 'recorte' ? destino === 'clipPath' : destino === 'linearGradient' || destino === 'radialGradient';
    if (!valido) rechaza('referencia a un elemento de otro tipo');
    for (const d of desde) salidas.set(d, [...(salidas.get(d) ?? []), a]);
  }
  const estado = new Map<string, 'abierto' | 'cerrado'>();
  const visita = (id: string): void => {
    if (estado.get(id) === 'cerrado') return;
    if (estado.get(id) === 'abierto') rechaza('referencias en ciclo');
    estado.set(id, 'abierto');
    for (const sig of salidas.get(id) ?? []) visita(sig);
    estado.set(id, 'cerrado');
  };
  for (const id of salidas.keys()) visita(id);
}

/** Rechazos duros comunes a cualquier atributo, también los del `<svg>` raíz que luego se descartan. */
function revisaPeligro(nombre: string, valor: string): void {
  if (nombre.startsWith('on')) rechaza('manejador de evento');
  if (nombre === 'style') rechaza('atributo style');
  if ((nombre === 'href' || nombre.endsWith(':href')) && valor.trim()[0] !== '#') rechaza('href no admitido');
  const bajo = valor.toLowerCase();
  if (bajo.includes('javascript:') || bajo.includes('data:') || bajo.includes('vbscript:') || bajo.includes('url('))
    rechaza('esquema o url() no admitidos');
}

function serializaAtributos(nodo: XNode, ctx: Contexto): string {
  let out = '';
  for (const [nombre, valor] of nodo.attrs) {
    if (nombre.startsWith('on')) rechaza('manejador de evento');
    if (nombre === 'style' || nombre === 'class') {
      if (nombre === 'style') rechaza('atributo style');
      ctx.descartados++;
      continue;
    }
    if (valor.includes('&')) rechaza('entidad en atributo');
    const bajo = valor.toLowerCase();
    if (bajo.includes('javascript:') || bajo.includes('data:') || bajo.includes('vbscript:'))
      rechaza('esquema prohibido');
    if (bajo.includes('url(') && nombre !== 'fill' && nombre !== 'stroke' && nombre !== 'clip-path')
      rechaza('url() fuera de relleno, trazo o recorte');
    if (nombre === 'xmlns' || nombre.startsWith('xmlns:')) {
      ctx.descartados++;
      continue;
    }
    const regla = ATTRS.get(nombre);
    if (regla === undefined) {
      if (nombre === 'href' || nombre.endsWith(':href')) rechaza('href no admitido');
      ctx.descartados++;
      continue;
    }
    const canon = ATTR_CANON.get(nombre) ?? nombre;
    let salida: string;
    switch (regla.kind) {
      case 'num':
        if (!isSvgNumber(valor)) return rechaza(`número no válido en ${nombre}`);
        salida = valor.trim();
        break;
      case 'list':
        if (!validNumberList(valor, '')) return rechaza(`lista no válida en ${nombre}`);
        salida = valor.trim();
        break;
      case 'path':
        if (!validNumberList(valor, 'MmLlHhVvCcSsQqTtAaZz')) return rechaza('trazo d no válido');
        salida = valor.trim();
        break;
      case 'transform':
        if (!validTransform(valor)) return rechaza('transformación no válida');
        salida = valor.trim();
        break;
      case 'paint': {
        const v = valor.trim();
        if (validColor(v)) {
          salida = v;
        } else {
          const id = localUrlId(v);
          if (id === null) return rechaza(`pintura no válida en ${nombre}`);
          ctx.refs.push({ desde: [...ctx.abiertos], a: id, uso: 'pintura' });
          salida = `url(#${ctx.prefijo}${id})`;
        }
        break;
      }
      case 'url': {
        const id = localUrlId(valor);
        if (id === null) return rechaza('clip-path no válido');
        ctx.refs.push({ desde: [...ctx.abiertos], a: id, uso: 'recorte' });
        salida = `url(#${ctx.prefijo}${id})`;
        break;
      }
      case 'id':
        if (!validId(valor)) return rechaza('id no válido');
        if (ctx.ids.has(valor)) return rechaza('id duplicado');
        ctx.ids.set(valor, nodo.tag);
        salida = `${ctx.prefijo}${valor}`;
        break;
      case 'ref': {
        // Solo `href="#id"` entre degradados del mismo fragmento.
        if (nodo.tag !== 'linearGradient' && nodo.tag !== 'radialGradient') return rechaza('href no admitido');
        const v = valor.trim();
        if (v[0] !== '#' || !validId(v.slice(1))) return rechaza('href no local');
        ctx.refs.push({ desde: [...ctx.abiertos], a: v.slice(1), uso: 'pintura' });
        salida = `#${ctx.prefijo}${v.slice(1)}`;
        break;
      }
      case 'enum':
        if (!(regla.values ?? []).includes(valor.trim())) return rechaza(`valor no válido en ${nombre}`);
        salida = valor.trim();
        break;
    }
    out += ` ${nombre === 'xlink:href' ? 'href' : canon}="${escAttr(salida)}"`;
  }
  return out;
}

function serializa(nodo: XNode, ctx: Contexto): string {
  const propio = nodo.attrs.get('id');
  if (propio !== undefined) ctx.abiertos.push(propio);
  const attrs = serializaAtributos(nodo, ctx);
  const interior = nodo.children.map((h) => serializa(h, ctx)).join('');
  if (propio !== undefined) ctx.abiertos.pop();
  const texto = escText(nodo.text.trim());
  if (interior === '' && texto === '') return `<${nodo.tag}${attrs}/>`;
  return `<${nodo.tag}${attrs}>${texto}${interior}</${nodo.tag}>`;
}

function leeViewBox(nodo: XNode): readonly [number, number, number, number] {
  const v = nodo.attrs.get('viewbox');
  if (v === undefined) return [0, 0, 100, 100];
  const partes = v
    .replaceAll(',', ' ')
    .split(' ')
    .filter((p) => p !== '');
  const nums = partes.map((p) => (isSvgNumber(p) ? Number(p) : Number.NaN));
  const [x, y, w, h] = nums;
  if (nums.length !== 4 || [x, y, w, h].some((n) => n === undefined || !Number.isFinite(n)))
    return rechaza('viewBox no válido');
  if ((w as number) <= 0 || (h as number) <= 0 || (w as number) > 1e6 || (h as number) > 1e6)
    return rechaza('viewBox no válido');
  return [x as number, y as number, w as number, h as number];
}

/**
 * Sanea un fragmento SVG. Acepta un `<svg viewBox="…">` raíz (recomendado: dice en qué marco está dibujado) o una lista
 * de elementos sueltos (se asume un marco 0 0 100 100). Nunca lanza: devuelve el motivo del rechazo.
 */
export function sanitizeSvgFragment(src: unknown, options: SanitizeOptions): SanitizeResult {
  if (typeof src !== 'string') return { ok: false, motivo: 'el fragmento no es texto' };
  const max = options.maxLength ?? MAX_FRAGMENT_LENGTH;
  if (src.length === 0) return { ok: false, motivo: 'fragmento vacío' };
  if (src.length > max) return { ok: false, motivo: 'fragmento demasiado grande' };
  if (hayPeligrosos(src)) return { ok: false, motivo: 'caracteres de control, bidireccionales o invisibles' };
  try {
    const raices = parse(src);
    if (raices.length === 0) return rechaza('fragmento sin elementos');
    const ctx: Contexto = { prefijo: options.idPrefix, ids: new Map(), refs: [], abiertos: [], descartados: 0 };
    let viewBox: readonly [number, number, number, number] = [0, 0, 100, 100];
    let nodos = raices;
    const primero = raices[0] as XNode;
    if (primero.tag === 'svg') {
      if (raices.length !== 1) return rechaza('varias raíces');
      viewBox = leeViewBox(primero);
      nodos = primero.children;
      // Los atributos del `<svg>` raíz (salvo viewBox) se descartan: el tamaño lo decide quien coloca la pieza.
      for (const [k, v] of primero.attrs) {
        if (k === 'viewbox') continue;
        revisaPeligro(k, v);
        ctx.descartados++;
      }
    }
    for (const n of nodos) if (n.tag === 'svg') return rechaza('<svg> anidado');
    const markup = nodos.map((n) => serializa(n, ctx)).join('');
    compruebaReferencias(ctx);
    if (markup === '') return rechaza('fragmento sin contenido');
    return { ok: true, viewBox, markup, descartados: ctx.descartados };
  } catch (e) {
    if (e instanceof Rechazo) return { ok: false, motivo: e.message };
    return { ok: false, motivo: 'fragmento no válido' };
  }
}
