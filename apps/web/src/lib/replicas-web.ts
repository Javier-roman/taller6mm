// Modelos 3D y vistas 2D de las réplicas ilustrativas de las fichas, servidos desde R2 por el Worker.
// Misma vía segura que las vistas del póster (lib/vistas.ts): binding `VISTAS` (bucket dedicado, sin acceso público),
// prefijo `replicas/`, lista blanca generada del manifiesto y caché inmutable (la ruta lleva el hash del archivo).
// Novedad: cada archivo pertenece a una réplica con un ESTADO DE PUBLICACIÓN (`interno`, `preview`, `publico`) y la
// lista de rutas permitidas depende del entorno: en producción solo se sirve lo `publico` (docs/05 §5, fail-closed:
// un entorno desconocido se trata como producción). Lógica pura; se prueba con un bucket falso.
import type { ReplicasWeb } from '@taller6mm/domain';
import { type CubetaVistas, servirObjeto } from './vistas';

export const PREFIJO_REPLICAS = '/assets/replicas';

export const rutaReplica = (slug: string, a: { sha12: string; archivo: string }): string =>
  `${PREFIJO_REPLICAS}/${a.sha12}/${slug}/${a.archivo}`;
const claveDe = (slug: string, a: { sha12: string; archivo: string }): string =>
  `replicas/${a.sha12}/${slug}/${a.archivo}`;

// Solo `.glb` o `.webp` con nombre en minúsculas, dígitos y guiones: nada de `..`, subcarpetas ni `%`.
const RUTA = /^\/assets\/replicas\/([0-9a-f]{12})\/([a-z0-9]+(?:-[a-z0-9]+)*)\/([a-z0-9][a-z0-9-]*\.(?:glb|webp))$/;

/** Clave de R2 de una ruta pública, o null si la ruta no tiene la forma esperada. */
export function claveReplica(pathname: string): string | null {
  const m = RUTA.exec(pathname);
  return m ? `replicas/${m[1]}/${m[2]}/${m[3]}` : null;
}

/** Estados que se pueden servir en un entorno. Falla cerrado: cualquier valor que no sea local o preview es producción. */
export const estadosServibles = (entorno: string | undefined): readonly string[] =>
  entorno === 'local' || entorno === 'preview' ? ['preview', 'publico'] : ['publico'];

/** Claves de R2 que el manifiesto autoriza servir en ese entorno: solo réplicas con un estado servible. */
export function clavesPermitidas(datos: ReplicasWeb, entorno: string | undefined): ReadonlySet<string> {
  const estados = estadosServibles(entorno);
  const claves = new Set<string>();
  for (const [slug, r] of Object.entries(datos.replicas)) {
    if (!estados.includes(r.estado)) continue;
    for (const a of [r.lod0, r.lod1, ...Object.values(r.vistas)]) claves.add(claveDe(slug, a));
  }
  return claves;
}

export const TIPO_CONTENIDO = { glb: 'model/gltf-binary', webp: 'image/webp' } as const;

/**
 * Responde a un modelo o vista de réplica, o devuelve null para que siga la cadena normal (que acaba en el 404 de
 * Astro). Con la ruta fuera de la lista del entorno (p. ej. un archivo `preview` en producción) no consulta R2.
 */
export async function servirReplica(
  request: Request,
  cubeta: CubetaVistas | undefined,
  permitidas: ReadonlySet<string>,
): Promise<Response | null> {
  if (!cubeta || (request.method !== 'GET' && request.method !== 'HEAD')) return null;
  const pathname = new URL(request.url).pathname;
  const clave = claveReplica(pathname);
  if (!clave || !permitidas.has(clave)) return null;
  const ext = clave.endsWith('.glb') ? 'glb' : 'webp';
  return servirObjeto(request, cubeta, clave, TIPO_CONTENIDO[ext]);
}

export interface DatosVisor {
  /** Proporción del escenario: fusil 2:1, pistola 3:2. */
  forma: 'fusil' | 'pistola';
  modelo: { lod0: string; lod1: string };
  vistas: { id: 'lateral' | 'tres-cuartos' | 'frontal'; etiqueta: string; url: string; ancho: number; alto: number }[];
}

const ETIQUETAS = { 'tres-cuartos': 'Tres cuartos', lateral: 'Lateral', frontal: 'Frontal' } as const;

/**
 * Rutas del visor de una réplica, o null si no hay archivos servibles en este entorno (réplica sin modelo, o con un
 * estado que el entorno no sirve: en producción, todo lo que no sea `publico`).
 */
export function datosVisor(datos: ReplicasWeb, slug: string, entorno: string | undefined): DatosVisor | null {
  const r = datos.replicas[slug];
  if (!r || !estadosServibles(entorno).includes(r.estado)) return null;
  return {
    forma: r.forma,
    modelo: { lod0: rutaReplica(slug, r.lod0), lod1: rutaReplica(slug, r.lod1) },
    vistas: (['tres-cuartos', 'lateral', 'frontal'] as const).map((id) => {
      const v = r.vistas[id];
      return { id, etiqueta: ETIQUETAS[id], url: rutaReplica(slug, v), ancho: v.ancho, alto: v.alto };
    }),
  };
}
