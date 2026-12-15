// Cableado de la Trastienda con la plataforma (T1): middleware de acceso, inicio y cierre de sesión. Lo pure está en trastienda.ts.
// Reglas (docs/informes/diseno-trastienda-t1.md):
//   - TODO lo que cuelga de /trastienda pasa por aquí, también las rutas API, antes de llegar a ninguna página;
//   - sin sesión, solo existe /trastienda/entrar; el resto da la MISMA respuesta exista o no (303 a la entrada en GET/HEAD, 404 en lo demás);
//   - toda mutación exige origen propio y token CSRF; todo se responde `no-store` y `noindex`;
//   - sin TRASTIENDA_SECRET (≥ 32 caracteres) la Trastienda no existe: 404 uniforme y un aviso en el log.
import {
  type ContextoPeticion,
  cerrarSesion,
  crearTokenCsrf,
  csrfValido,
  hashIp,
  iniciarSesion,
  registrarAuditoria,
  resolverSesion,
  tokenAleatorio,
} from '@taller6mm/auth';
import type { APIContext, MiddlewareNext } from 'astro';
import { entorno } from '#entorno';
import { limiteEnMemoria } from './ritmo';
import {
  atributosCookie,
  CUERPO_MAX,
  esRutaTrastienda,
  ipAgrupadaDe,
  type ModoCookies,
  marcarPrivada,
  modoCookies,
  origenPermitido,
  RUTA_ENTRAR,
  rutaNormalizada,
  secretoValido,
} from './trastienda';

let avisado = false;

