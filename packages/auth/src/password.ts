// Hash de contraseñas con scrypt de node:crypto (disponible en Node y en workerd con `nodejs_compat`), sin dependencias.
// Formato: `scrypt$N$r$p$sal$hash` (sal y hash en base64url). Los parámetros viajan en el hash: se pueden subir sin romper
// las cuentas existentes. Por defecto N=2^15, r=8, p=3 (32 MiB, alternativa equivalente de OWASP a N=2^17: cabe en un isolate).
import { randomBytes, scrypt } from 'node:crypto';
import { aBase64Url, iguales } from './cripto.ts';

export interface ParametrosScrypt {
  readonly N: number;
  readonly r: number;
  readonly p: number;
}
export const PARAMETROS_SCRYPT: ParametrosScrypt = { N: 32768, r: 8, p: 3 };

const LARGO_CLAVE = 32;
const LARGO_SAL = 16;

/** Cotas de lo que se acepta al verificar: un hash corrupto no puede pedir gigas de memoria ni horas de CPU. */
function parametrosAceptables({ N, r, p }: ParametrosScrypt): boolean {
  const potencia = N >= 1024 && N <= 2 ** 17 && (N & (N - 1)) === 0;
  return potencia && Number.isInteger(r) && r >= 1 && r <= 16 && Number.isInteger(p) && p >= 1 && p <= 16;
}

function derivar(contrasena: string, sal: Uint8Array, { N, r, p }: ParametrosScrypt): Promise<Uint8Array> {
  return new Promise((resolver, rechazar) => {
    // NFKC: la misma contraseña escrita con otra composición Unicode sigue siendo válida. `maxmem` holgado sobre 128·N·r.
    scrypt(contrasena.normalize('NFKC'), sal, LARGO_CLAVE, { N, r, p, maxmem: 256 * N * r }, (error, clave) => {
      if (error) rechazar(error);
      else resolver(new Uint8Array(clave));
    });
  });
}

export async function hashContrasena(
  contrasena: string,
  parametros: ParametrosScrypt = PARAMETROS_SCRYPT,
): Promise<string> {
  const sal = new Uint8Array(randomBytes(LARGO_SAL));
  const clave = await derivar(contrasena, sal, parametros);
  return `scrypt$${parametros.N}$${parametros.r}$${parametros.p}$${aBase64Url(sal)}$${aBase64Url(clave)}`;
}

function desdeBase64Url(texto: string): Uint8Array {
  const relleno = texto.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (texto.length % 4)) % 4);
  return Uint8Array.from(atob(relleno), (c) => c.charCodeAt(0));
}

/** `false` ante cualquier hash mal formado (nunca lanza por su contenido). Comparación en tiempo constante. */
export async function verificarContrasena(contrasena: string, almacenado: string): Promise<boolean> {
  const partes = almacenado.split('$');
  if (partes.length !== 6 || partes[0] !== 'scrypt') return false;
  const [, n, r, p, sal, esperado] = partes as [string, string, string, string, string, string];
  const parametros = { N: Number(n), r: Number(r), p: Number(p) };
  if (!parametrosAceptables(parametros) || !/^[A-Za-z0-9_-]+$/.test(sal) || !/^[A-Za-z0-9_-]+$/.test(esperado))
    return false;
  try {
    const clave = await derivar(contrasena, desdeBase64Url(sal), parametros);
    return iguales(aBase64Url(clave), esperado);
  } catch {
    return false;
  }
}

let senuelo: Promise<string> | undefined;
/**
 * Hash de una contraseña aleatoria que nadie conoce: se verifica contra él cuando la cuenta no existe (o está bloqueada), para
 * que tarde lo mismo y no se pueda distinguir «no existe» de «contraseña incorrecta» por el tiempo de respuesta.
 */
export function hashSenuelo(): Promise<string> {
  senuelo ??= hashContrasena(aBase64Url(new Uint8Array(randomBytes(24))));
  return senuelo;
}
