// Piezas puras de la ESCRITURA en la Trastienda (T3a), sin E/S y sin `#entorno`: autorización, avisos tras guardar y rutas de las
// acciones. Las prueba trastienda-escritura.test.ts. Lo que toca la base y la sesión está en trastienda-acciones.ts.
import type { UsuarioSesion } from '@taller6mm/auth';
import { noEncontrada } from './trastienda-lectura';

/**
 * Autorización explícita de toda ESCRITURA: `staff` edita y `admin` también. Cada página y cada acción la llaman otra vez (defensa en
 * profundidad: el middleware ya exige sesión, CSRF y origen). Sin sesión o con un rol desconocido: la misma 404 uniforme que el resto
 * de la Trastienda, sin decir qué falta. T3b y T4 reutilizan este helper; las acciones solo de admin usan `exigirAdmin`.
 */
export function exigirEscritura(locals: { usuario?: UsuarioSesion | undefined }): UsuarioSesion | Response {
  const u = locals.usuario;
  if (u && (u.rol === 'staff' || u.rol === 'admin')) return u;
  return noEncontrada();
}
/** Acciones reservadas a administración (estado de publicación, personal…). T3a no tiene ninguna; está para T4. */
export function exigirAdmin(locals: { usuario?: UsuarioSesion | undefined }): UsuarioSesion | Response {
  const u = locals.usuario;
  return u && u.rol === 'admin' ? u : noEncontrada();
}
/** ¿Se enseñan los botones de editar? Mismo criterio que `exigirEscritura`, sin construir la respuesta. */
export const puedeEscribir = (u: UsuarioSesion | undefined): boolean => !!u && (u.rol === 'staff' || u.rol === 'admin');

/** Avisos que pueden salir tras guardar: lista CERRADA (el código va en la URL; jamás se refleja texto libre). */
export const AVISOS = {
  'interfaz-creada': 'Interfaz creada.',
  'interfaz-guardada': 'Interfaz guardada.',
  'interfaz-sin-cambios': 'No había nada que cambiar: no se ha guardado nada.',
  'interfaz-baja': 'Interfaz dada de baja. Sigue en el historial y se puede restaurar.',
  'interfaz-restaurada': 'Interfaz restaurada.',
  'plataforma-creada': 'Plataforma creada.',
  'plataforma-guardada': 'Plataforma guardada.',
  'plataforma-sin-cambios': 'No había nada que cambiar: no se ha guardado nada.',
  'plataforma-baja': 'Plataforma dada de baja. Sigue en el historial y se puede restaurar.',
  'plataforma-restaurada': 'Plataforma restaurada.',
  'pieza-creada': 'Pieza creada.',
  'pieza-guardada': 'Pieza guardada.',
  'pieza-sin-cambios': 'No había nada que cambiar: no se ha guardado nada.',
  'pieza-baja': 'Pieza dada de baja. Sigue en el historial y se puede restaurar.',
  'pieza-restaurada': 'Pieza restaurada.',
  'cota-creada': 'Cota creada.',
  'cota-guardada': 'Cota guardada.',
  'cota-pendiente': 'Cota marcada sin dato. La razón queda en su nota.',
} as const;
export type CodigoAviso = keyof typeof AVISOS;
export const esAviso = (c: string): c is CodigoAviso => Object.hasOwn(AVISOS, c);

export interface AvisoVisible {
  readonly codigo: CodigoAviso;
  readonly texto: string;
  /** La búsqueda no pudo actualizarse en el momento: se reintenta sola en la siguiente escritura. */
  readonly indicePendiente: boolean;
  /** Versión que dejó el cambio: con ella la ficha lee de la auditoría QUÉ cambió. Entero validado, nunca texto libre. */
  readonly version: number | null;
  /** Cota afectada (cuando el aviso se enseña en la ficha de su sujeto o en una lista). */
  readonly cota: number | null;
}
const entero = (v: string | null): number | null => (v !== null && /^\d{1,9}$/.test(v) ? Number(v) : null);
/** Aviso de la URL (`?aviso=código&v=3&cota=12&indice=pendiente`), o `null` si no hay o no es de la lista. */
export function avisoDeUrl(params: URLSearchParams): AvisoVisible | null {
  const codigo = params.get('aviso') ?? '';
  if (!esAviso(codigo)) return null;
  return {
    codigo,
    texto: AVISOS[codigo],
    indicePendiente: params.get('indice') === 'pendiente',
    version: entero(params.get('v')),
    cota: entero(params.get('cota')),
  };
}
export function urlConAviso(
  ruta: string,
  codigo: CodigoAviso,
  extra: { indicePendiente?: boolean; version?: number; cota?: number | string } = {},
): string {
  const p = new URLSearchParams({ aviso: codigo });
  if (extra.version !== undefined) p.set('v', String(extra.version));
  if (extra.cota !== undefined) p.set('cota', String(extra.cota));
  if (extra.indicePendiente) p.set('indice', 'pendiente');
  return ruta.includes('?') ? `${ruta}&${p.toString()}` : `${ruta}?${p.toString()}`;
}

