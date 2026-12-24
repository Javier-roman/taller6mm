// Comprobaciones independientes del tokenizador del saneador (si se validara con el mismo parser, el test sería circular).

/** Quita el texto y los valores de atributo entrecomillados: lo que queda es la ESTRUCTURA del SVG. */
export function estructura(svg: string): string {
  return svg.replace(/="[^"]*"/g, '=""').replace(/>[^<]*</g, '><');
}

export const ELEMENTOS_PROPIOS = new Set([
  'svg',
  'title',
  'desc',
  'defs',
  'g',
  'use',
  'rect',
  'path',
  'circle',
  'ellipse',
  'line',
  'text',
  'filter',
  'fegaussianblur',
  'feoffset',
  'feflood',
  'fecomposite',
  'femerge',
  'femergenode',
  'lineargradient',
  'radialgradient',
  'stop',
  'pattern',
  'clippath',
  'polyline',
  'polygon',
]);

/** Devuelve las infracciones encontradas en un SVG generado (vacío = limpio). */
export function infracciones(svg: string): string[] {
  const out: string[] = [];
  const e = estructura(svg).toLowerCase();
  for (const malo of [
    '<script',
    '<foreignobject',
    'javascript:',
    '<!',
    '<?',
    '<style',
    '<image',
    '<a ',
    '<iframe',
    '<animate',
    '<set',
  ]) {
    if (e.includes(malo)) out.push(malo);
  }
  if (/\son[a-z]+\s*=/.test(e)) out.push('on*=');
  if (/url\(\s*["']?(https?:|data:|\/\/)/i.test(svg.replace(/>[^<]*</g, '><'))) out.push('url externa');
  for (const m of svg.matchAll(/\shref="([^"]*)"/g)) {
    if (!(m[1] ?? '').startsWith('#')) out.push(`href externo: ${m[1]}`);
  }
  for (const m of e.matchAll(/<([a-z][a-z0-9:-]*)/g)) {
    if (!ELEMENTOS_PROPIOS.has(m[1] ?? '')) out.push(`elemento fuera de lista: ${m[1]}`);
  }
  return out;
}
