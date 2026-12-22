// Acciones de ESCRITURA de la Trastienda (T3a): el cableado entre el formulario HTML, la autorización, el límite de ritmo, la
// validación Zod y el servicio de `@taller6mm/db`. Cada acción devuelve una de tres cosas: redirigir (patrón PRG: tras guardar, 303 a
// la ficha con un aviso de lista cerrada), una respuesta directa (404 uniforme, 429, 503) o el formulario otra vez con sus errores.
// El middleware ya comprobó origen y CSRF y leyó el cuerpo con tope de tamaño; aquí nunca se vuelve a leer `request.body`.
import { hmacHex, sentenciaAuditoriaSi } from '@taller6mm/auth';
import { cambioDeVersion, medidaExiste } from '@taller6mm/db/trastienda';
import {
  bajaInterfaz,
  crearCota,
  crearInterfaz,
  type Escritor,
  editarCota,
  editarInterfaz,
  leerCotaEdicion,
  leerInterfazEdicion,
  marcarCotaPendiente,
  type Resultado,
  restaurarInterfaz,
} from '@taller6mm/db/trastienda-edicion';
import {
  bajaPieza,
  bajaPlataforma,
  crearPieza,
  crearPlataforma,
  editarPieza,
  editarPlataforma,
  leerPiezaEdicion,
  leerPlataformaEdicion,
  restaurarPieza,
  restaurarPlataforma,
} from '@taller6mm/db/trastienda-edicion-catalogo';
import {
  CAMPOS_COTA,
  CAMPOS_INTERFAZ,
  CAMPOS_PIEZA,
  CAMPOS_PLATAFORMA,
  type Errores,
  leerCampos,
  leerVersion,
  MEDIDA_NUEVA,
  rechazoDeCampos,
  type Validado,
  validarCotaAlta,
  validarCotaEdicion,
  validarInterfaz,
  validarInterfazAlta,
  validarMotivoPendiente,
  validarPieza,
  validarPiezaAlta,
  validarPlataforma,
  validarPlataformaAlta,
} from '@taller6mm/db/trastienda-validacion';
import type { APIContext } from 'astro';
import { entorno } from '#entorno';
import { limiteEnMemoria } from './ritmo';
import { secretoValido } from './trastienda';
import {
  type EntidadCambio,
  etiquetaDeCampo,
  type FilaConflicto,
  type Nombres,
  resolverConflicto,
  valoresDeInstantanea,
} from './trastienda-cambios';
import {
  type CodigoAviso,
  exigirEscritura,
  hoyUtc,
  urlConAviso,
  valoresDeCota,
  valoresDeInterfaz,
  valoresDePieza,
  valoresDePlataforma,
} from './trastienda-escritura';
import { nombresDeCampos } from './trastienda-formularios';
import { contextoDe } from './trastienda-glue';
import {
  conRetorno,
  invalidarOpciones,
  leerRetorno,
  type Retorno,
  rutaDeSujeto,
  rutaFicha,
} from './trastienda-lectura';

export interface AvisoFormulario {
  readonly tipo: 'error' | 'aviso';
  readonly titulo: string;
  readonly texto?: string;
  /** Es un choque de versiones: la pantalla enseña la diferencia y deja guardar tu cambio sobre la versión actual. */
  readonly conflicto?: boolean;
  readonly diferencias?: DiferenciasConflicto;
  /** Enlace al registro que ya existe (duplicado). */
  readonly enlace?: { readonly href: string; readonly texto: string };
}
export interface DiferenciasConflicto {
  readonly filas: FilaConflicto[];
  /** Campos (en español) que cambió la otra persona y tú no tocaste: se han puesto con su valor. */
  readonly deLaOtraPersona: string[];
  /** No se pudo reconstruir lo que tenías delante (dato sin historial): se respeta lo tuyo y se enseña cada diferencia. */
  readonly sinBase: boolean;
}
export type ListaEditable = 'interfaces' | 'cotas' | 'plataformas' | 'piezas';
export type ResultadoAccion =
  | { tipo: 'redirigir'; destino: string }
  | { tipo: 'respuesta'; respuesta: Response }
  | {
      tipo: 'formulario';
      estado: number;
      errores: Errores;
      resumen: string[];
      valores: Readonly<Record<string, string>>;
      version: number | null;
      aviso?: AvisoFormulario;
    };

