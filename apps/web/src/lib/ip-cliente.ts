// IP real del cliente detrás de un proxy (ADR-0013, M3b). Solo para el servidor Node: usa `node:net`.
// Regla: las cabeceras de proxy (X-Forwarded-For/Proto/Host…) solo se creen si la conexión TCP viene de un proxy de confianza,
// configurado de forma explícita en `TRUSTED_PROXIES` (IPs o CIDR separados por comas; vacío = no se confía en nadie). Si la
// conexión viene de otro sitio, esas cabeceras las ha escrito el cliente y se descartan; la IP es la de la conexión.
// En Cloudflare no hace falta: Cloudflare pone `cf-connecting-ip` y quita el que mande el cliente.
import { BlockList, isIP } from 'node:net';

export interface ProxiesDeConfianza {
  /** ¿Es esta IP de un proxy de confianza? */
  readonly incluye: (ip: string) => boolean;
  readonly vacio: boolean;
}

/** `::ffff:1.2.3.4` (así lo ve a veces `node:net`) pasa a `1.2.3.4`; los corchetes y la zona se quitan. Devuelve `null` si no es una IP. */
export function normalizarIp(texto: string | undefined | null): string | null {
  if (!texto) return null;
  let ip = texto.trim().replace(/^\[|\]$/g, '');
  const zona = ip.indexOf('%');
  if (zona >= 0) ip = ip.slice(0, zona);
  const mapeada = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapeada?.[1]) ip = mapeada[1];
  return isIP(ip) ? ip.toLowerCase() : null;
}

/** Analiza `TRUSTED_PROXIES`. Una entrada inválida es un error: mejor no arrancar que confiar en lo que no se quería. */
export function proxiesDeConfianza(lista: string | undefined): ProxiesDeConfianza {
  const bloques = new BlockList();
  let n = 0;
  for (const entrada of (lista ?? '').split(',')) {
    const e = entrada.trim();
    if (!e) continue;
    const [direccion = '', prefijo] = e.split('/');
    const ip = normalizarIp(direccion);
    if (!ip) throw new Error(`TRUSTED_PROXIES: entrada no válida (${e})`);
    const familia = isIP(ip) === 4 ? 'ipv4' : 'ipv6';
    if (prefijo === undefined) bloques.addAddress(ip, familia);
    else {
      const bits = Number(prefijo);
      if (!Number.isInteger(bits) || bits < 0 || bits > (familia === 'ipv4' ? 32 : 128))
        throw new Error(`TRUSTED_PROXIES: prefijo no válido (${e})`);
      bloques.addSubnet(ip, bits, familia);
    }
    n += 1;
  }
  return {
    vacio: n === 0,
    incluye: (ip) => {
      const v = normalizarIp(ip);
      return v !== null && bloques.check(v, isIP(v) === 4 ? 'ipv4' : 'ipv6');
    },
  };
}

export interface ConexionEntrante {
  /** Dirección del otro extremo de la conexión TCP (`socket.remoteAddress`). */
  readonly remota: string | undefined;
  /** Valor(es) de `X-Forwarded-For` tal como llegaron. */
  readonly reenviadoPor: string | undefined;
}

export interface ClienteResuelto {
  /** IP del cliente; `null` si no se puede saber (conexión sin dirección). */
  readonly ip: string | null;
  /** ¿La conexión venía de un proxy de confianza? Solo entonces valen sus X-Forwarded-Proto/Host. */
  readonly viaProxy: boolean;
}

/**
 * IP del cliente. Con la conexión de un proxy de confianza se recorre `X-Forwarded-For` de derecha a izquierda saltando los
 * proxies de confianza: la primera dirección que no lo es es el cliente (lo que añadió nuestro proxy; lo de más a la izquierda
 * puede ser mentira del cliente). Una entrada que no es IP corta la cadena: se toma la conexión.
 */
export function resolverCliente(c: ConexionEntrante, confianza: ProxiesDeConfianza): ClienteResuelto {
  const remota = normalizarIp(c.remota);
  if (!remota || !confianza.incluye(remota)) return { ip: remota, viaProxy: false };
  const cadena = (c.reenviadoPor ?? '').split(',').map((s) => s.trim());
  for (let i = cadena.length - 1; i >= 0; i -= 1) {
    const ip = normalizarIp(cadena[i]);
    if (!ip) break;
    if (!confianza.incluye(ip)) return { ip, viaProxy: true };
  }
  return { ip: remota, viaProxy: true };
}

/** Cabecera interna con la IP resuelta. El servidor la borra de la petición entrante y la pone él: nadie de fuera la fija. */
export const CABECERA_IP_NODE = 'x-taller6mm-ip';

const DE_PROXY = [
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-forwarded-port',
  'x-real-ip',
  'forwarded',
];
const DE_CLOUDFLARE = ['cf-connecting-ip', 'true-client-ip'];

/**
 * Deja las cabeceras de la petición coherentes con la confianza: borra las de proxy que no vienen de un proxy de confianza,
 * fija `x-forwarded-for` y la cabecera interna con la IP resuelta, y conserva `x-forwarded-proto/host/port` solo si el proxy es de confianza.
 */
export function sanearCabeceras(
  cabeceras: Record<string, string | string[] | undefined>,
  cliente: ClienteResuelto,
): void {
  const reenviadas = cliente.viaProxy
    ? Object.fromEntries(['x-forwarded-host', 'x-forwarded-proto', 'x-forwarded-port'].map((n) => [n, cabeceras[n]]))
    : {};
  for (const n of [...DE_PROXY, ...DE_CLOUDFLARE, CABECERA_IP_NODE]) delete cabeceras[n];
  for (const [n, v] of Object.entries(reenviadas)) if (v !== undefined) cabeceras[n] = v;
  if (cliente.ip) {
    cabeceras[CABECERA_IP_NODE] = cliente.ip;
    cabeceras['x-forwarded-for'] = cliente.ip;
  }
}
