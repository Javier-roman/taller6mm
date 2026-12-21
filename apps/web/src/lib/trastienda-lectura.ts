// Piezas puras de la lectura de la Trastienda (T2), sin E/S y sin `#entorno`: autorización, etiquetas en es-ES, formato honesto y
// enlaces. Las prueba trastienda-lectura.test.ts. Las consultas están en @taller6mm/db/trastienda.
import type { UsuarioSesion } from '@taller6mm/auth';
import type { ConsultaLista, Db, Entidad, OpcionesFiltros } from '@taller6mm/db/trastienda';
import { ORDENES, opcionesFiltros, TAM_DEFECTO, TIPOS_RELACION } from '@taller6mm/db/trastienda';
import { leerListado } from '@taller6mm/db/trastienda-parametros';

/**
 * Autorización explícita de las rutas de lectura: staff y admin. El middleware ya exige sesión, pero cada página y cada API lo
 * comprueba otra vez aquí (defensa en profundidad: si un día el middleware cambia, ninguna ruta queda abierta por descuido).
 * Sin sesión o con un rol desconocido: la misma 404 uniforme del resto de la Trastienda, sin decir qué falta.
 */
export const noEncontrada = (): Response =>
  new Response('No encontrado', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });

/** Las páginas de lectura solo contestan a GET y HEAD: con otro método (POST con CSRF válido) se saltarían el freno de lectura. */
export function metodoNoPermitido(request: Request): Response | null {
  return request.method === 'GET' || request.method === 'HEAD'
    ? null
    : new Response('Método no permitido', {
        status: 405,
        headers: { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' },
      });
}

let cacheOpciones: { hasta: number; valor: OpcionesFiltros } | null = null;
/** Opciones de los desplegables con caché corta en memoria: evita seis consultas por cada carga de lista (coste por petición, D1). */
/** Las escrituras de T3 la invalidan: una interfaz nueva (o un tipo nuevo) tiene que salir ya en los desplegables de filtro. */
export const invalidarOpciones = (): void => {
  cacheOpciones = null;
};
export async function opcionesConCache(db: Db, ahoraMs: number): Promise<OpcionesFiltros> {
  if (cacheOpciones && cacheOpciones.hasta > ahoraMs) return cacheOpciones.valor;
  const valor = await opcionesFiltros(db);
  cacheOpciones = { hasta: ahoraMs + 60_000, valor };
  return valor;
}

export function exigirLectura(locals: { usuario?: UsuarioSesion | undefined }): UsuarioSesion | Response {
  const u = locals.usuario;
  if (u && (u.rol === 'staff' || u.rol === 'admin')) return u;
  return noEncontrada();
}

/** Qué se puede hacer en cada sección: un único rótulo, el mismo patrón en todas (informe de UX, I12). */
export type Edicion = 'completa' | 'solo-cotas' | 'ninguna';
export interface InfoEntidad {
  readonly ruta: string;
  readonly plural: string;
  readonly singular: string;
  readonly descripcion: string;
  readonly edicion: Edicion;
  /** Qué falta para poder editarla (solo si no es completa). */
  readonly cuando?: string;
}
/** El rótulo que va bajo el título de cada lista y ficha. */
export function rotuloEdicion(info: InfoEntidad, singular = false): string {
  if (info.edicion === 'completa')
    return singular ? 'Puedes editar este registro.' : 'Puedes editar y añadir registros.';
  if (info.edicion === 'solo-cotas')
    return `Solo lectura: puedes añadir y corregir sus cotas; el resto se edita en ${info.cuando}.`;
  return `Solo lectura: se podrá editar en ${info.cuando}.`;
}
export const ENTIDADES_INFO: Readonly<Record<Entidad, InfoEntidad>> = {
  plataformas: {
    ruta: 'plataformas',
    plural: 'Plataformas',
    singular: 'Plataforma',
    descripcion: 'Bases comunes de réplica (M4A1, AK-74…) con las interfaces que exponen.',
    edicion: 'completa',
  },
  replicas: {
    ruta: 'replicas',
    plural: 'Réplicas',
    singular: 'Réplica',
    descripcion: 'Modelos concretos de un fabricante, con su nivel de fidelidad y la procedencia de sus modelos.',
    edicion: 'ninguna',
    cuando: 'T4',
  },
  piezas: {
    ruta: 'piezas',
    plural: 'Piezas',
    singular: 'Pieza',
    descripcion: 'Piezas y accesorios, con su nivel de fidelidad y el estado de publicación de sus modelos.',
    edicion: 'completa',
  },
  interfaces: {
    ruta: 'interfaces',
    plural: 'Interfaces',
    singular: 'Interfaz',
    descripcion: 'Estándares de montaje (raíles, roscas, cargadores) y de dónde sale cada medida.',
    edicion: 'completa',
  },
  relaciones: {
    ruta: 'relaciones',
    plural: 'Relaciones',
    singular: 'Relación',
    descripcion: 'Qué ofrece, requiere o admite cada plataforma, familia y pieza: la base de la compatibilidad.',
    edicion: 'ninguna',
    cuando: 'una próxima versión',
  },
  cotas: {
    ruta: 'cotas',
    plural: 'Cotas',
    singular: 'Cota',
    descripcion: 'Medidas con su fuente, confianza y fecha de comprobación. Lo desconocido consta como «sin dato».',
    edicion: 'completa',
  },
};
export const rutaLista = (e: Entidad): string => `/trastienda/${ENTIDADES_INFO[e].ruta}`;
export const rutaFicha = (e: Entidad, id: string | number): string =>
  `${rutaLista(e)}/${encodeURIComponent(String(id))}`;

/** Ruta de la ficha de un sujeto de cota o de un extremo de relación; `null` si esa entidad no tiene ficha (familias). */
export function rutaDeSujeto(tipo: string, id: string): string | null {
  switch (tipo) {
    case 'platform':
      return rutaFicha('plataformas', id);
    case 'replica':
      return rutaFicha('replicas', id);
    case 'part':
      return rutaFicha('piezas', id);
    case 'interface':
      return rutaFicha('interfaces', id);
    default:
      return null;
  }
}

type Tono = 'neutro' | 'laton' | 'ok' | 'aviso' | 'error' | 'desconocido';
export interface Etiqueta {
  readonly texto: string;
  readonly tono: Tono;
}
const tabla =
  (mapa: Readonly<Record<string, Etiqueta>>, vacio: Etiqueta) =>
  (valor: string | null | undefined): Etiqueta =>
    (valor != null ? mapa[valor] : undefined) ?? (valor ? { texto: valor, tono: 'desconocido' } : vacio);

/** Estado de la FUENTE de un registro (no confundir con la publicación, que es de sus modelos). */
export const etiquetaVerificacion = tabla(
  {
    // Una sola escala, con los mismos nombres en interfaces, plataformas y cotas.
    verified: { texto: 'Verificada', tono: 'ok' },
    cited: { texto: 'Citada', tono: 'neutro' },
    pending: { texto: 'Pendiente', tono: 'desconocido' },
    proposed: { texto: 'Propuesta', tono: 'aviso' },
  },
  { texto: 'Sin dato', tono: 'desconocido' },
);
export const etiquetaPublicacion = tabla(
  {
    publico: { texto: 'Pública', tono: 'ok' },
    preview: { texto: 'Visible en pruebas', tono: 'neutro' },
    interno: { texto: 'Sin publicar', tono: 'neutro' },
  },
  { texto: 'Sin modelo', tono: 'desconocido' },
);
export const etiquetaLicencia = tabla(
  {
    own: { texto: 'Propia', tono: 'ok' },
    ceded: { texto: 'Cedida', tono: 'ok' },
    cc0: { texto: 'CC0', tono: 'neutro' },
    'cc-by': { texto: 'CC BY', tono: 'neutro' },
    'third-party-reference': { texto: 'Referencia de terceros', tono: 'error' },
  },
  { texto: 'Sin licencia', tono: 'desconocido' },
);
export const etiquetaConfianza = tabla(
  {
    high: { texto: 'Alta', tono: 'ok' },
    medium: { texto: 'Media', tono: 'neutro' },
    low: { texto: 'Baja', tono: 'aviso' },
  },
  { texto: 'Sin dato', tono: 'desconocido' },
);
const textos =
  (mapa: Readonly<Record<string, string>>) =>
  (valor: string | null | undefined): string =>
    (valor != null ? mapa[valor] : undefined) ?? valor ?? '—';
export const textoTipoPieza = textos({ part: 'Pieza', accessory: 'Accesorio', consumable: 'Consumible' });
export const textoRol = textos({ offers: 'Ofrece', requires: 'Requiere', unspecified: 'Sin especificar' });
export const textoSujeto = textos({
  interface: 'Interfaz',
  platform: 'Plataforma',
  part_family: 'Familia de piezas',
  platform_family: 'Familia de plataformas',
  part: 'Pieza',
  replica: 'Réplica',
});
export const textoTipoRelacion = textos({
  'plataforma-interfaz': 'Plataforma → interfaz',
  'pieza-interfaz': 'Pieza → interfaz',
  'familia-interfaz': 'Familia de piezas → interfaz',
  'familia-plataformas': 'Familia de piezas → familia de plataformas',
});
/** Nombre de cada nivel de fidelidad (docs/05 §2): el código nunca va solo. */
export const NOMBRE_NIVEL: Readonly<Record<string, string>> = {
  T0: 'T0 · Ilustrativa',
  T1: 'T1 · Foto licenciada',
  T2: 'T2 · Modelo fiel',
  T3: 'T3 · Escaneado y verificado',
};
export const textoUnidad = (u: string): string => (u === 'mm' ? 'mm' : u === 'count' ? 'unidades' : u);

/** Nombres de las claves de orden, para los encabezados y el desplegable. */
export const TEXTO_ORDEN: Readonly<Record<string, string>> = {
  nombre: 'Nombre',
  id: 'Identificador',
  familia: 'Familia',
  verificacion: 'Fuente',
  replicas: 'Réplicas',
  marca: 'Marca',
  plataforma: 'Plataforma',
  nivel: 'Nivel',
  publicacion: 'Publicación',
  tipo: 'Tipo',
  usos: 'Usos',
  origen: 'Origen',
  destino: 'Destino',
  clave: 'Medida',
  sujeto: 'De',
  estado: 'Estado',
  fecha: 'Comprobada',
};

/** URL de una lista con los valores actuales y los cambios pedidos (`null` borra). Solo escribe lo que difiere del valor por defecto. */
export function urlLista(
  entidad: Entidad,
  c: ConsultaLista,
  cambios: Readonly<Record<string, string | number | null>> = {},
): string {
  const p = new URLSearchParams();
  const actual: Record<string, string | number | null> = {
    q: c.q || null,
    orden: c.orden === ORDENES[entidad][0] ? null : c.orden,
    dir: c.descendente ? 'desc' : null,
    pagina: c.pagina > 1 ? c.pagina : null,
    tam: c.tam === TAM_DEFECTO ? null : c.tam,
    ...c.filtros,
    ...cambios,
  };
  // Cambiar un filtro, el texto, el orden o el tamaño vuelve a la página 1 (salvo que se pida la página explícitamente).
  if (!('pagina' in cambios) && Object.keys(cambios).length > 0) actual['pagina'] = null;
  for (const [k, v] of Object.entries(actual)) if (v !== null && v !== '') p.set(k, String(v));
  const qs = p.toString();
  return qs ? `${rutaLista(entidad)}?${qs}` : rutaLista(entidad);
}

// --- Volver a donde estabas (filtros, orden y página de la lista; o el sujeto de una cota) ------------------------------------

/**
 * Contexto de retorno de una ficha o un formulario. `desde` es SOLO la query de una lista (`pagina=2&verificacion=pending`), nunca
 * una ruta ni una URL: se vuelve a leer con las mismas reglas que la lista (`leerListado`) y se reconstruye con `urlLista`, así que
 * lo único que puede producir es una lista interna de la Trastienda (sin redirección abierta). `deSujeto` pide volver a la ficha
 * del sujeto de una cota (que se deduce de la base, nunca de la URL).
 */
export interface Retorno {
  readonly desde: string;
  readonly deSujeto: boolean;
}
export const SIN_RETORNO: Retorno = { desde: '', deSujeto: false };
export function leerRetorno(entidad: Entidad, params: URLSearchParams): Retorno {
  const crudo = params.get('desde') ?? '';
  const deSujeto = params.get('de') === 'sujeto';
  if (crudo === '' || crudo.length > 300) return { desde: '', deSujeto };
  const { consulta } = leerListado(entidad, new URLSearchParams(crudo));
  return { desde: urlLista(entidad, consulta).split('?')[1] ?? '', deSujeto };
}
/** `?desde=…&de=sujeto` (o vacío) para añadir a un enlace o a la acción de un formulario. */
export function queryRetorno(r: Retorno): string {
  const p = new URLSearchParams();
  if (r.desde) p.set('desde', r.desde);
  if (r.deSujeto) p.set('de', 'sujeto');
  const q = p.toString();
  return q ? `?${q}` : '';
}
/** Añade el retorno a una ruta (con o sin query propia). */
export function conRetorno(ruta: string, r: Retorno): string {
  const q = queryRetorno(r);
  if (!q) return ruta;
  return ruta.includes('?') ? `${ruta}&${q.slice(1)}` : `${ruta}${q}`;
}
/** La lista a la que volver, con sus filtros, orden y página. */
export const hrefLista = (entidad: Entidad, r: Retorno): string =>
  r.desde ? `${rutaLista(entidad)}?${r.desde}` : rutaLista(entidad);

// --- Fechas para quien administra ------------------------------------------------------------------------------------------------

/** Un instante en la hora de España (la de quien lo lee) y su UTC exacto, para el atributo `title`. */
export function horaLocal(iso: string): { texto: string; utc: string } {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return { texto: iso, utc: iso };
  return {
    // Un solo formato de fecha en toda la Trastienda: dd/mm/aaaa (con hora, hh:mm).
    texto: new Intl.DateTimeFormat('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Madrid',
    })
      .format(new Date(ms))
      .replace(',', ''),
    utc: new Date(ms).toISOString(),
  };
}
/** Fecha de calendario `AAAA-MM-DD` como `DD/MM/AAAA` (sin zona: es un día, no un instante). */
export const fechaCorta = (dia: string | null | undefined): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : (dia ?? '');
};