const texto = (cuerpo: string, estado: number, extra: Record<string, string> = {}) =>
  new Response(cuerpo, { status: estado, headers: { 'content-type': 'text/plain; charset=utf-8', ...extra } });

interface OpcionesAccion<T> {
  /** Campos del formulario (sin `csrf` ni `version`). */
  readonly campos: readonly string[];
  readonly conVersion: boolean;
  readonly validar: (valores: Readonly<Record<string, string>>, hoy: string) => Validado<T>;
  readonly ejecutar: (e: Escritor, datos: T, version: number) => Promise<Resultado>;
  /** Lista a la que se vuelve con los filtros que había (`?desde=`). */
  readonly lista: ListaEditable;
  /** Dónde se vuelve (y con qué aviso) si todo fue bien. */
  readonly destino: (
    r: Extract<Resultado, { ok: true }>,
    retorno: Retorno,
    e: Escritor,
  ) => Promise<{ ruta: string; aviso: CodigoAviso; cota?: number | string }>;
  /** Ante un choque de versiones: lo guardado ahora, para enseñar la diferencia y reaplicar. Sin él, solo el aviso. */
  /** Ante un `en-uso`: a dónde ir para ver (y quitar) lo que bloquea. */
  readonly enlaceUso?: (bloqueos: Readonly<Record<string, number>>) => { href: string; texto: string } | undefined;
  readonly conflicto?: (
    e: Escritor,
    valores: Readonly<Record<string, string>>,
    versionMia: number,
  ) => Promise<{ valores: Record<string, string>; version: number; info: DiferenciasConflicto } | null>;
}

const TEXTO_EXISTENTE: Readonly<Record<ListaEditable, string>> = {
  interfaces: 'Abrir la interfaz que ya existe',
  cotas: 'Abrir la cota que ya existe',
  plataformas: 'Abrir la plataforma que ya existe',
  piezas: 'Abrir la pieza que ya existe',
};
const FALLO_GENERICO = 'No se ha podido procesar el formulario. Recarga la página e inténtalo de nuevo.';

/**
 * Traduce un fallo del servicio a lo que ve la persona: campo, aviso o 404. Sin detalles internos (solo textos del servicio, que son
 * nuestros). 409 SOLO para el choque de versiones; cualquier error de validación o de estado es 422, ligado a su campo si lo tiene.
 */
function deFallo(
  f: Extract<Resultado, { ok: false }>,
  valores: Readonly<Record<string, string>>,
  version: number | null,
  lista: ListaEditable,
  enlaceUso?: { readonly href: string; readonly texto: string },
): ResultadoAccion {
  const base = { tipo: 'formulario' as const, valores, version, errores: {} as Errores, resumen: [] as string[] };
  switch (f.motivo) {
    case 'no-existe':
      return { tipo: 'respuesta', respuesta: texto('No encontrado', 404) };
    case 'duplicada':
      return {
        ...base,
        estado: 422,
        errores: { [f.campo ?? (lista === 'cotas' ? 'key' : 'id')]: f.mensaje },
        resumen: [f.mensaje],
        ...(f.existente
          ? {
              aviso: {
                tipo: 'error' as const,
                titulo: 'Ya existe',
                texto: f.mensaje,
                enlace: {
                  href: rutaFicha(lista, f.existente),
                  texto: TEXTO_EXISTENTE[lista],
                },
              },
            }
          : {}),
      };
    case 'sujeto':
      return { ...base, estado: 422, errores: { subject: f.mensaje }, resumen: [f.mensaje] };
    case 'campo':
      return { ...base, estado: 422, errores: { [f.campo ?? '_']: f.mensaje }, resumen: [f.mensaje] };
    case 'conflicto':
      return {
        ...base,
        estado: 409,
        aviso: { tipo: 'error', titulo: 'Otra persona ha cambiado este registro', texto: f.mensaje, conflicto: true },
      };
    case 'en-uso':
      return {
        ...base,
        estado: 422,
        aviso: {
          tipo: 'error',
          titulo: 'No se puede dar de baja',
          texto: f.mensaje,
          ...(enlaceUso ? { enlace: enlaceUso } : {}),
        },
      };
    default:
      return {
        ...base,
        estado: 422,
        aviso: { tipo: 'error', titulo: 'No se ha guardado', texto: f.mensaje },
      };
  }
}

