// Lecturas que necesitan los formularios de T3a (con `#entorno`): el sujeto de una cota nueva. Solo muestra el nombre de un sujeto que
// existe y está vigente: un valor arbitrario de la URL nunca se refleja en la pantalla.
import { SLUG_RE } from '@taller6mm/db/trastienda-validacion';
import { entorno } from '#entorno';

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
