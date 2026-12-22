// Servidor Node de la web (ADR-0013, M2): el mismo contenido que el Worker, sin Cloudflare.
// Se compila aparte de Astro (`pnpm --filter @taller6mm/web build:node`, Vite en modo SSR) a dist-node/servidor-node/node.mjs y
// envuelve el handler que genera el adaptador `@astrojs/node` (dist-node/server/entry.mjs) para que las respuestas sean las
// del Worker:
//   - vistas de La Armería y modelos de réplica desde el almacén de objetos, con la misma lista blanca por entorno;
//   - las mismas cabeceras de seguridad y la misma CSP (lib/security-headers.ts) en TODAS las respuestas, también las de
//     los estáticos (en Cloudflare las pone `public/_headers`);
//   - `/salud` para el healthcheck del contenedor.
// Variables: PORT (8080), HOST (0.0.0.0) y las de src/entorno/node.ts (DATA_DIR, ENVIRONMENT, SITE_ORIGIN, RITMO_SECRET).
/// <reference types="node" />
import { createServer, type IncomingMessage, type OutgoingHttpHeaders, type ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { entorno } from '../entorno/node';
import { proxiesDeConfianza, resolverCliente, sanearCabeceras } from '../lib/ip-cliente';
import {
  baseHeaders,
  EMBED_ANCESTORS_HEADER,
  LOADER_HEADERS,
  LOADER_PATH,
  mergeCsp,
  parseEmbedAncestors,
  staticHeaders,
} from '../lib/security-headers';
import { conCabeceras, respuestaInterna, servirObjetosPublicos } from '../lib/servidor-comun';

type Manejador = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;

const PREFIJOS_OBJETOS = ['/assets/armeria/', '/assets/replicas/'];

/** Request mínima (método, URL y cabeceras) para las rutas de objetos; el cuerpo nunca se lee. */
function aRequest(req: IncomingMessage): Request {
  const headers = new Headers();
  for (const [nombre, valor] of Object.entries(req.headers)) {
    if (valor === undefined) continue;
    for (const v of Array.isArray(valor) ? valor : [valor]) headers.append(nombre, v);
  }
  return new Request(new URL(req.url ?? '/', 'http://servidor.local'), { method: req.method ?? 'GET', headers });
}

async function escribir(response: Response, res: ServerResponse): Promise<void> {
  const cabeceras: OutgoingHttpHeaders = {};
  response.headers.forEach((valor, nombre) => {
    cabeceras[nombre] = valor;
  });
  res.writeHead(response.status, cabeceras);
  if (!response.body) {
    res.end();
    return;
  }
  await new Promise<void>((resolver) => {
    const flujo = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream);
    flujo.on('error', () => {
      res.destroy();
      resolver();
    });
    res.on('close', () => {
      flujo.destroy();
      resolver();
    });
    flujo.pipe(res);
  });
}

/**
 * Añade las cabeceras de seguridad a lo que escriba el handler de Astro (SSR por `writeHead`, estáticos por `send`).
 * Los estáticos (los que `send` marca con `Last-Modified`) llevan las mismas que `_headers` en Cloudflare: solo
 * `frame-ancestors`; el resto, la CSP de Astro más `frame-ancestors` (o una CSP cerrada si no es HTML).
 */
function conSeguridad(res: ServerResponse, ambiente: string): void {
  const original = res.writeHead.bind(res) as (...args: unknown[]) => ServerResponse;
  res.writeHead = ((estado: number, ...resto: unknown[]) => {
    const pasadas = resto.find(
      (x): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x),
    );
    const leer = (nombre: string): string | null => {
      const v = pasadas?.[nombre] ?? res.getHeader(nombre);
      return v === undefined || v === null ? null : Array.isArray(v) ? v.join(', ') : String(v);
    };
    const estatico = res.getHeader('last-modified') !== undefined;
    // Lista de orígenes de un socio que la página de embebido deja en una cabecera interna (se valida y se retira).
    const ancestros = parseEmbedAncestors(leer(EMBED_ANCESTORS_HEADER));
    res.removeHeader(EMBED_ANCESTORS_HEADER);
    if (pasadas) delete pasadas[EMBED_ANCESTORS_HEADER];
    const esCargador = estatico && (res.req?.url ?? '').split('?')[0] === LOADER_PATH;
    const cabeceras = estatico
      ? { ...staticHeaders(ambiente), ...(esCargador ? LOADER_HEADERS : {}) }
      : {
          ...baseHeaders(ambiente, ancestros !== null),
          'content-security-policy': mergeCsp(leer('content-security-policy'), leer('content-type'), ancestros),
        };
    for (const [nombre, valor] of Object.entries(cabeceras)) {
      res.setHeader(nombre, valor);
      if (pasadas) delete pasadas[nombre];
    }
    return original(estado, ...resto);
  }) as typeof res.writeHead;
}