const yaFrenadas = new WeakSet<Request>();

/** Límite de ritmo por CUENTA (HMAC del id: el almacén del límite no guarda nada que sirva para reconstruir la sesión). Falla CERRADO:
 * para escribir, mejor negarse que quedarse sin freno. Devuelve la respuesta de rechazo o `null` si puede seguir. */
async function comprobarFreno(
  usuarioId: string,
  secreto: string,
  ent: ReturnType<typeof entorno>,
): Promise<Response | null> {
  try {
    const limite = ent.limitadorRitmo?.('trastienda-escritura') ?? limiteEnMemoria('trastienda-escritura');
    const v = await limite.comprobar(
      `esc:${(await hmacHex(secreto, `escritura|${usuarioId}`)).slice(0, 32)}`,
      ent.reloj.ahora(),
    );
    if (!v.permitido)
      return texto('Demasiados cambios seguidos. Espera un momento y vuelve a intentarlo.', 429, {
        'retry-after': String(Math.max(1, Math.ceil(v.reintentarEn))),
      });
    return null;
  } catch (error) {
    console.error(
      'trastienda: no se pudo comprobar el límite de escritura',
      error instanceof Error ? error.name : typeof error,
    );
    return texto('Servicio no disponible. Inténtalo de nuevo en unos minutos.', 503);
  }
}

/**
 * Aplica el límite de escritura ANTES de que una página lea la base para un POST (un personal ya frenado no sigue gastando lecturas).
 * Devuelve la respuesta de rechazo o `null`. `procesar` no vuelve a contar esa petición.
 */
export async function frenarEscritura(ctx: APIContext): Promise<Response | null> {
  const usuario = exigirEscritura(ctx.locals);
  if (usuario instanceof Response) return usuario;
  const ent = entorno();
  const secreto = ent.TRASTIENDA_SECRET;
  if (!secretoValido(secreto)) return texto('No encontrado', 404);
  const freno = await comprobarFreno(usuario.id, secreto, ent);
  yaFrenadas.add(ctx.request);
  return freno;
}