/** URL https utilizable como enlace; cualquier otra cosa (javascript:, data:, http…) se enseña como texto, nunca como `href`. */
export function enlaceSeguro(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

/** Fecha ISO (de día o de instante) en es-ES y UTC; lo que no sea una fecha válida se devuelve tal cual (como texto, escapado después). */
export function fechaLegible(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  if (iso.length <= 10) return fechaCorta(iso);
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  })
    .format(new Date(ms))
    .replace(',', '');
}

/** Contenido JSON de una columna (mecanismos, variantes, parámetros) como pares clave/valor legibles; si no es JSON, el texto tal cual. */
export function jsonLegible(texto: string | null | undefined): { clave: string; valor: string }[] | string | null {
  if (!texto) return null;
  try {
    const v: unknown = JSON.parse(texto);
    if (Array.isArray(v)) return v.length === 0 ? null : v.map((x, i) => ({ clave: String(i + 1), valor: aTexto(x) }));
    if (v !== null && typeof v === 'object') {
      const pares = Object.entries(v).map(([clave, valor]) => ({ clave, valor: aTexto(valor) }));
      return pares.length === 0 ? null : pares;
    }
    return aTexto(v);
  } catch {
    return texto.length > 500 ? `${texto.slice(0, 500)}…` : texto;
  }
}
const aTexto = (v: unknown): string => {
  const t = typeof v === 'string' ? v : JSON.stringify(v);
  return t.length > 300 ? `${t.slice(0, 300)}…` : t;
};

