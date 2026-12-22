// Parámetros de URL de las listas de la Trastienda (T2), validados con Zod. Regla: ningún valor no válido llega a la consulta.
// Un parámetro inválido, repetido o desconocido NO tumba la página: se ignora y se devuelve un aviso en es-ES para enseñarlo
// (la lista sale con los valores por defecto de ese parámetro). El resultado ya es un `ConsultaLista` listo para `listar`.
import { z } from 'zod';
import {
  BAJA,
  CONFIANZAS_FILTRO,
  type ConsultaLista,
  DEMO,
  type Entidad,
  FILTROS,
  NIVELES,
  ORDENES,
  PAGINA_MAX,
  PUBLICACIONES,
  SUJETOS_COTA,
  TAM_DEFECTO,
  TAMANOS_PAGINA,
  TIPOS_PIEZA,
  TIPOS_RELACION,
  VERIFICACIONES_COTA,
  VERIFICACIONES_FUENTE,
} from './trastienda.ts';

const SLUG = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
// Sin caracteres de control ni separadores raros; texto corto.
const TEXTO_CORTO = z
  .string()
  .max(40)
  .regex(/^[^\p{C}]*$/u);
const BUSQUEDA = z
  .string()
  .trim()
  .max(80)
  .regex(/^[^\p{C}]*$/u);

/** Esquema de cada filtro, por entidad (los valores de las listas cerradas vienen de `trastienda.ts`, una sola fuente). */
const ESQUEMAS_FILTRO: Readonly<Record<string, Readonly<Record<string, z.ZodType<string>>>>> = {
  plataformas: { familia: SLUG, verificacion: z.enum(VERIFICACIONES_FUENTE), demo: z.enum(DEMO), baja: z.enum(BAJA) },
  replicas: {
    plataforma: SLUG,
    marca: SLUG,
    nivel: z.enum(NIVELES),
    publicacion: z.enum(PUBLICACIONES),
    demo: z.enum(DEMO),
  },
  piezas: {
    familia: SLUG,
    tipo: z.enum(TIPOS_PIEZA),
    marca: SLUG,
    nivel: z.enum(NIVELES),
    publicacion: z.enum(PUBLICACIONES),
    demo: z.enum(DEMO),
    baja: z.enum(BAJA),
    pose: SLUG,
  },
  interfaces: {
    tipo: TEXTO_CORTO,
    verificacion: z.enum(VERIFICACIONES_FUENTE),
    demo: z.enum(DEMO),
    baja: z.enum(BAJA),
  },
  relaciones: { tipo: z.enum(TIPOS_RELACION), interfaz: SLUG, plataforma: SLUG, pieza: SLUG },
  cotas: {
    sujeto: z.enum(SUJETOS_COTA),
    verificacion: z.enum(VERIFICACIONES_COTA),
    confianza: z.enum(CONFIANZAS_FILTRO),
    demo: z.enum(DEMO),
  },
};

export interface Listado {
  readonly consulta: ConsultaLista;
  /** Qué se ha ignorado y por qué (texto para el usuario; la plantilla lo escapa). */
  readonly avisos: string[];
}

export function leerListado(entidad: Entidad, params: URLSearchParams): Listado {
  const avisos: string[] = [];
  const conocidos = new Set<string>(['q', 'orden', 'dir', 'pagina', 'tam', ...FILTROS[entidad]]);
  // No se repite el nombre ni el valor de lo desconocido: un enlace manipulado no puede meter texto propio en un recuadro de la Trastienda.
  const desconocidos = [...new Set(params.keys())].filter((n) => !conocidos.has(n)).length;
  if (desconocidos > 0) avisos.push(`Se han ignorado ${desconocidos} parámetros que no existen.`);
  /** Un valor único o `undefined`; repetido cuenta como inválido. */
  const valor = (nombre: string): string | undefined => {
    const todos = params.getAll(nombre);
    if (todos.length > 1) {
      avisos.push(`El parámetro «${nombre}» viene repetido y se ha ignorado.`);
      return undefined;
    }
    return todos[0];
  };
  const leer = <T>(nombre: string, esquema: z.ZodType<T>, etiqueta: string): T | undefined => {
    const v = valor(nombre);
    if (v === undefined || v === '') return undefined;
    const r = esquema.safeParse(v);
    if (r.success) return r.data;
    avisos.push(`${etiqueta} no es válido y se ha ignorado.`);
    return undefined;
  };

  const q = leer('q', BUSQUEDA, 'El texto de búsqueda') ?? '';
  const ordenes = ORDENES[entidad] as readonly [string, ...string[]];
  const orden = leer('orden', z.enum(ordenes), 'El orden') ?? ordenes[0];
  const dir = leer('dir', z.enum(['asc', 'desc']), 'La dirección del orden');
  const paginaTexto = leer('pagina', z.string().regex(/^[1-9]\d{0,5}$/), 'La página');
  const paginaNum = paginaTexto === undefined ? 1 : Number(paginaTexto);
  if (paginaNum > PAGINA_MAX) avisos.push('La página está fuera de rango y se ha ignorado.');
  const tamTexto = leer('tam', z.enum(TAMANOS_PAGINA.map(String) as [string, ...string[]]), 'El tamaño de página');

  const filtros: Record<string, string> = {};
  for (const nombre of FILTROS[entidad]) {
    const esquema = ESQUEMAS_FILTRO[entidad]?.[nombre];
    if (!esquema) continue;
    const v = leer(nombre, esquema, `El filtro «${nombre}»`);
    if (v !== undefined) filtros[nombre] = v;
  }
  return {
    consulta: {
      entidad,
      q,
      orden,
      descendente: dir === 'desc',
      pagina: paginaNum > PAGINA_MAX ? 1 : paginaNum,
      tam: tamTexto === undefined ? TAM_DEFECTO : Number(tamTexto),
      filtros,
    },
    avisos,
  };
}

/** Id de ficha (slug) de la URL: `null` si no es un slug válido (la página responde 404). */
export const leerIdSlug = (id: string | undefined): string | null => {
  const r = SLUG.safeParse(id);
  return r.success ? r.data : null;
};
/** Id numérico de una cota. */
export const leerIdCota = (id: string | undefined): number | null =>
  id !== undefined && /^[1-9]\d{0,9}$/.test(id) ? Number(id) : null;