async function procesar<T>(ctx: APIContext, o: OpcionesAccion<T>): Promise<ResultadoAccion> {
  const usuario = exigirEscritura(ctx.locals);
  if (usuario instanceof Response) return { tipo: 'respuesta', respuesta: usuario };
  const ent = entorno();
  const secreto = ent.TRASTIENDA_SECRET;
  if (!secretoValido(secreto)) return { tipo: 'respuesta', respuesta: texto('No encontrado', 404) };
  const ahora = ent.reloj.ahora();

  // El límite se cuenta una sola vez por petición: la página puede haberlo aplicado ya con `frenarEscritura`, antes de leer la base.
  if (!yaFrenadas.has(ctx.request)) {
    const freno = await comprobarFreno(usuario.id, secreto, ent);
    if (freno) return { tipo: 'respuesta', respuesta: freno };
  }

  const vacio = (mensaje: string, estado = 400): ResultadoAccion => ({
    tipo: 'formulario',
    estado,
    errores: { _: mensaje },
    resumen: [mensaje],
    valores: {},
    version: null,
  });
  const formulario = ctx.locals.formulario;
  if (!formulario) return vacio(FALLO_GENERICO);
  const leidos = leerCampos(formulario, o.conVersion ? [...o.campos, 'version'] : o.campos);
  if (rechazoDeCampos(leidos))
    return vacio('El formulario trae campos que no se esperan. Recarga la página e inténtalo de nuevo.');
  const { version: versionCruda, ...valores } = leidos.valores;
  const version = o.conVersion ? leerVersion(versionCruda) : 0;
  if (version === null) return vacio('Falta la versión del registro. Recarga la página e inténtalo de nuevo.');
  const mostrar = { ...valores };

  const validado = o.validar(valores, hoyUtc(ahora));
  if (!validado.ok)
    return {
      tipo: 'formulario',
      estado: 422,
      errores: validado.errores,
      resumen: validado.resumen,
      valores: mostrar,
      version: o.conVersion ? version : null,
    };

  const contexto = contextoDe(ctx);
  const escritor: Escritor = {
    core: ent.CORE,
    busqueda: ent.BUSQUEDA,
    ahora: () => ent.reloj.ahora(),
    actorId: usuario.id,
    auditar: (entrada) => sentenciaAuditoriaSi(ent.CORE, entrada, contexto, secreto, ent.reloj.ahora()),
  };
  let r: Resultado;
  try {
    r = await o.ejecutar(escritor, validado.valor, version);
  } catch (error) {
    // Nada interno a la pantalla: solo el tipo del error al log (el SQL y los valores no se registran).
    console.error('trastienda: fallo al guardar', error instanceof Error ? error.name : typeof error);
    return {
      tipo: 'respuesta',
      respuesta: texto('No se ha podido guardar. No se ha cambiado nada; inténtalo de nuevo.', 500),
    };
  }
  if (!r.ok) {
    if (r.motivo === 'conflicto' && o.conflicto && version !== null) {
      // Se enseña la diferencia y se repinta el formulario con tu cambio sobre la versión ACTUAL; guardar sigue siendo cosa de la persona.
      try {
        const c = await o.conflicto(escritor, mostrar, version);
        if (c)
          return {
            tipo: 'formulario',
            estado: 409,
            errores: {},
            resumen: [],
            valores: c.valores,
            version: c.version,
            aviso: {
              tipo: 'error',
              titulo: 'Otra persona ha cambiado este registro',
              texto: 'No se ha guardado nada.',
              conflicto: true,
              diferencias: c.info,
            },
          };
      } catch (error) {
        console.error(
          'trastienda: no se pudo preparar el conflicto',
          error instanceof Error ? error.name : typeof error,
        );
      }
    }
    return deFallo(r, mostrar, o.conVersion ? version : null, o.lista, o.enlaceUso?.(r.bloqueos ?? {}));
  }
  invalidarOpciones();
  const d = await o.destino(r, leerRetorno(o.lista, ctx.url.searchParams), escritor);
  return {
    tipo: 'redirigir',
    destino: urlConAviso(d.ruta, d.aviso, {
      indicePendiente: r.indicePendiente,
      version: r.version,
      ...(d.cota !== undefined ? { cota: d.cota } : {}),
    }),
  };
}

/** Lo que se tenía delante al empezar a editar: la instantánea auditada de esa versión (`null` si el dato nunca se editó). */
async function baseDe(e: Escritor, entidad: EntidadCambio, id: string, version: number) {
  const c = await cambioDeVersion(e.core, entidad, id, version);
  return valoresDeInstantanea(entidad, c?.despues_json);
}

const conflictoDe =
  (
    entidad: EntidadCambio,
    id: string,
    leer: (e: Escritor) => Promise<{ version: number; valores: Record<string, string> } | null>,
  ) =>
  async (e: Escritor, valores: Readonly<Record<string, string>>, versionMia: number) => {
    const actual = await leer(e);
    if (!actual) return null;
    const base = await baseDe(e, entidad, id, versionMia);
    const nombres: Nombres = await nombresDeCampos();
    const r = resolverConflicto(entidad, base, actual.valores, valores, nombres);
    return {
      valores: r.valores,
      version: actual.version,
      info: {
        filas: r.filas,
        deLaOtraPersona: r.deLaOtraPersona.map((c) => etiquetaDeCampo(entidad, c)),
        sinBase: base === null,
      },
    };
  };

