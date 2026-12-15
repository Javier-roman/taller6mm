// Firma HMAC-SHA256 de la API interna de ingesta (docs/04 §5). Un solo sitio para firmar (crawler, tests) y verificar (jobs):
// el contrato no puede divergir entre los dos lados. Solo Web Crypto: sirve igual en Node y en Workers.
//
// Cadena firmada (una por línea, sin espacios sobrantes):
//   T6-HMAC-SHA256-V1 / MÉTODO / RUTA / MARCA_DE_TIEMPO / NONCE / CLAVE_DE_IDEMPOTENCIA / SHA-256(cuerpo) en hex
// Cabeceras: `x-t6-timestamp` (segundos Unix), `x-t6-nonce`, `idempotency-key`, `x-t6-signature: v1=<hex>`.
// Firmar el método, la ruta y el hash del cuerpo impide reutilizar una firma en otra ruta o con otro cuerpo.

export const VERSION_FIRMA = 'T6-HMAC-SHA256-V1';
export const CABECERA_MARCA = 'x-t6-timestamp';
export const CABECERA_NONCE = 'x-t6-nonce';
export const CABECERA_FIRMA = 'x-t6-signature';
export const CABECERA_IDEMPOTENCIA = 'idempotency-key';
/** Ventana de la marca de tiempo (± segundos) y, por tanto, duración mínima que debe recordarse un nonce. */
export const VENTANA_MARCA_SEG = 300;

export const RE_NONCE = /^[A-Za-z0-9_-]{16,64}$/;
export const RE_CLAVE = /^[A-Za-z0-9_.:-]{8,128}$/;

const codificador = new TextEncoder();
const aHex = (b: ArrayBuffer): string => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const deHex = (h: string): Uint8Array<ArrayBuffer> | undefined => {
  if (!/^(?:[0-9a-f]{2})+$/.test(h)) return undefined;
  const salida = new Uint8Array(new ArrayBuffer(h.length / 2));
  for (let i = 0; i < salida.length; i++) salida[i] = Number.parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return salida;
};

export async function huellaCuerpo(cuerpo: Uint8Array<ArrayBuffer>): Promise<string> {
  return aHex(await crypto.subtle.digest('SHA-256', cuerpo));
}

export interface DatosFirma {
  metodo: string;
  ruta: string;
  marca: number;
  nonce: string;
  clave: string;
  huella: string;
}
const cadena = (d: DatosFirma): string =>
  [VERSION_FIRMA, d.metodo.toUpperCase(), d.ruta, String(d.marca), d.nonce, d.clave, d.huella].join('\n');

const importar = (secreto: string, uso: 'sign' | 'verify') =>
  crypto.subtle.importKey('raw', codificador.encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, [uso]);

export async function firmar(secreto: string, datos: DatosFirma): Promise<string> {
  const k = await importar(secreto, 'sign');
  return `v1=${aHex(await crypto.subtle.sign('HMAC', k, codificador.encode(cadena(datos))))}`;
}

/** Verifica con `crypto.subtle.verify`, que compara en tiempo constante. Un formato raro devuelve `false`, nunca lanza. */
export async function verificarFirma(secreto: string, datos: DatosFirma, firma: string): Promise<boolean> {
  if (!firma.startsWith('v1=')) return false;
  const bytes = deHex(firma.slice(3));
  if (!bytes) return false;
  if (bytes.length !== 32) return false;
  const k = await importar(secreto, 'verify');
  return crypto.subtle.verify('HMAC', k, bytes, codificador.encode(cadena(datos)));
}

/** Cabeceras completas para una petición firmada (lo usa el crawler y las pruebas). */
export async function cabecerasFirmadas(
  secreto: string,
  p: { metodo: string; ruta: string; cuerpo: Uint8Array<ArrayBuffer>; nonce: string; clave: string; marca?: number },
): Promise<Record<string, string>> {
  const marca = p.marca ?? Math.floor(Date.now() / 1000);
  const huella = await huellaCuerpo(p.cuerpo);
  const firma = await firmar(secreto, {
    metodo: p.metodo,
    ruta: p.ruta,
    marca,
    nonce: p.nonce,
    clave: p.clave,
    huella,
  });
  return {
    'content-type': 'application/json',
    [CABECERA_MARCA]: String(marca),
    [CABECERA_NONCE]: p.nonce,
    [CABECERA_IDEMPOTENCIA]: p.clave,
    [CABECERA_FIRMA]: firma,
  };
}
