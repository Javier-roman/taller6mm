// CSRF sin estado en el servidor: token = HMAC(secreto, enlace). El enlace es el identificador (hash) de la sesión o, antes
// de iniciar sesión, una cookie aleatoria propia del formulario de entrada. Se exige en toda mutación, además de la
// comprobación de origen del middleware. Rotar el secreto invalida los tokens pendientes (basta recargar el formulario).
import { hmacHex, iguales } from './cripto.ts';

export function crearTokenCsrf(secreto: string, enlace: string): Promise<string> {
  return hmacHex(secreto, `csrf|${enlace}`);
}

export async function csrfValido(
  secreto: string,
  enlace: string | null | undefined,
  token: string | null | undefined,
): Promise<boolean> {
  if (!enlace || !token) return false;
  return iguales(await crearTokenCsrf(secreto, enlace), token);
}