async function cargarAstro(): Promise<Manejador> {
  // Sin esto el módulo del adaptador arrancaría su propio servidor al importarlo.
  process.env['ASTRO_NODE_AUTOSTART'] = 'disabled';
  // dist-node/servidor-node/node.mjs → dist-node/server/entry.mjs. Variable (no literal) para que Vite no intente empaquetarlo.
  const entrada = new URL('../server/entry.mjs', import.meta.url).href;
  const modulo = (await import(/* @vite-ignore */ entrada)) as { handler: Manejador };
  return modulo.handler;
}

async function main(): Promise<void> {
  const ambiente = entorno(); // abre las bases ya: si faltan, se falla al arrancar y no en la primera visita
  const astro = await cargarAstro();

  const ent = ambiente.ENVIRONMENT;
  // Proxies de confianza (IPs o CIDR, separados por comas). Vacío = nadie: se usa la IP de la conexión y se descartan las
  // cabeceras de proxy. Con Caddy en el compose, su IP fija en la red interna (ver infra/servidor-web/compose.yaml).
  const confianza = proxiesDeConfianza(process.env['TRUSTED_PROXIES']);
  console.log(`web: proxies de confianza ${confianza.vacio ? 'ninguno' : 'configurados'}`);
  const fallo = (res: ServerResponse) => {
    if (res.headersSent) res.destroy();
    else void escribir(respuestaInternaSegura(ent), res);
  };
  const servidor = createServer((req, res) => {
    // Antes de nada: las cabeceras de proxy solo valen si la conexión viene de un proxy de confianza.
    const reenviado = req.headers['x-forwarded-for'];
    sanearCabeceras(
      req.headers,
      resolverCliente(
        { remota: req.socket.remoteAddress, reenviadoPor: Array.isArray(reenviado) ? reenviado.join(',') : reenviado },
        confianza,
      ),
    );
    const ruta = (req.url ?? '/').split('?')[0] ?? '/';
    if (ruta === '/salud') {
      conSeguridad(res, ent);
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
      res.end('ok');
      return;
    }
    const delegar = () => {
      conSeguridad(res, ent);
      return Promise.resolve(astro(req, res));
    };
    const esObjeto =
      PREFIJOS_OBJETOS.some((p) => ruta.startsWith(p)) && (req.method === 'GET' || req.method === 'HEAD');
    if (!esObjeto) {
      delegar().catch(() => fallo(res));
      return;
    }
    // Misma cadena que el Worker: lista blanca por entorno, ETag, 304 y caché inmutable; lo que no sea suyo cae en Astro (404).
    servirObjetosPublicos(aRequest(req), ambiente.VISTAS, ent)
      .then((respuesta) => (respuesta ? escribir(conCabeceras(respuesta, ent), res) : delegar()))
      .catch(() => fallo(res));
  });

  const puerto = Number(process.env['PORT'] ?? 8080);
  const anfitrion = process.env['HOST'] ?? '0.0.0.0';
  servidor.listen(puerto, anfitrion, () =>
    console.log(`web: escuchando en http://${anfitrion}:${puerto} (${ambiente.ENVIRONMENT})`),
  );

  const parar = () => {
    servidor.close(() => process.exit(0));
    servidor.closeIdleConnections();
    setTimeout(() => process.exit(0), 10_000).unref();
  };
  process.on('SIGTERM', parar);
  process.on('SIGINT', parar);
}

const respuestaInternaSegura = (ambiente: string): Response => conCabeceras(respuestaInterna(), ambiente);

await main();
