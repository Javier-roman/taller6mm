// Lecturas que necesitan los formularios de T3a (con `#entorno`): el sujeto de una cota nueva. Solo muestra el nombre de un sujeto que
// existe y está vigente: un valor arbitrario de la URL nunca se refleja en la pantalla.
import { SLUG_RE } from '@taller6mm/db/trastienda-validacion';
import { entorno } from '#entorno';
import type { Nombres } from './trastienda-cambios';
import { opcionesConCache } from './trastienda-lectura';

export interface SujetoCota {
  readonly valor: string;
  readonly nombre: string;
}
export async function sujetoDeCota(valor: string | null | undefined): Promise<SujetoCota | null> {
  const [tipo, id, ...resto] = (valor ?? '').split(':');
  if (resto.length > 0 || !id || !SLUG_RE.test(id)) return null;
  const core = entorno().CORE;
  const fila =
    tipo === 'interface'
      ? await core
          .prepare('SELECT name FROM interfaces WHERE id = ? AND deleted_at IS NULL')
          .bind(id)
          .first<{ name: string }>()
      : tipo === 'platform'
        ? await core
            .prepare('SELECT name FROM platforms WHERE id = ? AND deleted_at IS NULL')
            .bind(id)
            .first<{ name: string }>()
        : null;
  return fila ? { valor: `${tipo}:${id}`, nombre: fila.name } : null;
}

/**
 * Nombres para los campos que guardan un identificador (familia, marca, pozo de cargador). Salen de las listas de opciones que la
 * Trastienda ya tiene en memoria (caché de 60 s que invalida cada escritura): así el historial dice «AR-15» y no `ar15`.
 */
export async function nombresDeCampos(): Promise<Nombres> {
  const o = await opcionesConCache(entorno().CORE, entorno().reloj.ahora());
  const mapa = (lista: readonly { id: string; nombre: string }[]) =>
    Object.fromEntries(lista.map((x) => [x.id, x.nombre]));
  return {
    family_id: mapa(o.familiasPlataforma),
    magazine_well_interface_id: mapa(o.interfaces),
    brand_id: mapa(o.marcas),
    part_family_id: mapa(o.familiasPieza),
  };
}
