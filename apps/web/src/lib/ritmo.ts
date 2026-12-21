// Límite de ritmo de las lecturas públicas (docs/08 §6.2). Ventana fija en memoria del isolate: es un
// freno de mejor esfuerzo contra ráfagas desde una sola IP, no un límite global (cada isolate y cada
// ubicación de Cloudflare cuentan por separado). El límite fuerte llega con el lanzamiento (regla de
// ritmo de Cloudflare o Durable Object, docs/07).
// Privacidad y robustez (revisión de seguridad de C3):
//   - la clave es un HMAC-SHA-256 de la IP (agrupada) con un secreto y el día UTC como sal: la dirección no se
//     guarda ni se registra, y el hash de un día no sirve al siguiente (docs/08 §6.3);
//   - IPv6 se agrupa por /64: rotar dentro de un /64 no da claves nuevas;
//   - el mapa está acotado y, al llenarse, expulsa las entradas más antiguas (nunca se vacía entero).
//   - detrás de la interfaz `LimitadorRitmo` (@taller6mm/platform): en Cloudflare, este contador en memoria; en el servidor
//     Node, `LimitadorRitmoSqlite` (compartido entre procesos y reinicios), que elige `entorno().limitadorRitmo`.
import type { LimitadorRitmo, VentanaRitmo, VeredictoRitmo } from '@taller6mm/platform';

export type Ventana = VentanaRitmo;
export type Veredicto = VeredictoRitmo;

export class LimiteDeRitmo implements LimitadorRitmo {
  readonly #ventana: Ventana;
  readonly #maxClaves: number;
  readonly #contadores = new Map<string, { inicio: number; usos: number }>();

  constructor(ventana: Ventana, maxClaves = 5000) {
    this.#ventana = ventana;
    this.#maxClaves = maxClaves;
  }

