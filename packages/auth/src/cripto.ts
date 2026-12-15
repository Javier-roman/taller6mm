// Primitivas estándar (WebCrypto y node:crypto, que existen en Node y en workerd con `nodejs_compat`). Nada de criptografía propia.
import { timingSafeEqual } from 'node:crypto';

const codificador = new TextEncoder();

export function aHex(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

export function aBase64Url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Token opaco de 256 bits para la cookie de sesión o el enlace CSRF previo al inicio de sesión. */
export function tokenAleatorio(): string {
  return aBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function sha256Hex(texto: string): Promise<string> {
  return aHex(new Uint8Array(await crypto.subtle.digest('SHA-256', codificador.encode(texto))));
}

/** HMAC-SHA-256 en hexadecimal (completo; los llamantes lo truncan si lo necesitan). */
export async function hmacHex(secreto: string, mensaje: string): Promise<string> {
  const clave = await crypto.subtle.importKey(
    'raw',
    codificador.encode(secreto),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return aHex(new Uint8Array(await crypto.subtle.sign('HMAC', clave, codificador.encode(mensaje))));
}

/** Comparación en tiempo constante de dos textos (longitudes distintas: falso sin comparar byte a byte). */
export function iguales(a: string, b: string): boolean {
  const x = codificador.encode(a);
  const y = codificador.encode(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
