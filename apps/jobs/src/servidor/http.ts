// Puente mínimo de `node:http` a un `fetch(Request, env)` de Hono, sin dependencias nuevas (las 40 líneas que haría
// `@hono/node-server`, pero con los límites a la vista: cabeceras, tiempos y tamaño del cuerpo).
/// <reference types="node" />
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface Aplicacion {
  fetch(request: Request, env?: { ip?: string }): Response | Promise<Response>;
}

export interface OpcionesHttp {
  /** Tope del cuerpo en bytes: pasado, 413 y se corta la conexión sin seguir leyendo. */
  maxCuerpo: number;
  host: string;
  puerto: number;
}

const SIN_CUERPO = new Set(['GET', 'HEAD', 'OPTIONS']);

async function leerCuerpo(req: IncomingMessage, max: number): Promise<Buffer | 'grande'> {
  const trozos: Buffer[] = [];
  let total = 0;
  for await (const t of req) {
    const b = t as Buffer;
    total += b.length;
    if (total > max) return 'grande';
    trozos.push(b);
  }
  return Buffer.concat(trozos);
}

function responder(res: ServerResponse, estado: number, cuerpo: string): void {
  res.writeHead(estado, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    connection: 'close',
    'x-content-type-options': 'nosniff',
  });
  res.end(cuerpo);
}

export function crearServidorHttp(app: Aplicacion, o: OpcionesHttp): Server {
  const servidor = createServer({ maxHeaderSize: 16 * 1024 }, async (req, res) => {
    try {
      const metodo = req.method ?? 'GET';
      // Antes de reservar memoria: solo se lee el cuerpo de POST /internal/ingest, y con Content-Length honesto y dentro del tope.
      if (!SIN_CUERPO.has(metodo)) {
        if (metodo !== 'POST' || (req.url ?? '').split('?')[0] !== '/internal/ingest') {
          return responder(res, 404, '{"error":"not_found"}');
        }
        const declarado = Number(req.headers['content-length']);
        if (!Number.isInteger(declarado) || declarado < 0) return responder(res, 411, '{"error":"length_required"}');
        if (declarado > o.maxCuerpo) return responder(res, 413, '{"error":"payload_too_large"}');
      }
      const cuerpo = SIN_CUERPO.has(metodo) ? Buffer.alloc(0) : await leerCuerpo(req, o.maxCuerpo);
      if (cuerpo === 'grande') return responder(res, 413, '{"error":"payload_too_large"}');
      const cabeceras = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v !== undefined) cabeceras.set(k, Array.isArray(v) ? v.join(', ') : v);
      }
      // El Host no se usa para decidir nada: se fija uno interno para que la URL sea siempre válida.
      const peticion = new Request(`http://jobs.interno${req.url ?? '/'}`, {
        method: metodo,
        headers: cabeceras,
        ...(SIN_CUERPO.has(metodo) ? {} : { body: new Uint8Array(cuerpo) }),
      });
      const ip = req.socket.remoteAddress;
      const respuesta = await app.fetch(peticion, ip === undefined ? {} : { ip });
      const salida: Record<string, string | string[]> = {};
      respuesta.headers.forEach((v, k) => {
        salida[k] = v;
      });
      salida['x-content-type-options'] = 'nosniff';
      res.writeHead(respuesta.status, salida);
      res.end(Buffer.from(await respuesta.arrayBuffer()));
    } catch {
      // Sin detalles: el motivo ya está en los registros de quien lo lance.
      if (!res.headersSent) responder(res, 500, '{"error":"internal_error"}');
      else res.destroy();
    }
  });
  // Un cliente lento o que no termina de mandar no retiene el proceso.
  servidor.headersTimeout = 10_000;
  servidor.requestTimeout = 10_000;
  servidor.maxConnections = 64; // sin tope, muchas subidas lentas sin autenticar agotarían la memoria del contenedor
  servidor.keepAliveTimeout = 5_000;
  servidor.maxRequestsPerSocket = 100;
  servidor.on('clientError', (_e, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nconnection: close\r\n\r\n');
  });
  servidor.listen(o.puerto, o.host);
  return servidor;
}

export const puertoDe = (s: Server): number => (s.address() as AddressInfo).port;