const noEncontrada = () =>
  new Response('No encontrado', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
const redireccion = (destino: string) => new Response(null, { status: 303, headers: { location: destino } });
const prohibida = () =>
  new Response('Solicitud no válida. Recarga la página e inténtalo de nuevo.', {
    status: 403,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });

function contextoDe(ctx: APIContext): ContextoPeticion {
  const ent = entorno();
  return {
    ipAgrupada: ipAgrupadaDe(ctx.request.headers, ent.cabeceraIpCliente),
    requestId: ctx.locals.requestId ?? crypto.randomUUID(),
  };
}
const modoDe = (ctx: APIContext): ModoCookies =>
  modoCookies(ctx.url, ctx.request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ?? null);

/** Audita una denegación, con tope por IP para que desde fuera no se pueda inflar `audit_log` (falla en silencio: auditar no tumba la respuesta). */
async function auditarDenegacion(
  ctx: APIContext,
  secreto: string,
  motivo: string,
  actorId: string | null,
): Promise<void> {
  const ent = entorno();
  try {
    const ahora = ent.reloj.ahora();
    const contexto = contextoDe(ctx);
    const limite = ent.limitadorRitmo?.('trastienda-denegaciones') ?? limiteEnMemoria('trastienda-denegaciones');
    const v = await limite.comprobar(`den:${(await hashIp(secreto, contexto.ipAgrupada, ahora)) ?? 'anon'}`, ahora);
    if (!v.permitido) return;
    await registrarAuditoria(
      ent.CORE,
      {
        actorId,
        accion: 'acceso.denegado',
        entidad: 'ruta',
        entidadId: null,
        despues: { motivo, metodo: ctx.request.method },
      },
      contexto,
      secreto,
      ahora,
    );
  } catch (error) {
    console.error('trastienda: no se pudo auditar una denegación', error instanceof Error ? error.name : typeof error);
  }
}

async function tokenDelFormulario(request: Request): Promise<string | null> {
  const cabecera = request.headers.get('x-csrf-token');
  if (cabecera) return cabecera;
  const tipo = request.headers.get('content-type') ?? '';
  if (!/^(?:application\/x-www-form-urlencoded|multipart\/form-data)\b/i.test(tipo)) return null;
  const largo = Number(request.headers.get('content-length') ?? '0');
  if (!Number.isFinite(largo) || largo > CUERPO_MAX) return null;
  try {
    const valor = (await request.clone().formData()).get('csrf');
    return typeof valor === 'string' ? valor : null;
  } catch {
    return null;
  }
}

/** Middleware de todo /trastienda. Devuelve `null` si la ruta no es de la Trastienda (el middleware general sigue). */
export function manejarTrastienda(ctx: APIContext, next: MiddlewareNext): Promise<Response> | null {
  if (!esRutaTrastienda(ctx.url.pathname)) return null;
  return gestionar(ctx, next).then((r) => {
    // En el sitio: Astro cuelga las cookies de la propia respuesta y una copia las perdería. Solo si la cabecera es inmutable se copia.
    try {
      marcarPrivada(r.headers);
      return r;
    } catch {
      const copia = new Response(r.body, r);
      marcarPrivada(copia.headers);
      return copia;
    }
  });
}

async function gestionar(ctx: APIContext, next: MiddlewareNext): Promise<Response> {
  const ent = entorno();
  const secreto = ent.TRASTIENDA_SECRET;
  if (!secretoValido(secreto)) {
    if (!avisado) {
      avisado = true;
      console.warn('trastienda: TRASTIENDA_SECRET falta o tiene menos de 32 caracteres; /trastienda responde 404.');
    }
    return noEncontrada();
  }
  const { request, cookies, locals } = ctx;
  const ahora = ent.reloj.ahora();
  const modo = modoDe(ctx);
  const ruta = rutaNormalizada(ctx.url.pathname);
  locals.requestId = crypto.randomUUID();

  const sesion = await resolverSesion(ent.CORE, cookies.get(modo.sesion)?.value, ahora);
  const lectura = request.method === 'GET' || request.method === 'HEAD';

  if (!sesion && ruta !== RUTA_ENTRAR) {
    await auditarDenegacion(ctx, secreto, 'sin_sesion', null);
    return lectura ? redireccion(RUTA_ENTRAR) : noEncontrada();
  }

  if (!lectura) {
    const motivo = !origenPermitido(request.headers, ctx.url.host) ? 'origen' : null;
    const enlace = sesion?.sesionId ?? cookies.get(modo.csrf)?.value;
    const csrfOk = motivo === null && (await csrfValido(secreto, enlace, await tokenDelFormulario(request)));
    if (motivo || !csrfOk) {
      await auditarDenegacion(ctx, secreto, motivo ?? 'csrf', sesion?.usuario.id ?? null);
      return prohibida();
    }
  }

  if (sesion) {
    locals.usuario = sesion.usuario;
    locals.sesionExpiraEn = sesion.expiraEn;
    locals.csrf = await crearTokenCsrf(secreto, sesion.sesionId);
    // Ya con sesión, la entrada no tiene sentido.
    if (ruta === RUTA_ENTRAR && lectura) return redireccion('/trastienda');
  } else {
    let enlace = cookies.get(modo.csrf)?.value;
    if (!enlace || enlace.length < 32) {
      enlace = tokenAleatorio();
      cookies.set(modo.csrf, enlace, atributosCookie(modo, 2 * 60 * 60));
    }
    locals.csrf = await crearTokenCsrf(secreto, enlace);
  }
  return next();
}

/** POST /trastienda/entrar: valida el formulario y abre la sesión. Mensajes uniformes; nunca devuelve el motivo real. */
export async function intentarEntrada(
  ctx: APIContext,
): Promise<{ ok: true } | { ok: false; estado: 401 | 429 | 400; mensaje: string; reintentarEn?: number }> {
  const ent = entorno();
  const secreto = ent.TRASTIENDA_SECRET;
  if (!secretoValido(secreto)) return { ok: false, estado: 401, mensaje: 'Correo o contraseña incorrectos.' };
  let correo = '';
  let contrasena = '';
  try {
    const datos = await ctx.request.formData();
    const c = datos.get('correo');
    const p = datos.get('contrasena');
    correo = typeof c === 'string' ? c : '';
    contrasena = typeof p === 'string' ? p : '';
  } catch {
    return { ok: false, estado: 400, mensaje: 'No se pudo leer el formulario.' };
  }
  const ahora = ent.reloj.ahora();
  const limitador = ent.limitadorRitmo?.('trastienda-login') ?? limiteEnMemoria('trastienda-login');
  const r = await iniciarSesion({ db: ent.CORE, secreto, limitador }, { correo, contrasena }, contextoDe(ctx), ahora);
  if (!r.ok) {
    if (r.razon === 'limite') {
      return {
        ok: false,
        estado: 429,
        mensaje: 'Demasiados intentos. Espera unos minutos antes de volver a probar.',
        reintentarEn: r.reintentarEn,
      };
    }
    return { ok: false, estado: 401, mensaje: 'Correo o contraseña incorrectos.' };
  }
  const modo = modoDe(ctx);
  const segundos = Math.max(1, Math.floor((Date.parse(r.expiraEn) - ahora) / 1000));
  ctx.cookies.set(modo.sesion, r.token, atributosCookie(modo, segundos));
  ctx.cookies.delete(modo.csrf, { path: '/' }); // la cookie previa al inicio de sesión ya no sirve
  return { ok: true };
}

/** POST /trastienda/salir: revoca la sesión en la base y borra la cookie. */
export async function salir(ctx: APIContext): Promise<void> {
  const ent = entorno();
  const secreto = ent.TRASTIENDA_SECRET;
  const modo = modoDe(ctx);
  const sesion = await resolverSesion(ent.CORE, ctx.cookies.get(modo.sesion)?.value, ent.reloj.ahora());
  if (sesion && secretoValido(secreto)) {
    await cerrarSesion(
      ent.CORE,
      secreto,
      { sesionId: sesion.sesionId, usuarioId: sesion.usuario.id },
      contextoDe(ctx),
      ent.reloj.ahora(),
    );
  }
  ctx.cookies.delete(modo.sesion, { path: '/' });
}
