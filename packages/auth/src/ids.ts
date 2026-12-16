// ULID (Crockford base32: 48 bits de tiempo + 80 de azar): ordenable por tiempo y sin dependencias.
// Sin `enum` ni «parameter properties»: Node ejecuta estos archivos tal cual desde los scripts.
const ALFABETO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function ulid(ahoraMs: number): string {
  let tiempo = '';
  let t = Math.floor(ahoraMs);
  for (let i = 0; i < 10; i++) {
    tiempo = ALFABETO.charAt(t % 32) + tiempo;
    t = Math.floor(t / 32);
  }
  const azar = crypto.getRandomValues(new Uint8Array(16));
  let cola = '';
  for (let i = 0; i < 16; i++) cola += ALFABETO.charAt((azar[i] ?? 0) & 31);
  return tiempo + cola;
}