const sinCampos = (): Validado<Record<string, never>> => ({ ok: true, valor: {} });
const CAMPOS_ALTA_INTERFAZ = ['id', ...CAMPOS_INTERFAZ] as const;
const CAMPOS_ALTA_COTA = ['subject', 'key', 'key_nueva', ...CAMPOS_COTA] as const;
const CAMPOS_EDICION_COTA = CAMPOS_COTA;

const fichaInterfaz = (id: string, ret: Retorno) => conRetorno(rutaFicha('interfaces', id), ret);

export const accionCrearInterfaz = (ctx: APIContext) =>
  procesar(ctx, {
    campos: CAMPOS_ALTA_INTERFAZ,
    conVersion: false,
    lista: 'interfaces',
    validar: validarInterfazAlta,
    ejecutar: (e, d) => crearInterfaz(e, d),
    destino: async (r, ret) => ({ ruta: fichaInterfaz(r.id, ret), aviso: 'interfaz-creada' }),
  });

export const accionEditarInterfaz = (ctx: APIContext, id: string) =>
  procesar(ctx, {
    campos: CAMPOS_INTERFAZ,
    conVersion: true,
    lista: 'interfaces',
    validar: validarInterfaz,
    ejecutar: (e, d, v) => editarInterfaz(e, id, v, d),
    destino: async (r, ret) => ({
      ruta: fichaInterfaz(id, ret),
      aviso: r.sinCambios ? 'interfaz-sin-cambios' : 'interfaz-guardada',
    }),
    conflicto: conflictoDe('interfaz', id, async (e) => {
      const f = await leerInterfazEdicion(e.core, id);
      return f ? { version: f.version, valores: valoresDeInterfaz(f) } : null;
    }),
  });

export const accionBajaInterfaz = (ctx: APIContext, id: string) =>
  procesar(ctx, {
    campos: [],
    conVersion: true,
    lista: 'interfaces',
    validar: sinCampos,
    ejecutar: (e, _d, v) => bajaInterfaz(e, id, v),
    destino: async (_r, ret) => ({ ruta: fichaInterfaz(id, ret), aviso: 'interfaz-baja' }),
  });

export const accionRestaurarInterfaz = (ctx: APIContext, id: string) =>
  procesar(ctx, {
    campos: [],
    conVersion: true,
    lista: 'interfaces',
    validar: sinCampos,
    ejecutar: (e, _d, v) => restaurarInterfaz(e, id, v),
    destino: async (_r, ret) => ({ ruta: fichaInterfaz(id, ret), aviso: 'interfaz-restaurada' }),
  });

/** Ficha del sujeto de una cota, deducida de la BASE (nunca de la URL). */
async function rutaSujetoDeCota(e: Escritor, id: number): Promise<string | null> {
  const c = await leerCotaEdicion(e.core, id);
  return c ? rutaDeSujeto(c.subject_type, c.subject_id) : null;
}
/** «Volver a donde estabas»: la ficha del sujeto si se vino de ahí; si no, la ficha de la cota (con los filtros de la lista que había). */
async function destinoCota(e: Escritor, id: number | string, ret: Retorno): Promise<string> {
  if (ret.deSujeto) {
    const s = await rutaSujetoDeCota(e, Number(id));
    if (s) return s;
  }
  return conRetorno(rutaFicha('cotas', id), ret);
}