export interface DefinicionFiltro {
  readonly nombre: string;
  readonly etiqueta: string;
  readonly opciones: readonly { valor: string; texto: string }[];
}
const deLista = (lista: readonly { id: string; nombre: string }[]) =>
  lista.map((o) => ({ valor: o.id, texto: o.nombre }));
const deMapa = (valores: readonly string[], texto: (v: string) => string) =>
  valores.map((v) => ({ valor: v, texto: texto(v) }));
const SI_NO = [
  { valor: 'si', texto: 'Solo datos de ejemplo' },
  { valor: 'no', texto: 'Sin datos de ejemplo' },
];
const NIVELES_OPC = (['T0', 'T1', 'T2', 'T3'] as const).map((n) => ({ valor: n, texto: NOMBRE_NIVEL[n] ?? n }));
const PUBLICACION_OPC = [
  { valor: 'publico', texto: 'Pública' },
  { valor: 'preview', texto: 'Visible en pruebas' },
  { valor: 'interno', texto: 'Sin publicar' },
  { valor: 'sin-modelo', texto: 'Sin modelo' },
];
const FUENTE_OPC = [
  { valor: 'verified', texto: 'Verificada' },
  { valor: 'pending', texto: 'Pendiente' },
  { valor: 'proposed', texto: 'Propuesta' },
];

