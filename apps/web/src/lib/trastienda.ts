// Piezas puras de la Trastienda (T1), sin E/S y sin `#entorno`: se prueban en Node (trastienda.test.ts).
// El cableado con la base y la sesión está en trastienda-glue.ts. Diseño: docs/informes/diseno-trastienda-t1.md y ADR-0014.
import { agruparIp } from './ritmo';

export const PREFIJO = '/trastienda';
export const RUTA_ENTRAR = '/trastienda/entrar';
export const SECRETO_MIN = 32;
/** Cuerpo máximo de un formulario de la Trastienda: leerlo entero para el CSRF no puede ser un vector de DoS. 64 KB cubren el formulario más largo (plataforma, T3b: 40 variantes, notas y URL) con todo en caracteres no ASCII (9 bytes por carácter codificado). */
export const CUERPO_MAX = 64 * 1024;

// También `/trastienda.html` (con `build.format: 'file'` Astro lo enruta a la página de la raíz): nada de /trastienda* queda fuera.
export const esRutaTrastienda = (pathname: string): boolean => /^\/trastienda(?:[/.]|$)/.test(pathname);

/** Sin barra final ni dobles barras: «/trastienda/» y «/trastienda//entrar» no esquivan las comparaciones exactas. */
export const rutaNormalizada = (pathname: string): string => {
  const limpia = pathname.replace(/\/{2,}/g, '/');
  return limpia.length > 1 ? limpia.replace(/\/+$/, '') : limpia;
};

export const secretoValido = (secreto: string | undefined): secreto is string =>
  typeof secreto === 'string' && secreto.length >= SECRETO_MIN;

const LOCALES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export interface ModoCookies {
  /** ¿Lleva el atributo `Secure`? Siempre salvo `http` en localhost (desarrollo y pruebas). */
  readonly seguro: boolean;
  readonly sesion: string;
  readonly csrf: string;
}
/**
 * `Secure` y prefijo `__Host-` (sin `Domain`, `Path=/`, solo HTTPS) en todo menos `http://localhost`. Un `http` en cualquier otro
 * host se trata como seguro: el navegador descarta la cookie y no se puede entrar, que es el fallo correcto (nunca una sesión por HTTP en claro).
 */
export function modoCookies(url: URL, protoReenviado: string | null): ModoCookies {
  const https = url.protocol === 'https:' || protoReenviado === 'https';
  const seguro = https || !LOCALES.has(url.hostname);
  return seguro
    ? { seguro, sesion: '__Host-t6_sesion', csrf: '__Host-t6_csrf' }
    : { seguro, sesion: 't6_sesion', csrf: 't6_csrf' };
}

export function atributosCookie(modo: ModoCookies, maxAgeSegundos?: number) {
  return {
    httpOnly: true,
    secure: modo.seguro,
    sameSite: 'lax' as const,
    path: '/',
    ...(maxAgeSegundos === undefined ? {} : { maxAge: maxAgeSegundos }),
  };
}

/**
 * Defensa de origen para toda mutación (además del token CSRF): el `Origin` debe ser de nuestro propio host y, si el navegador
 * manda `Sec-Fetch-Site`, solo `same-origin`. Sin `Origin` en una mutación se rechaza (los navegadores actuales siempre lo envían).
 * Se compara el host y no el esquema: detrás de un proxy TLS el servidor ve `http`.
 */
export function origenPermitido(cabeceras: Headers, host: string): boolean {
  const fetchSite = cabeceras.get('sec-fetch-site');
  if (fetchSite && fetchSite !== 'same-origin') return false;
  const origen = cabeceras.get('origin');
  if (!origen) return false;
  try {
    return new URL(origen).host === host;
  } catch {
    return false;
  }
}

/** Cabeceras que llevan TODAS las respuestas de /trastienda: nada de caché compartida ni indexado, ni en producción. */
export function marcarPrivada(cabeceras: Headers): void {
  cabeceras.set('cache-control', 'no-store');
  cabeceras.set('pragma', 'no-cache');
  cabeceras.set('x-robots-tag', 'noindex, nofollow');
  cabeceras.append('vary', 'Cookie');
}

export const ipAgrupadaDe = (cabeceras: Headers, cabeceraIp: string): string | null => {
  const ip = cabeceras.get(cabeceraIp);
  return ip ? agruparIp(ip) : null;
};