/** Día de hoy en UTC (AAAA-MM-DD), a partir del reloj inyectado. */
export const hoyUtc = (ahoraMs: number): string => new Date(ahoraMs).toISOString().slice(0, 10);

export const ENTIDADES_EDITABLES = ['interfaces', 'cotas', 'plataformas', 'piezas'] as const;
export type EntidadEditable = (typeof ENTIDADES_EDITABLES)[number];
export const esEditable = (e: string): e is EntidadEditable => (ENTIDADES_EDITABLES as readonly string[]).includes(e);
export const ACCIONES: Readonly<Record<EntidadEditable, readonly string[]>> = {
  interfaces: ['editar', 'baja', 'restaurar'],
  cotas: ['editar', 'pendiente'],
  plataformas: ['editar', 'baja', 'restaurar'],
  piezas: ['editar', 'baja', 'restaurar'],
};
export const rutaAccion = (entidad: EntidadEditable, id: string | number, accion: string): string =>
  `/trastienda/${entidad}/${encodeURIComponent(String(id))}/${accion}`;
export const rutaNueva = (entidad: EntidadEditable, query?: Record<string, string>): string =>
  `/trastienda/${entidad}/nueva${query ? `?${new URLSearchParams(query).toString()}` : ''}`;
/** Tipos de sujeto cuyas cotas se editan en T3a (el resto, en T4). */
export const sujetoEditable = (tipo: string): boolean => tipo === 'interface' || tipo === 'platform';

// --- Valores iniciales de los formularios de edición (de la base al texto de los campos) -----------------------------------------

const t = (v: string | number | null | undefined): string => (v === null || v === undefined ? '' : String(v));
/** Los decimales se enseñan con coma (es-ES); el servidor admite coma y punto. */
const dec = (v: number | null): string => (v === null ? '' : String(v).replace('.', ','));

export function valoresDeInterfaz(f: {
  name: string;
  kind: string | null;
  description: string | null;
  status: string;
  source_url: string | null;
  source_checked_on: string | null;
  confidence: string | null;
  notes: string | null;
}): Record<string, string> {
  return {
    name: f.name,
    kind: t(f.kind),
    description: t(f.description),
    status: f.status,
    source_url: t(f.source_url),
    source_checked_on: t(f.source_checked_on),
    confidence: t(f.confidence),
    notes: t(f.notes),
  };
}
/** Lista guardada como JSON → un elemento por línea (lo que edita el formulario). */
const lineasDe = (json: string | null): string => {
  try {
    const j: unknown = JSON.parse(json ?? '[]');
    return Array.isArray(j) ? j.filter((x): x is string => typeof x === 'string').join('\n') : '';
  } catch {
    return '';
  }
};
export function valoresDePlataforma(f: {
  name: string;
  family_id: string;
  mechanisms: string;
  variants: string;
  magazine_well_interface_id: string | null;
  status: string;
  source_url: string | null;
  source_checked_on: string | null;
  confidence: string | null;
  notes: string | null;
}): Record<string, string> {
  return {
    name: f.name,
    family_id: f.family_id,
    mechanisms: lineasDe(f.mechanisms),
    variants: lineasDe(f.variants),
    magazine_well_interface_id: t(f.magazine_well_interface_id),
    status: f.status,
    source_url: t(f.source_url),
    source_checked_on: t(f.source_checked_on),
    confidence: t(f.confidence),
    notes: t(f.notes),
  };
}
export function valoresDePieza(f: {
  name: string;
  display_name: string | null;
  kind: string;
  brand_id: string | null;
  part_family_id: string | null;
  notes: string | null;
}): Record<string, string> {
  return {
    name: f.name,
    display_name: t(f.display_name),
    kind: f.kind,
    brand_id: t(f.brand_id),
    part_family_id: t(f.part_family_id),
    notes: t(f.notes),
  };
}
export function valoresDeCota(f: {
  value: number | null;
  value_min: number | null;
  value_max: number | null;
  unit: string;
  status: string;
  sources: string;
  confidence: string | null;
  checked_on: string | null;
  note: string | null;
}): Record<string, string> {
  let fuentes: string[] = [];
  try {
    const j: unknown = JSON.parse(f.sources);
    if (Array.isArray(j)) fuentes = j.filter((x): x is string => typeof x === 'string');
  } catch {
    // Una fuente ilegible se enseña vacía: el formulario obliga a escribirla de nuevo, nunca se inventa.
  }
  return {
    value: dec(f.value),
    value_min: dec(f.value_min),
    value_max: dec(f.value_max),
    unit: f.unit,
    // Una cota sin dato se edita para completarla: la persona elige «citada» o «verificada» (no se propone la más fuerte).
    status: f.status === 'pending' ? 'cited' : f.status,
    sources: fuentes.join('\n'),
    confidence: t(f.confidence),
    checked_on: t(f.checked_on),
    // El motivo de «sin dato» no se arrastra junto a un valor nuevo: queda en el historial.
    note: f.status === 'pending' ? '' : t(f.note),
  };
}
