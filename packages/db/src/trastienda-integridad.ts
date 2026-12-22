// Integridad referencial «lógica» de la edición del catálogo (T3b). Las claves ajenas de SQL solo dicen que la fila existe; aquí se
// añade la regla de negocio que SQL no sabe: ningún extremo de una relación (ni el pozo de cargador de una plataforma, ni la familia
// de una pieza) puede apuntar a un registro DADO DE BAJA. Lo usan hoy el pozo de cargador y las cotas, y lo usará T3c al crear
// relaciones. Es la misma regla en dos formas:
//   - `extremoVivo`: fragmento SQL para meter DENTRO del batch (así la comprobación y la escritura son atómicas);
//   - `comprobarExtremos`: lectura previa que da el motivo en lenguaje de administrador (para el error ligado a su campo).
// Sin E/S propia: recibe la base por parámetro. Las pruebas están en packages/db/test/trastienda-integridad.test.ts.
import type { LectorDatos } from '@taller6mm/platform';
import type { FragmentoSql } from './trastienda-edicion.ts';

/** Tipos de registro que pueden ser extremo de una relación o referencia de otro. Los que no tienen baja solo se comprueba que existan. */
export type TipoExtremo = 'interface' | 'platform' | 'part' | 'part_family' | 'platform_family' | 'brand';

interface InfoExtremo {
  readonly tabla: string;
  /** `true` = la tabla tiene baja lógica (`deleted_at`). */
  readonly conBaja: boolean;
  readonly nombre: string;
  /** Columna con el nombre que se enseña. */
  readonly columnaNombre: string;
}
const EXTREMOS: Readonly<Record<TipoExtremo, InfoExtremo>> = {
  interface: { tabla: 'interfaces', conBaja: true, nombre: 'La interfaz', columnaNombre: 'name' },
  platform: { tabla: 'platforms', conBaja: true, nombre: 'La plataforma', columnaNombre: 'name' },
  part: { tabla: 'parts', conBaja: true, nombre: 'La pieza', columnaNombre: 'COALESCE(display_name, name)' },
  part_family: { tabla: 'part_families', conBaja: false, nombre: 'La familia de piezas', columnaNombre: 'name' },
  platform_family: {
    tabla: 'platform_families',
    conBaja: false,
    nombre: 'La familia de plataformas',
    columnaNombre: 'name',
  },
  brand: { tabla: 'brands', conBaja: false, nombre: 'La marca', columnaNombre: 'name' },
};

/** SQL del extremo vivo. `tipo` es siempre un literal del código (nunca texto de una persona): la tabla sale de una lista cerrada. */
export function extremoVivo(tipo: TipoExtremo, id: string): FragmentoSql {
  const e = EXTREMOS[tipo];
  return {
    sql: `EXISTS (SELECT 1 FROM ${e.tabla} WHERE id = ?${e.conBaja ? ' AND deleted_at IS NULL' : ''})`,
    valores: [id],
  };
}

/** Une fragmentos con AND (los vacíos no cuentan). */
export function todosVivos(fragmentos: readonly FragmentoSql[]): FragmentoSql {
  if (fragmentos.length === 0) return { sql: '1', valores: [] };
  return { sql: fragmentos.map((f) => `(${f.sql})`).join(' AND '), valores: fragmentos.flatMap((f) => [...f.valores]) };
}

export interface ExtremoMuerto {
  readonly tipo: TipoExtremo;
  readonly id: string;
  readonly motivo: 'no-existe' | 'de-baja';
  /** Frase para la persona: qué extremo está mal y qué hacer. */
  readonly mensaje: string;
  /** Nombre del extremo cuando existe (para enlazar o repetirlo). */
  readonly nombre: string | null;
}

/** Primer extremo que no está vivo (en el orden dado), o `null` si todos lo están. */
export async function comprobarExtremos(
  core: LectorDatos,
  extremos: readonly { tipo: TipoExtremo; id: string }[],
): Promise<ExtremoMuerto | null> {
  for (const x of extremos) {
    const e = EXTREMOS[x.tipo];
    const fila = await core
      .prepare(
        `SELECT ${e.columnaNombre} AS nombre${e.conBaja ? ', deleted_at' : ', NULL AS deleted_at'} FROM ${e.tabla} WHERE id = ?`,
      )
      .bind(x.id)
      .first<{ nombre: string; deleted_at: string | null }>();
    if (!fila)
      return {
        tipo: x.tipo,
        id: x.id,
        motivo: 'no-existe',
        nombre: null,
        mensaje: `${e.nombre} que has elegido ya no existe. Elige otra de la lista.`,
      };
    if (fila.deleted_at !== null)
      return {
        tipo: x.tipo,
        id: x.id,
        motivo: 'de-baja',
        nombre: fila.nombre,
        mensaje: `${e.nombre} «${fila.nombre}» está dada de baja y no se puede usar. Restáurala o elige otra.`,
      };
  }
  return null;
}