  comprobar(clave: string, ahora: number): Veredicto {
    let c = this.#contadores.get(clave);
    if (!c || ahora - c.inicio >= this.#ventana.duracionMs) {
      c = { inicio: ahora, usos: 0 };
    }
    // Se reinserta al final: el orden de inserción del Map hace de LRU barato (lo más antiguo, al principio).
    this.#contadores.delete(clave);
    this.#contadores.set(clave, c);
    while (this.#contadores.size > this.#maxClaves) {
      const antigua = this.#contadores.keys().next().value;
      if (antigua === undefined) break;
      this.#contadores.delete(antigua);
    }
    c.usos += 1;
    const reintentarEn = Math.max(1, Math.ceil((c.inicio + this.#ventana.duracionMs - ahora) / 1000));
    return {
      permitido: c.usos <= this.#ventana.limite,
      restantes: Math.max(0, this.#ventana.limite - c.usos),
      reintentarEn,
    };
  }
}

/** Expande una IPv6 a sus 8 grupos (sin validar a fondo: lo que no encaja se usa tal cual). */
function gruposIpv6(ip: string): string[] | null {
  const sinZona = ip.split('%')[0] ?? ip;
  const [cabeza = '', cola, ...resto] = sinZona.split('::');
  if (resto.length > 0) return null;
  const a = cabeza ? cabeza.split(':') : [];
  const b = cola === undefined ? [] : cola ? cola.split(':') : [];
  const faltan = 8 - a.length - b.length;
  if (cola === undefined ? a.length !== 8 : faltan < 0) return null;
  const todos = cola === undefined ? a : [...a, ...Array.from({ length: faltan }, () => '0'), ...b];
  return todos.map((g) => g.toLowerCase().padStart(4, '0'));
}

/** IPv4 tal cual; IPv6 reducida a su prefijo /64 (los 4 primeros grupos). Cualquier otra cosa, tal cual. */
export function agruparIp(ip: string): string {
  const v = ip.trim();
  if (!v.includes(':')) return v;
  const grupos = gruposIpv6(v);
  return grupos ? `${grupos.slice(0, 4).join(':')}::/64` : v;
}

let secretoLocal: string | null = null;
let avisado = false;

/** Secreto del HMAC: `RITMO_SECRET` (wrangler secret). Sin él, uno aleatorio por isolate y un aviso (solo local/preview). */
export function secretoDeRitmo(configurado: string | undefined): string {
  if (configurado) return configurado;
  if (!avisado) {
    avisado = true;
    console.warn(
      'ritmo: RITMO_SECRET no está configurado; se usa una sal aleatoria por isolate (válido solo en local).',
    );
  }
  if (!secretoLocal)
    secretoLocal = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return secretoLocal;
}

/** Cabecera con la IP del cliente en Cloudflare. En el servidor Node es otra, que el propio servidor fija (lib/ip-cliente.ts). */
export const CABECERA_IP_CLOUDFLARE = 'cf-connecting-ip';

/** Clave de cliente: HMAC-SHA-256(secreto, `día UTC|IP agrupada`), truncado a 16 hex. Sin IP (local), `anon`. */
export async function claveDeCliente(
  request: Request,
  secreto: string,
  ahora = Date.now(),
  cabeceraIp: string = CABECERA_IP_CLOUDFLARE,
): Promise<string> {
  const ip = request.headers.get(cabeceraIp);
  if (!ip) return 'anon';
  const dia = new Date(ahora).toISOString().slice(0, 10);
  const clave = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secreto),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const firma = await crypto.subtle.sign('HMAC', clave, new TextEncoder().encode(`${dia}|${agruparIp(ip)}`));
  return [...new Uint8Array(firma).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export type NombreLimite =
  | 'busqueda'
  | 'fichas'
  | 'sitemap'
  | 'activos'
  | 'trastienda-login'
  | 'trastienda-cuenta'
  | 'trastienda-denegaciones'
  | 'trastienda-lectura'
  | 'trastienda-escritura';
/** 60 búsquedas por minuto y cliente (con caché y SQL acotado, cada una cuesta pocas lecturas); 120 fichas; 10 sitemaps. */
export const VENTANAS: Readonly<Record<NombreLimite, Ventana>> = {
  busqueda: { limite: 60, duracionMs: 60_000 },
  fichas: { limite: 120, duracionMs: 60_000 },
  sitemap: { limite: 10, duracionMs: 60_000 },
  // Assets públicos (vistas de La Armería y modelos de réplica), contra la descarga en bloque de la biblioteca. Una persona carga
  // unas decenas por visita (y con caché inmutable, una sola vez); 240 por minuto deja holgura. Es un freno de ancho de banda y un detector, NO una defensa de la biblioteca: hoy son unas 40 URLs y se bajan en segundos; además el contador es por isolate y ubicación en Cloudflare.
  activos: { limite: 240, duracionMs: 60_000 },
  // Trastienda: 10 intentos de inicio de sesión por IP (y por correo) cada 15 minutos; las denegaciones solo se auditan hasta 30 por IP
  // y 15 minutos, para que nadie llene `audit_log` desde fuera.
  'trastienda-login': { limite: 10, duracionMs: 15 * 60_000 },
  // Por correo: más holgado que por IP, para que una sola IP no mantenga fuera al admin; el freno real de la cuenta es el bloqueo progresivo.
  'trastienda-cuenta': { limite: 30, duracionMs: 15 * 60_000 },
  'trastienda-denegaciones': { limite: 30, duracionMs: 15 * 60_000 },
  // Lectura de la Trastienda (T2): freno suave por sesión. 120 páginas por minuto (por cuenta, no por sesión: abrir varias sesiones no multiplica el cupo) es mucho más de lo que lee una persona y corta un
  // script que recorra el catálogo entero con una cookie robada.
  'trastienda-lectura': { limite: 120, duracionMs: 60_000 },
  // Escrituras de la Trastienda (T3): 30 envíos por minuto y cuenta. Una persona editando no pasa de unos pocos; un script con una cookie robada, sí.
  'trastienda-escritura': { limite: 30, duracionMs: 60_000 },
};
export const limiteBusqueda = new LimiteDeRitmo(VENTANAS.busqueda);
export const limiteFichas = new LimiteDeRitmo(VENTANAS.fichas);
export const limiteSitemap = new LimiteDeRitmo(VENTANAS.sitemap);
const EN_MEMORIA: Readonly<Record<NombreLimite, LimiteDeRitmo>> = {
  busqueda: limiteBusqueda,
  fichas: limiteFichas,
  sitemap: limiteSitemap,
  activos: new LimiteDeRitmo(VENTANAS.activos),
  'trastienda-login': new LimiteDeRitmo(VENTANAS['trastienda-login']),
  'trastienda-cuenta': new LimiteDeRitmo(VENTANAS['trastienda-cuenta']),
  'trastienda-denegaciones': new LimiteDeRitmo(VENTANAS['trastienda-denegaciones']),
  'trastienda-lectura': new LimiteDeRitmo(VENTANAS['trastienda-lectura']),
  'trastienda-escritura': new LimiteDeRitmo(VENTANAS['trastienda-escritura']),
};

/** Contador en memoria de un límite por nombre (el que usa Cloudflare para la Trastienda, que no pasa por `nombreLimiteDeRuta`). */
export function limiteEnMemoria(nombre: NombreLimite): LimiteDeRitmo {
  return EN_MEMORIA[nombre];
}

/** Qué límite corresponde a una ruta pública que consulta D1 (`null`: ninguno). */
export function nombreLimiteDeRuta(pathname: string): NombreLimite | null {
  if (pathname === '/buscar' || pathname === '/api/buscar') return 'busqueda';
  if (pathname === '/sitemap.xml') return 'sitemap';
  if (/^\/(?:plataformas|replicas|accesorios)\/[^/]+$/.test(pathname)) return 'fichas';
  return null;
}

/** Contador en memoria de la ruta (el del isolate de Cloudflare); `null`: ninguno. */
export function limiteDeRuta(pathname: string): LimiteDeRitmo | null {
  const nombre = nombreLimiteDeRuta(pathname);
  return nombre && EN_MEMORIA[nombre];
}

/**
 * Límites que FALLAN CERRADO (protección contra extracción, docs/08 §6.4): si el almacén del contador no responde, se
 * rechaza con 503 en vez de dejar pasar. Quien raspa el catálogo no debe poder esquivar el freno rompiéndolo. El resto
 * (sitemap, Trastienda) mantiene su política propia.
 */
export const FALLA_CERRADO: ReadonlySet<NombreLimite> = new Set<NombreLimite>(['busqueda', 'fichas', 'activos']);

/**
 * Contador de peticiones frenadas. La línea de log lleva solo el nombre del límite: NO el identificador del cliente, que
 * aunque sea un HMAC con sal diaria seguiría siendo un seudónimo de la IP (docs/08 §6.3). Para no repetir la línea por
 * cada petición frenada se recuerda en memoria (acotada a 1000 claves; al llenarse se vacía y puede repetir el aviso)
 * qué clientes ya se avisaron: esa clave no sale del proceso.
 */
const frenadasYaAvisadas = new Set<string>();
const MAX_AVISOS = 1000;

function avisarFrenada(nombre: NombreLimite | undefined, clave: string): void {
  const id = `${nombre ?? 'ritmo'}|${clave}`;
  if (frenadasYaAvisadas.has(id)) return;
  if (frenadasYaAvisadas.size >= MAX_AVISOS) frenadasYaAvisadas.clear();
  frenadasYaAvisadas.add(id);
  console.warn(JSON.stringify({ evento: 'ritmo_excedido', limite: nombre ?? 'ritmo' }));
}

/** El fallo del almacén se registra como mucho una vez por minuto (sin esto, una línea por petición mientras dure). */
let ultimoErrorRitmo = 0;

/** Respuesta 429 si el cliente se pasó del límite; `null` si puede seguir. Sin datos personales en el cuerpo. */
export async function frenarSiProcede(
  request: Request,
  limite: LimitadorRitmo,
  secreto: string,
  ahora = Date.now(),
  cabeceraIp: string = CABECERA_IP_CLOUDFLARE,
  /** Nombre del límite: lo usa el log de frenadas y decide si falla cerrado (`FALLA_CERRADO`). */
  nombre?: NombreLimite,
): Promise<Response | null> {
  let v: Veredicto;
  let clave = 'anon';
  try {
    clave = await claveDeCliente(request, secreto, ahora, cabeceraIp);
    v = await limite.comprobar(clave, ahora);
  } catch (error) {
    if (ahora - ultimoErrorRitmo >= 60_000) {
      ultimoErrorRitmo = ahora;
      console.error('ritmo: no se pudo comprobar el límite', error instanceof Error ? error.name : typeof error);
    }
    // Falla abierto salvo en los límites contra extracción. Ahí se usa de respaldo el contador en memoria del proceso (el freno
    // sigue activo y la web no se cae por un disco lleno); solo si también eso falla, 503. Sin IP ni clave en el log.
    if (!nombre || !FALLA_CERRADO.has(nombre)) return null;
    try {
      if (limiteEnMemoria(nombre).comprobar(clave, ahora).permitido) return null;
      return new Response('Demasiadas consultas seguidas. Espera un momento y vuelve a intentarlo.', {
        status: 429,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '30', 'cache-control': 'no-store' },
      });
    } catch {
      // Cae al 503 de abajo.
    }
    return new Response('Servicio no disponible un momento. Vuelve a intentarlo en unos segundos.', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '30', 'cache-control': 'no-store' },
    });
  }
  if (v.permitido) return null;
  avisarFrenada(nombre, clave);
  return new Response('Demasiadas consultas seguidas. Espera un momento y vuelve a intentarlo.', {
    status: 429,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'retry-after': String(v.reintentarEn),
      'cache-control': 'no-store',
    },
  });
}