/** Desplegables de filtro de cada lista, con las opciones que ofrece la base. */
export function definicionesFiltros(entidad: Entidad, o: OpcionesFiltros): DefinicionFiltro[] {
  switch (entidad) {
    case 'plataformas':
      return [
        { nombre: 'familia', etiqueta: 'Familia', opciones: deLista(o.familiasPlataforma) },
        { nombre: 'verificacion', etiqueta: 'Estado de la fuente', opciones: FUENTE_OPC },
        {
          nombre: 'baja',
          etiqueta: 'Dadas de baja',
          opciones: [
            { valor: 'si', texto: 'Solo las dadas de baja' },
            { valor: 'no', texto: 'Sin las dadas de baja' },
          ],
        },
        { nombre: 'demo', etiqueta: 'Datos de ejemplo', opciones: SI_NO },
      ];
    case 'replicas':
      return [
        { nombre: 'plataforma', etiqueta: 'Plataforma', opciones: deLista(o.plataformas) },
        { nombre: 'marca', etiqueta: 'Marca', opciones: deLista(o.marcas) },
        { nombre: 'nivel', etiqueta: 'Nivel de fidelidad', opciones: NIVELES_OPC },
        { nombre: 'publicacion', etiqueta: 'Publicación', opciones: PUBLICACION_OPC },
        { nombre: 'demo', etiqueta: 'Datos de ejemplo', opciones: SI_NO },
      ];
    case 'piezas':
      return [
        { nombre: 'familia', etiqueta: 'Familia', opciones: deLista(o.familiasPieza) },
        { nombre: 'tipo', etiqueta: 'Tipo', opciones: deMapa(['part', 'accessory', 'consumable'], textoTipoPieza) },
        { nombre: 'marca', etiqueta: 'Marca', opciones: deLista(o.marcas) },
        { nombre: 'nivel', etiqueta: 'Nivel de fidelidad', opciones: NIVELES_OPC },
        { nombre: 'publicacion', etiqueta: 'Publicación', opciones: PUBLICACION_OPC },
        {
          nombre: 'baja',
          etiqueta: 'Dadas de baja',
          opciones: [
            { valor: 'si', texto: 'Solo las dadas de baja' },
            { valor: 'no', texto: 'Sin las dadas de baja' },
          ],
        },
        { nombre: 'demo', etiqueta: 'Datos de ejemplo', opciones: SI_NO },
      ];
    case 'interfaces':
      return [
        { nombre: 'tipo', etiqueta: 'Tipo', opciones: o.tiposInterfaz.map((t) => ({ valor: t, texto: t })) },
        { nombre: 'verificacion', etiqueta: 'Estado de la fuente', opciones: FUENTE_OPC },
        {
          nombre: 'baja',
          etiqueta: 'Dadas de baja',
          opciones: [
            { valor: 'si', texto: 'Solo las dadas de baja' },
            { valor: 'no', texto: 'Sin las dadas de baja' },
          ],
        },
        { nombre: 'demo', etiqueta: 'Datos de ejemplo', opciones: SI_NO },
      ];
    case 'relaciones':
      return [
        { nombre: 'tipo', etiqueta: 'Tipo de relación', opciones: deMapa(TIPOS_RELACION, textoTipoRelacion) },
        { nombre: 'interfaz', etiqueta: 'Interfaz', opciones: deLista(o.interfaces) },
        { nombre: 'plataforma', etiqueta: 'Plataforma', opciones: deLista(o.plataformas) },
      ];
    case 'cotas':
      return [
        {
          nombre: 'sujeto',
          etiqueta: 'Medida de',
          opciones: deMapa(['interface', 'platform', 'part_family', 'part', 'replica'], textoSujeto),
        },
        {
          nombre: 'verificacion',
          etiqueta: 'Estado',
          opciones: [
            { valor: 'verified', texto: 'Verificada' },
            { valor: 'cited', texto: 'Citada' },
            { valor: 'pending', texto: 'Pendiente (sin dato)' },
          ],
        },
        {
          nombre: 'confianza',
          etiqueta: 'Confianza',
          opciones: [
            { valor: 'high', texto: 'Alta' },
            { valor: 'medium', texto: 'Media' },
            { valor: 'low', texto: 'Baja' },
            { valor: 'sin', texto: 'Sin dato' },
          ],
        },
        { nombre: 'demo', etiqueta: 'Datos de ejemplo', opciones: SI_NO },
      ];
  }
}