export const accionCrearCota = (ctx: APIContext) => {
  // Lo que llegó en el desplegable «Medida» (no en «Medida nueva»): tiene que existir en el catálogo; una nueva se genera del nombre.
  let elegida = '';
  return procesar(ctx, {
    campos: CAMPOS_ALTA_COTA,
    conVersion: false,
    lista: 'cotas',
    validar: (valores, hoy) => {
      elegida = (valores['key'] ?? '').trim();
      return validarCotaAlta(valores, hoy);
    },
    ejecutar: async (e, d) => {
      if (elegida !== '' && elegida !== MEDIDA_NUEVA && !(await medidaExiste(e.core, d.key)))
        return {
          ok: false,
          motivo: 'campo',
          campo: 'key',
          mensaje: 'Esa medida no está en el catálogo: elígela de la lista o escribe una nueva.',
        };
      return crearCota(e, d);
    },
    destino: async (r, ret, e) => ({
      ruta: await destinoCota(e, r.id, ret),
      aviso: 'cota-creada',
      cota: r.id,
    }),
  });
};

export const accionEditarCota = (ctx: APIContext, id: number) =>
  procesar(ctx, {
    campos: CAMPOS_EDICION_COTA,
    conVersion: true,
    lista: 'cotas',
    validar: validarCotaEdicion,
    ejecutar: (e, d, v) => editarCota(e, id, v, d),
    destino: async (_r, ret, e) => ({ ruta: await destinoCota(e, id, ret), aviso: 'cota-guardada', cota: id }),
    conflicto: conflictoDe('cota', String(id), async (e) => {
      const f = await leerCotaEdicion(e.core, id);
      return f ? { version: f.version, valores: valoresDeCota(f) } : null;
    }),
  });

export const accionPendienteCota = (ctx: APIContext, id: number) =>
  procesar(ctx, {
    campos: ['note'],
    conVersion: true,
    lista: 'cotas',
    validar: validarMotivoPendiente,
    ejecutar: (e, d, v) => marcarCotaPendiente(e, id, v, d.note),
    destino: async (_r, ret, e) => ({ ruta: await destinoCota(e, id, ret), aviso: 'cota-pendiente', cota: id }),
  });

// --- Plataformas y piezas (T3b) -------------------------------------------------------------------------------------------------
// El mismo patrón que las interfaces: `procesar` hace autorización, ritmo, campos, Zod, escritura y PRG; aquí solo se declara qué
// servicio llama cada acción y a dónde se vuelve. La baja bloqueada lleva un enlace a lo que la bloquea (nunca una pantalla muerta).

const CAMPOS_ALTA_PLATAFORMA = ['id', ...CAMPOS_PLATAFORMA] as const;
const CAMPOS_ALTA_PIEZA = ['id', ...CAMPOS_PIEZA] as const;
const fichaDe = (entidad: 'plataformas' | 'piezas', id: string, ret: Retorno) =>
  conRetorno(rutaFicha(entidad, id), ret);

/** Enlace de una baja bloqueada: réplicas → su lista filtrada; relaciones → el listado de relaciones de ese registro; modelos → su sección. */
const enlaceBloqueoPlataforma = (id: string) => (b: Readonly<Record<string, number>>) =>
  (b['relaciones'] ?? 0) > 0
    ? { href: `/trastienda/relaciones?plataforma=${encodeURIComponent(id)}`, texto: 'Ver sus relaciones' }
    : (b['replicas'] ?? 0) > 0
      ? { href: `/trastienda/replicas?plataforma=${encodeURIComponent(id)}`, texto: 'Ver sus réplicas' }
      : undefined;
const enlaceBloqueoPieza = (id: string) => (b: Readonly<Record<string, number>>) =>
  (b['relaciones'] ?? 0) > 0
    ? { href: `/trastienda/relaciones?pieza=${encodeURIComponent(id)}`, texto: 'Ver sus relaciones' }
    : (b['poses'] ?? 0) > 0
      ? { href: `/trastienda/piezas?pose=${encodeURIComponent(id)}`, texto: 'Ver sus poses' }
      : (b['modelos'] ?? 0) > 0
        ? { href: `${rutaFicha('piezas', id)}#procedencia`, texto: 'Ver sus modelos' }
        : undefined;

