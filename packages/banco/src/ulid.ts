// Identificadores de nodo (ULID de Crockford, 26 caracteres). La aleatoriedad y el reloj se INYECTAN: el núcleo sigue
// siendo puro y los tests son deterministas. `ids deterministas` se usan al leer una URL (que no lleva ids: ver url.ts).
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** ULID a partir de un instante (ms) y 16 bytes aleatorios (se usan 5 bits de cada uno). */
export function makeUlid(nowMs: number, random: (bytes: number) => Uint8Array): string {
  let t = Math.max(0, Math.min(Math.floor(nowMs), 2 ** 48 - 1));
  let time = '';
  for (let i = 0; i < 10; i++) {
    time = CROCKFORD.charAt(t % 32) + time;
    t = Math.floor(t / 32);
  }
  const bytes = random(16);
  let rand = '';
  for (let i = 0; i < 16; i++) rand += CROCKFORD.charAt((bytes[i] ?? 0) & 31);
  return time + rand;
}

/** Generador por defecto del adaptador de estado (el único sitio con E/S: `crypto` y reloj). */
export function randomUlid(): string {
  return makeUlid(Date.now(), (n) => crypto.getRandomValues(new Uint8Array(n)));
}

/**
 * Id derivado de la posición del nodo (`00000000000000000000000001`…). Una URL no lleva ids (ocuparían la mitad del
 * enlace): al leerla se regeneran así. Empiezan por 20 ceros, cosa que un ULID real (marca de tiempo de hoy) no hace.
 */
export function positionalId(index: number): string {
  let n = Math.max(0, Math.floor(index));
  let s = '';
  do {
    s = CROCKFORD.charAt(n % 32) + s;
    n = Math.floor(n / 32);
  } while (n > 0);
  return s.padStart(26, '0');
}
