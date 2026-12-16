// Acciones de ESCRITURA de la Trastienda (T3a): el cableado entre el formulario HTML, la autorización, el límite de ritmo, la
// validación Zod y el servicio de `@taller6mm/db`. Cada acción devuelve una de tres cosas: redirigir (patrón PRG: tras guardar, 303 a
// la ficha con un aviso de lista cerrada), una respuesta directa (404 uniforme, 429, 503) o el formulario otra vez con sus errores.
// El middleware ya comprobó origen y CSRF y leyó el cuerpo con tope de tamaño; aquí nunca se vuelve a leer `request.body`.
import { hmacHex, sentenciaAuditoriaSi } from '@taller6mm/auth';
import {
  bajaInterfaz,
  crearCota,
  crearInterfaz,
  type Escritor,
  editarCota,
  editarInterfaz,
  marcarCotaPendiente,
  type Resultado,
  restaurarInterfaz,
} from '@taller6mm/db/trastienda-edicion';
import {
  CAMPOS_COTA,
  CAMPOS_INTERFAZ,
  type Errores,
  leerCampos,
  leerVersion,
  rechazoDeCampos,
  type Validado,
  validarCotaAlta,
  validarCotaEdicion,
  validarInterfaz,
  validarInterfazAlta,
  validarMotivoPendiente,
} from '@taller6mm/db/trastienda-validacion';
import type { APIContext } from 'astro';
import { entorno } from '#entorno';
import { limiteEnMemoria } from './ritmo';
import { secretoValido } from './trastienda';
import { type CodigoAviso, exigirEscritura, hoyUtc, urlConAviso } from './trastienda-escritura';
import { contextoDe } from './trastienda-glue';
import { invalidarOpciones, rutaFicha } from './trastienda-lectura';

export interface AvisoFormulario {
  readonly tipo: 'error' | 'aviso';
  readonly titulo: string;
  readonly texto?: string;
  /** Es un choque de versiones: la pantalla ofrece recargar con los datos actuales. */
  readonly conflicto?: boolean;
}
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
  /** Dónde se vuelve (y con qué aviso) si todo fue bien. */
  readonly destino: (r: Extract<Resultado, { ok: true }>) => { ruta: string; aviso: CodigoAviso };
}

const FALLO_GENERICO = 'No se ha podido procesar el formulario. Recarga la página e inténtalo de nuevo.';

/** Traduce un fallo del servicio a lo que ve la persona: campo, aviso o 404. Sin detalles internos (solo textos del servicio, que son nuestros). */
function deFallo(
  f: Extract<Resultado, { ok: false }>,
  valores: Readonly<Record<string, string>>,
  version: number | null,
): ResultadoAccion {
  switch (f.motivo) {
    case 'no-existe':
      return { tipo: 'respuesta', respuesta: texto('No encontrado', 404) };
    case 'duplicada': {
      const campo = 'key' in valores ? 'key' : 'id';
      return {
        tipo: 'formulario',
        estado: 409,
        errores: { [campo]: f.mensaje },
        resumen: [f.mensaje],
        valores,
        version,
      };
    }
    case 'sujeto':
      return {
        tipo: 'formulario',
        estado: 422,
        errores: { subject: f.mensaje },
        resumen: [f.mensaje],
        valores,
        version,
      };
    case 'conflicto':
      return {
        tipo: 'formulario',
        estado: 409,
        errores: {},
        resumen: [],
        valores,
        version,
        aviso: { tipo: 'error', titulo: 'Otra persona ha cambiado este registro', texto: f.mensaje, conflicto: true },
      };
    default:
      return {
        tipo: 'formulario',
        estado: 409,
        errores: {},
        resumen: [],
        valores,
        version,
        aviso: { tipo: 'error', titulo: 'No se ha guardado', texto: f.mensaje },
      };
  }
}