export const accionCrearPlataforma = (ctx: APIContext) =>
  procesar(ctx, {
    campos: CAMPOS_ALTA_PLATAFORMA,
    conVersion: false,
    lista: 'plataformas',
    validar: validarPlataformaAlta,
    ejecutar: (e, d) => crearPlataforma(e, d),
    destino: async (r, ret) => ({ ruta: fichaDe('plataformas', r.id, ret), aviso: 'plataforma-creada' }),
  });

export const accionEditarPlataforma = (ctx: APIContext, id: string) =>
  procesar(ctx, {
    campos: CAMPOS_PLATAFORMA,
    conVersion: true,
    lista: 'plataformas',
    validar: validarPlataforma,
    ejecutar: (e, d, v) => editarPlataforma(e, id, v, d),
    destino: async (r, ret) => ({
      ruta: fichaDe('plataformas', id, ret),
      aviso: r.sinCambios ? 'plataforma-sin-cambios' : 'plataforma-guardada',
    }),
    conflicto: conflictoDe('plataforma', id, async (e) => {
      const f = await leerPlataformaEdicion(e.core, id);
      return f ? { version: f.version, valores: valoresDePlataforma(f) } : null;
    }),
  });

export const accionBajaPlataforma = (ctx: APIContext, id: string) =>
  procesar(ctx, {
    campos: [],
    conVersion: true,
    lista: 'plataformas',
    validar: sinCampos,
    ejecutar: (e, _d, v) => bajaPlataforma(e, id, v),
    destino: async (_r, ret) => ({ ruta: fichaDe('plataformas', id, ret), aviso: 'plataforma-baja' }),
    enlaceUso: enlaceBloqueoPlataforma(id),
  });

export const accionRestaurarPlataforma = (ctx: APIContext, id: string) =>
  procesar(ctx, {
    campos: [],
    conVersion: true,
    lista: 'plataformas',
    validar: sinCampos,
    ejecutar: (e, _d, v) => restaurarPlataforma(e, id, v),
    destino: async (_r, ret) => ({ ruta: fichaDe('plataformas', id, ret), aviso: 'plataforma-restaurada' }),
  });

export const accionCrearPieza = (ctx: APIContext) =>
  procesar(ctx, {
    campos: CAMPOS_ALTA_PIEZA,
    conVersion: false,
    lista: 'piezas',
    validar: validarPiezaAlta,
    ejecutar: (e, d) => crearPieza(e, d),
    destino: async (r, ret) => ({ ruta: fichaDe('piezas', r.id, ret), aviso: 'pieza-creada' }),
  });

export const accionEditarPieza = (ctx: APIContext, id: string) =>
  procesar(ctx, {
    campos: CAMPOS_PIEZA,
    conVersion: true,
    lista: 'piezas',
    validar: validarPieza,
    ejecutar: (e, d, v) => editarPieza(e, id, v, d),
    destino: async (r, ret) => ({
      ruta: fichaDe('piezas', id, ret),
      aviso: r.sinCambios ? 'pieza-sin-cambios' : 'pieza-guardada',
    }),
    conflicto: conflictoDe('pieza', id, async (e) => {
      const f = await leerPiezaEdicion(e.core, id);
      return f ? { version: f.version, valores: valoresDePieza(f) } : null;
    }),
  });

export const accionBajaPieza = (ctx: APIContext, id: string) =>
  procesar(ctx, {
    campos: [],
    conVersion: true,
    lista: 'piezas',
    validar: sinCampos,
    ejecutar: (e, _d, v) => bajaPieza(e, id, v),
    destino: async (_r, ret) => ({ ruta: fichaDe('piezas', id, ret), aviso: 'pieza-baja' }),
    enlaceUso: enlaceBloqueoPieza(id),
  });

export const accionRestaurarPieza = (ctx: APIContext, id: string) =>
  procesar(ctx, {
    campos: [],
    conVersion: true,
    lista: 'piezas',
    validar: sinCampos,
    ejecutar: (e, _d, v) => restaurarPieza(e, id, v),
    destino: async (_r, ret) => ({ ruta: fichaDe('piezas', id, ret), aviso: 'pieza-restaurada' }),
  });
