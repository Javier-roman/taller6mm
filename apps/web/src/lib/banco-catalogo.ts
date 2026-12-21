// GET /api/v1/banco/catalogo?plataforma=<slug>: instantánea del catálogo del Banco (B1). La lógica vive aquí, sin Astro,
// para probarla con una base de pega. Solo lectura y pública, sin datos personales.
// Seguridad: un único parámetro, validado como slug (nada más se acepta, así no hay claves de caché infinitas); respuesta
// validada con Zod antes de salir; errores sin detalles internos ni eco de la entrada; sin CORS (el Banco se sirve desde
// nuestro propio origen, también dentro del iframe); límite de ritmo en middleware (`banco-catalogo`).

import type { CatalogSnapshot } from '@taller6mm/compat';
import { CatalogSnapshotSchema, SlugSchema } from '@taller6mm/compat';

export type Constructor = (plataforma: string) => Promise<CatalogSnapshot | null>;

export const CACHE_CATALOGO = 'public, max-age=60, stale-while-revalidate=300';
/** Cuánto se reutiliza una instantánea en memoria del isolate: igual que `max-age`, así editar la Trastienda se nota en ≤ 1 min. */
export const TTL_MEMORIA_MS = 60_000;
const MAX_ENTRADAS = 16;

/** Tras un fallo no se reconstruye durante este tiempo: una fila rota no debe multiplicar las lecturas de D1 (cupo diario). */
export const TTL_FALLO_MS = 30_000;

const memoria = new Map<string, { hasta: number; snap: CatalogSnapshot }>();
const fallos = new Map<string, number>();
/** Reconstrucciones en curso: peticiones simultáneas comparten una sola (sin estampida). */
const enCurso = new Map<string, Promise<CatalogSnapshot | null>>();
export const vaciarMemoriaCatalogo = () => {
  memoria.clear();
  fallos.clear();
  enCurso.clear();
};

const MSG_500 = 'No se ha podido cargar el catálogo. Inténtalo de nuevo en unos minutos.';
const json = (cuerpo: unknown, status: number, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', ...extra },
  });
const error = (mensaje: string, status: number, extra: Record<string, string> = {}) =>
  json({ error: mensaje }, status, { 'cache-control': 'no-store', ...extra });

/** ¿Algún valor de `If-None-Match` coincide con el ETag? (comparación débil, como manda RFC 9110 para GET). */
export function coincideEtag(cabecera: string | null, etag: string): boolean {
  if (!cabecera) return false;
  if (cabecera.trim() === '*') return true;
  return cabecera.split(',').some((v) => v.trim().replace(/^W\//, '') === etag);
}

export async function responderCatalogo(
  request: Request,
  url: URL,
  construir: Constructor,
  clave: string,
  ahora = Date.now(),
): Promise<Response> {
  const claves = [...url.searchParams.keys()];
  const valores = url.searchParams.getAll('plataforma');
  const slug = SlugSchema.safeParse(valores[0]);
  if (claves.length !== 1 || valores.length !== 1 || !slug.success)
    return error('Parámetro «plataforma» no válido', 400);

  const k = `${clave}|${slug.data}`;
  let snap: CatalogSnapshot | null | undefined;
  const hit = memoria.get(k);
  if (hit && hit.hasta > ahora) snap = hit.snap;
  else if ((fallos.get(k) ?? 0) > ahora) return error(MSG_500, 500);
  else {
    try {
      let p = enCurso.get(k);
      if (!p) {
        p = construir(slug.data).finally(() => enCurso.delete(k));
        enCurso.set(k, p);
      }
      snap = await p;
    } catch (e) {
      fallos.set(k, ahora + TTL_FALLO_MS);
      // Sin detalles en la respuesta ni datos personales en el log (docs/08 §6.3).
      console.error('api/v1/banco/catalogo: fallo de consulta', e instanceof Error ? e.name : typeof e);
      return error(MSG_500, 500);
    }
    if (snap) {
      // El contrato manda: si lo construido no lo cumple es un fallo nuestro, nunca se entrega.
      if (!CatalogSnapshotSchema.safeParse(snap).success) {
        fallos.set(k, ahora + TTL_FALLO_MS);
        console.error('api/v1/banco/catalogo: la instantánea no cumple el contrato');
        return error(MSG_500, 500);
      }
      if (memoria.size >= MAX_ENTRADAS) memoria.clear();
      memoria.set(k, { hasta: ahora + TTL_MEMORIA_MS, snap });
    }
  }
  if (!snap) return error('Plataforma no encontrada', 404);

  const etag = `"${snap.catalogEpoch}"`;
  // Fuera de producción (preview tras Cloudflare Access) la respuesta no se comparte en cachés intermedias.
  const comunes = {
    etag,
    'cache-control': clave === 'publico' ? CACHE_CATALOGO : CACHE_CATALOGO.replace('public', 'private'),
  };
  if (coincideEtag(request.headers.get('if-none-match'), etag))
    return new Response(null, { status: 304, headers: comunes });
  return json(snap, 200, comunes);
}
