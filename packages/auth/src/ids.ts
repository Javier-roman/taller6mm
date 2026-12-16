// ULID (Crockford base32: 48 bits de tiempo + 80 de azar): ordenable por tiempo y sin dependencias.
// Sin `enum` ni «parameter properties»: Node ejecuta estos archivos tal cual desde los scripts.
const ALFABETO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

// Monotónico dentro del proceso: dos ULID pedidos en el mismo milisegundo (o con el reloj atrasado) salen en el orden de la petición,
// incrementando la parte aleatoria del anterior. `audit_log` ordena su historial por `id`, así que el orden no puede depender del azar.
let ultimo = '';

function incrementar(cola: string): string | null {
  const c = cola.split('');
  for (let i = c.length - 1; i >= 0; i--) {
    const v = ALFABETO.indexOf(c[i] ?? '');
    if (v < 31) {
      c[i] = ALFABETO.charAt(v + 1);
      return c.join('');
    }
    c[i] = ALFABETO.charAt(0);
  }
  return null; // desbordamiento de los 80 bits: prácticamente imposible
}

export function ulid(ahoraMs: number): string {
  let tiempo = '';
  let t = Math.floor(ahoraMs);
  for (let i = 0; i < 10; i++) {
    tiempo = ALFABETO.charAt(t % 32) + tiempo;
    t = Math.floor(t / 32);
  }
  if (ultimo !== '' && tiempo <= ultimo.slice(0, 10)) {
    const cola = incrementar(ultimo.slice(10));
    if (cola !== null) {
      ultimo = ultimo.slice(0, 10) + cola;
      return ultimo;
    }
  }
  const azar = crypto.getRandomValues(new Uint8Array(16));
  let cola = '';
  for (let i = 0; i < 16; i++) cola += ALFABETO.charAt((azar[i] ?? 0) & 31);
  ultimo = tiempo + cola;
  return ultimo;
}
