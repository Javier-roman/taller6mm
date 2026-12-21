// Reglas de alias del índice de búsqueda, compartidas por la semilla y por el reindexado de la Trastienda (T3b).
/**
 * Sinónimos de búsqueda de las plataformas más buscadas (revisión de diseño de C3, B3): lo que un jugador teclea
 * y el nombre del catálogo no dice tal cual. Son términos de búsqueda, no datos del producto.
 */
export const ALIAS_BUSQUEDA: Readonly<Record<string, readonly string[]>> = {
  m4a1: ['M4', 'M4A1', 'carabina M4'],
  akm: ['AK47', 'AK-47', 'Kalashnikov'],
  ak74: ['AK74', 'AK-74'],
  'glock-17': ['Glock', 'Glock17'],
  'hi-capa': ['Hicapa', 'Hi Capa'],
};

/** «Hi-Capa» también se busca como «hicapa»: las palabras con guion, unidas, van como alias del índice. */
export function palabrasUnidas(name: string): string[] {
  return (name.match(/\p{L}+(?:-\p{L}+)+/gu) ?? []).map((w) => w.replaceAll('-', ''));
}