async function procesar<T>(ctx: APIContext, o: OpcionesAccion<T>): Promise<ResultadoAccion> {
  const usuario = exigirEscritura(ctx.locals);
  if (usuario instanceof Response) return { tipo: 'respuesta', respuesta: usuario };
  const ent = entorno();
  const secreto = ent.TRASTIENDA_SECRET;
  if (!secretoValido(secreto)) return { tipo: 'respuesta', respuesta: texto('No encontrado', 404) };
  const ahora = ent.reloj.ahora();

  // Límite de ritmo por CUENTA (HMAC del id: el almacén del límite no guarda nada que sirva para reconstruir la sesión). Falla CERRADO:
  // para escribir, mejor negarse que quedarse sin freno.
  try {
    const limite = ent.limitadorRitmo?.('trastienda-escritura') ?? limiteEnMemoria('trastienda-escritura');
    const v = await limite.comprobar(`esc:${(await hmacHex(secreto, `escritura|${usuario.id}`)).slice(0, 32)}`, ahora);
    if (!v.permitido)
      return {
        tipo: 'respuesta',
        respuesta: texto('Demasiados cambios seguidos. Espera un momento y vuelve a intentarlo.', 429, {
          'retry-after': String(Math.max(1, Math.ceil(v.reintentarEn))),
        }),
      };
  } catch (error) {
    console.error(
      'trastienda: no se pudo comprobar el límite de escritura',
      error instanceof Error ? error.name : typeof error,
    );
    return { tipo: 'respuesta', respuesta: texto('Servicio no disponible. Inténtalo de nuevo en unos minutos.', 503) };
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
  if (!r.ok) return deFallo(r, mostrar, o.conVersion ? version : null);
  invalidarOpciones();
  const d = o.destino(r);
  return { tipo: 'redirigir', destino: urlConAviso(d.ruta, d.aviso, r.indicePendiente) };
}

const sinCampos = (): Validado<Record<string, never>> => ({ ok: true, valor: {} });
const CAMPOS_ALTA_INTERFAZ = ['id', ...CAMPOS_INTERFAZ] as const;
const CAMPOS_ALTA_COTA = ['subject', 'key', ...CAMPOS_COTA] as const;
const CAMPOS_EDICION_COTA = CAMPOS_COTA;

export const accionCrearInterfaz = (ctx: APIContext) =>
  procesar(ctx, {
    campos: CAMPOS_ALTA_INTERFAZ,
    conVersion: false,
    validar: validarInterfazAlta,
    ejecutar: (e, d) => crearInterfaz(e, d),
    destino: (r) => ({ ruta: rutaFicha('interfaces', r.id), aviso: 'interfaz-creada' }),
  });

export const accionEditarInterfaz = (ctx: APIContext, id: string) =>
  procesar(ctx, {
    campos: CAMPOS_INTERFAZ,
    conVersion: true,
    validar: validarInterfaz,
    ejecutar: (e, d, v) => editarInterfaz(e, id, v, d),
    destino: (r) => ({
      ruta: rutaFicha('interfaces', id),
      aviso: r.sinCambios ? 'interfaz-sin-cambios' : 'interfaz-guardada',
    }),
  });

export const accionBajaInterfaz = (ctx: APIContext, id: string) =>
  procesar(ctx, {
    campos: [],
    conVersion: true,
    validar: sinCampos,
    ejecutar: (e, _d, v) => bajaInterfaz(e, id, v),
    destino: () => ({ ruta: rutaFicha('interfaces', id), aviso: 'interfaz-baja' }),
  });

export const accionRestaurarInterfaz = (ctx: APIContext, id: string) =>
  procesar(ctx, {
    campos: [],
    conVersion: true,
    validar: sinCampos,
    ejecutar: (e, _d, v) => restaurarInterfaz(e, id, v),
    destino: () => ({ ruta: rutaFicha('interfaces', id), aviso: 'interfaz-restaurada' }),
  });

export const accionCrearCota = (ctx: APIContext) =>
  procesar(ctx, {
    campos: CAMPOS_ALTA_COTA,
    conVersion: false,
    validar: validarCotaAlta,
    ejecutar: (e, d) => crearCota(e, d),
    destino: (r) => ({ ruta: rutaFicha('cotas', r.id), aviso: 'cota-creada' }),
  });

export const accionEditarCota = (ctx: APIContext, id: number) =>
  procesar(ctx, {
    campos: CAMPOS_EDICION_COTA,
    conVersion: true,
    validar: validarCotaEdicion,
    ejecutar: (e, d, v) => editarCota(e, id, v, d),
    destino: () => ({ ruta: rutaFicha('cotas', id), aviso: 'cota-guardada' }),
  });

export const accionPendienteCota = (ctx: APIContext, id: number) =>
  procesar(ctx, {
    campos: ['note'],
    conVersion: true,
    validar: validarMotivoPendiente,
    ejecutar: (e, d, v) => marcarCotaPendiente(e, id, v, d.note),
    destino: () => ({ ruta: rutaFicha('cotas', id), aviso: 'cota-pendiente' }),
  });
