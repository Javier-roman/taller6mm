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
  if (t[i] === '%') i++;
  return i === t.length;
}

/** Lista de números (separados por espacio o coma). Con `letras`, admite además los comandos de trazo de `d`. */
function validNumberList(s: string, letras: string): boolean {
  if (s.length > 20_000) return false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i] ?? '';
    if (isDigit(c) || isWs(c) || c === '.' || c === ',' || c === '+' || c === '-') continue;
    if ((c === 'e' || c === 'E') && i > 0 && (isDigit(s[i - 1] ?? '') || s[i - 1] === '.')) continue;
    if (letras.includes(c)) continue;
    return false;
  }
  return true;
}

const TRANSFORM_FUNCTIONS = new Set(['translate', 'scale', 'rotate', 'matrix', 'skewX', 'skewY']);

function validTransform(s: string): boolean {
  if (s.length > 400) return false;
  let i = 0;
  while (i < s.length) {
    const c = s[i] ?? '';
    if (isAlpha(c)) {
      const prev = s[i - 1] ?? '';
      if ((c === 'e' || c === 'E') && (isDigit(prev) || prev === '.')) {
        i++;
        continue;
      }
      let j = i;
      while (j < s.length && isAlpha(s[j] ?? '')) j++;
      if (!TRANSFORM_FUNCTIONS.has(s.slice(i, j))) return false;
      i = j;
      continue;
    }
    if (isDigit(c) || isWs(c) || c === '.' || c === ',' || c === '+' || c === '-' || c === '(' || c === ')') {
      i++;
      continue;
    }
    return false;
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

const escAttr = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const escText = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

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
    const map: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    const v = map[nombre];
    if (v === undefined) return rechaza('entidad no admitida');
    out += v;
    i = fin;
  }
  return out;
}

function hayControl(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if ((c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d) || c === 0x7f) return true;
  }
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
  readonly ids: Set<string>;
  readonly refs: Set<string>;
  descartados: number;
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
          ctx.refs.add(id);
          salida = `url(#${ctx.prefijo}${id})`;
        }
        break;
      }
      case 'url': {
        const id = localUrlId(valor);
        if (id === null) return rechaza('clip-path no válido');
        ctx.refs.add(id);
        salida = `url(#${ctx.prefijo}${id})`;
        break;
      }
      case 'id':
        if (!validId(valor)) return rechaza('id no válido');
        ctx.ids.add(valor);
        salida = `${ctx.prefijo}${valor}`;
        break;
      case 'ref': {
        // Solo `href="#id"` entre degradados del mismo fragmento.
        if (nodo.tag !== 'linearGradient' && nodo.tag !== 'radialGradient') return rechaza('href no admitido');
        const v = valor.trim();
        if (v[0] !== '#' || !validId(v.slice(1))) return rechaza('href no local');
        ctx.refs.add(v.slice(1));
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
  const attrs = serializaAtributos(nodo, ctx);
  const interior = nodo.children.map((h) => serializa(h, ctx)).join('');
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
  if (hayControl(src)) return { ok: false, motivo: 'caracteres de control' };
  try {
    const raices = parse(src);
    if (raices.length === 0) return rechaza('fragmento sin elementos');
    const ctx: Contexto = { prefijo: options.idPrefix, ids: new Set(), refs: new Set(), descartados: 0 };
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
    for (const r of ctx.refs) if (!ctx.ids.has(r)) return rechaza('referencia a un id que no existe en el fragmento');
    if (markup === '') return rechaza('fragmento sin contenido');
    return { ok: true, viewBox, markup, descartados: ctx.descartados };
  } catch (e) {
    if (e instanceof Rechazo) return { ok: false, motivo: e.message };
    return { ok: false, motivo: 'fragmento no válido' };
  }
}
