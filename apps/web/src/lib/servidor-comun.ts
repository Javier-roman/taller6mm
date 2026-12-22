// Lógica de servidor compartida por el Worker (src/worker.ts) y el servidor Node (src/servidor/node.ts), para que las
// dos plataformas respondan igual: pases horneados de La Armería y modelos de las fichas desde el almacén de objetos
// (lista blanca por entorno) y cabeceras de seguridad. Sin E/S propia más allá del almacén que se le pasa.
import { ReplicasWebSchema } from '@taller6mm/domain';
import type { LectorObjetos } from '@taller6mm/platform';
import manifiestoVistas from '../components/armeria/vistas.json';
import replicasWeb from '../components/replicas/replicas-web.json';
import { clavesPermitidas, servirReplica } from './replicas-web';
import { applySecurityHeaders, type ContextoRespuesta, esRutaDeActivo } from './security-headers';
import { clavesDelManifiesto, servirVista } from './vistas';

const VISTAS_PERMITIDAS = clavesDelManifiesto(manifiestoVistas);

// Modelos y vistas de las fichas de réplica: la lista blanca depende del entorno (en producción, solo `publico`).
const DATOS_REPLICAS = ReplicasWebSchema.parse(replicasWeb);
const replicasPermitidas = new Map<string, ReadonlySet<string>>();
const permitidasEn = (entorno: string | undefined) => {
  const clave = entorno === 'local' || entorno === 'preview' ? entorno : 'production';
  let lista = replicasPermitidas.get(clave);
  if (!lista) {
    lista = clavesPermitidas(DATOS_REPLICAS, clave);
    replicasPermitidas.set(clave, lista);
  }
  return lista;
};

/**
 * Vista de La Armería o modelo de réplica si la ruta es suya y está permitida en el entorno; si no, `null`. Solo se sirve lo
 * que figura en las listas blancas: nunca un índice de directorio ni una ruta fuera de ellas. Con `frenar`, antes de tocar
 * el almacén se aplica el límite de ritmo a cualquier petición bajo `/assets/` (también a las que acaben en 404, para que
 * probar rutas a ciegas cuente).
 */
export async function servirObjetosPublicos(
  request: Request,
  almacen: LectorObjetos | undefined,
  entorno: string | undefined,
  frenar?: (request: Request) => Promise<Response | null>,
): Promise<Response | null> {
  if (frenar && esRutaDeActivo(new URL(request.url).pathname)) {
    const frenada = await frenar(request);
    if (frenada) return frenada;
  }
  return (
    (await servirVista(request, almacen, VISTAS_PERMITIDAS)) ??
    (await servirReplica(request, almacen, permitidasEn(entorno)))
  );
}

export const respuestaInterna = () =>
  new Response('Error interno. Inténtalo de nuevo en unos minutos.', {
    status: 500,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });

/** Copia de la respuesta con las cabeceras de seguridad (un WebSocket aceptado, 101, no admite cambios). */
export function conCabeceras(response: Response, entorno: string, contexto: ContextoRespuesta = {}): Response {
  if (response.status === 101) return response;
  const secured = new Response(response.body, response);
  applySecurityHeaders(secured.headers, entorno, contexto);
  return secured;
}

/**
 * Cadena completa de una petición: objetos públicos y, si no son suyos, `siguiente` (Astro). Cualquier excepción da un
 * 500 sin detalles en la respuesta ni datos personales en el log (docs/08 §6.3). Siempre con cabeceras de seguridad.
 */
export async function responder(
  request: Request,
  contexto: {
    vistas: LectorObjetos | undefined;
    entorno: string;
    /** Origen público configurado, para `tdm-policy`. */
    origen?: string | undefined;
    /** Freno de ritmo de los assets (ver `frenadorDeActivos`). */
    frenar?: ((request: Request) => Promise<Response | null>) | undefined;
  },
  siguiente: () => Promise<Response>,
): Promise<Response> {
  let response: Response;
  try {
    response =
      (await servirObjetosPublicos(request, contexto.vistas, contexto.entorno, contexto.frenar)) ?? (await siguiente());
  } catch (error) {
    console.error('web: excepción no controlada', error instanceof Error ? error.name : typeof error);
    response = respuestaInterna();
  }
  return conCabeceras(response, contexto.entorno, {
    pathname: new URL(request.url).pathname,
    ...(contexto.origen ? { origen: contexto.origen } : {}),
  });
}
