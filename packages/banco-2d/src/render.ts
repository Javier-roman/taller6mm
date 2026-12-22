// Renderizador 2D con profundidad de una build (ADR-0009 §1, ADR-0016 §1). Función pura y determinista:
// (snapshot, build, resolverActivo, opciones) → SVG + piezas con nivel + avisos. Sin E/S, sin reloj, sin azar.
//
// Honestidad (ADR-0011): el nivel de cada pieza sale del snapshot (`view2d`), nunca del resolutor; una pieza sin
// ilustración se pinta como MARCADOR esquemático rotulado «sin ilustración todavía» (T0), jamás con la forma de otra
// pieza; no se dibuja ninguna cota ni medida.
// Profundidad: orden de capas por plano, sombra proyectada coherente con luz arriba-izquierda, sombra de contacto,
// luz de borde por material y neblina atmosférica leve hacia la boca. Todo color sale de los tokens de `packages/ui`.
import type { BuildTree, CatalogSnapshot } from '@taller6mm/compat';
import { colors, FONT_FAMILIES } from '@taller6mm/ui/tokens';
import {
  type Caja,
  type Material,
  PASO_RAIL,
  type Perfil,
  type PerfilId,
  perfilDeSlug,
  perfilPorId,
  REGIONES_SUSTITUIDAS,
  tamanoPorRanura,
} from './perfiles.ts';
import { esCaracterPeligroso, sanitizeSvgFragment } from './sanitize.ts';
import { TEMAS, type Tema } from './temas.ts';

export type Nivel = 'T0' | 'T1' | 'T2' | 'T3';

export interface PiezaRenderizada {
  /** Slug de la pieza (o de la réplica para la capa base). */
  readonly slug: string;
  /** Id del nodo del build (`root` para la réplica). */
  readonly nodoId: string;
  readonly slotKey: string | null;
  readonly titulo: string;
  /** Nivel de la vista que se está enseñando (T0 «ilustrativa», …). */
  readonly nivel: Nivel;
  readonly etiqueta: 'ilustrativa' | 'aproximada' | 'verificada';
  /** `true` si lo dibujado es una ilustración aceptada; `false` si es el marcador esquemático. */
  readonly ilustrada: boolean;
  readonly bbox: Caja;
  /** Plano de profundidad (0 lejano … 6 cercano). */
  readonly capa: number;
}

export interface Aviso {
  readonly codigo:
    | 'plataforma-distinta'
    | 'catalogo-distinto'
    | 'pieza-desconocida'
    | 'sin-ilustracion'
    | 'padre-desconocido'
    | 'ranura-sin-ancla'
    | 'indice-fuera-de-rail'
    | 'solape'
    | 'fragmento-rechazado'
    | 'resolutor-fallo'
    | 'perfil-generico'
    | 'build-truncado'
    | 'replica-desconocida'
    | 'ilustracion-replica';
  readonly mensaje: string;
  readonly nodoId?: string;
}

export interface Vista2D {
  readonly svg: string;
  readonly pieces: readonly PiezaRenderizada[];
  readonly avisos: readonly Aviso[];
}

export interface OpcionesVista2D {
  /** Prefijo de los `id` internos (dos SVG en la misma página no se pisan). Solo `a-z`, `0-9` y `-`. */
  readonly idPrefix?: string;
  /** Fuerza el perfil; por defecto sale del slug de la plataforma. */
  readonly perfil?: PerfilId;
  /** Leyenda numerada bajo la lámina (por defecto sí). */
  readonly leyenda?: boolean;
  /** Tema de la lámina: `oscuro` (por defecto, penumbra de la Armería) o `claro` (tiendas). Ambos con contraste AA. */
  readonly tema?: 'oscuro' | 'claro';
  /** `papel` (lámina propia, por defecto) o `transparente` (la web pone su fondo). */
  readonly fondo?: 'papel' | 'transparente';
  /** `imagen`: el SVG entero es una imagen con su descripción (por defecto). `grupo`: cada pieza es una imagen. */
  readonly accesibilidad?: 'imagen' | 'grupo';
  readonly lang?: string;
}

export type ResolverActivo = (slug: string) => string | null;

// ── Constantes de geometría y luz (candidatas a tokens SVG; hoy `packages/ui` no los tiene) ──────────────────────
const ANCHO = 1200;
const ALTO_ESCENA = 470;
const ALTO_FILA = 24;
const MAX_NODOS = 128;
const MAX_TEXTO = 64;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Sombras por elevación: [desplazamiento x, y, desfoque, opacidad]. La luz viene de arriba a la izquierda. */
const SOMBRAS: readonly (readonly [number, number, number, number])[] = [
  [2, 3, 2, 0.5],
  [4, 6, 3.5, 0.4],
  [8, 12, 6, 0.32],
];

const PLANO_RANURA: Readonly<Record<string, number>> = {
  'rail.side.r': 0,
  stock: 2,
  buffer_tube: 2,
  grip: 2,
  magazine: 2,
  battery: 2,
  trigger_guard: 2,
  charging_handle: 2,
  selector: 2,
  handguard: 2,
  optic: 4,
  magnifier: 4,
};
const PLANO_POR_DEFECTO = 3;
const PLANO_MAX = 6;

const RAIL_ARRIBA = new Set(['rail.top', 'optic', 'magnifier', 'backup_sight.front', 'backup_sight.rear']);
const RAIL_ABAJO = new Set(['rail.bottom', 'foregrip', 'bipod']);

const redondea = (n: number): number => {
  const r = Math.round(n * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
};
const f = (n: number): string => String(redondea(n));
const acota = (n: number, lo: number, hi: number): number => Math.min(Math.max(n, lo), Math.max(lo, hi));

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapa = (s: string): string => s.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? '');

/** Texto del snapshot → texto seguro y corto: sin controles, sin espacios raros, recortado por puntos de código. */
function limpia(s: string, max = MAX_TEXTO): string {
  let out = '';
  let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    const raro = esCaracterPeligroso(c) || c < 0x20;
    out += raro ? ' ' : ch;
    n++;
    if (n >= max) {
      out += '…';
      break;
    }
  }
  return out.trim();
}

const ETIQUETAS: Readonly<Record<Nivel, PiezaRenderizada['etiqueta']>> = {
  T0: 'ilustrativa',
  T1: 'aproximada',
  T2: 'aproximada',
  T3: 'verificada',
};

interface Pieza {
  readonly i: number;
  readonly nodoId: string;
  readonly padre: string;
  readonly slug: string;
  readonly slotKey: string | null;
  readonly titulo: string;
  readonly nivel: Nivel;
  readonly capa: number;
  readonly caja: Caja;
  readonly markup: string | null;
  readonly viewBox: readonly [number, number, number, number] | null;
}

const NIVELES: ReadonlySet<string> = new Set(['T0', 'T1', 'T2', 'T3']);

/** Nivel de la vista 2D; lista blanca: lo que no sea T0-T3 (snapshot sin validar) se queda en T0. */
function nivelDeVista(vista: { kind: string; level?: string } | undefined): Nivel {
  return vista && vista.kind === 'render' && vista.level !== undefined && NIVELES.has(vista.level)
    ? (vista.level as Nivel)
    : 'T0';
}

/** Lectura por clave propia: `__proto__`, `constructor` y compañía no son ranuras aunque el objeto las «tenga». */
function propia<T>(tabla: Readonly<Record<string, T>>, clave: string): T | undefined {
  return Object.hasOwn(tabla, clave) ? tabla[clave] : undefined;
}

function ancla(perfil: Perfil, clave: string): Caja | null {
  const base = clave.split('.')[0] ?? clave;
  return propia(perfil.anclas, clave) ?? propia(perfil.anclas, base) ?? null;
}

/** Slug tal cual solo si tiene forma de slug (contrato `SlugSchema`); si no, `pieza-no-valida`. */
const dataPieza = (slug: string): string => (SLUG.test(slug) && slug.length <= 80 ? slug : 'pieza-no-valida');

interface Colocacion {
  readonly caja: Caja;
  readonly aviso?: Aviso['codigo'] | undefined;
}

/** Coloca una pieza respecto a la plataforma (padre = raíz) o a otra pieza (su caja). Todo en unidades de lámina. */
function coloca(perfil: Perfil, clave: string, idx: number | undefined, padre: Caja | null): Colocacion {
  const tam = tamanoPorRanura(clave);
  if (padre === null) {
    const a = ancla(perfil, clave);
    if (a === null) {
      const caja = { x: perfil.caja.x + (perfil.caja.w - tam.w) / 2, y: perfil.caja.y - tam.h - 6, w: tam.w, h: tam.h };
      return { caja, aviso: 'ranura-sin-ancla' };
    }
    if (perfil.fijas.has(clave)) return { caja: a };
    const c = perfil.carril;
    if (RAIL_ARRIBA.has(clave)) {
      const w = a.w;
      const y = c.y - a.h + 5;
      if (idx === undefined) return { caja: { x: a.x, y, w, h: a.h } };
      const x = c.x0 + idx * PASO_RAIL;
      const xa = acota(x, c.x0, c.x1 - w);
      return { caja: { x: xa, y, w, h: a.h }, aviso: xa === x ? undefined : 'indice-fuera-de-rail' };
    }
    // Resto de ranuras libres: se desplazan a lo largo del guardamanos por índice.
    const guardamanos = perfil.anclas['handguard'] ?? a;
    if (idx === undefined) return { caja: a };
    const x = guardamanos.x + 10 + idx * PASO_RAIL;
    const xa = acota(x, guardamanos.x, guardamanos.x + guardamanos.w - a.w);
    return { caja: { x: xa, y: a.y, w: a.w, h: a.h }, aviso: xa === x ? undefined : 'indice-fuera-de-rail' };
  }
  const { w, h } = tam;
  const x0 = padre.x + 10 + (idx ?? 0) * PASO_RAIL;
  const xCentro = padre.x + (padre.w - w) / 2;
  const x = idx === undefined ? xCentro : x0;
  const xa = acota(x, padre.x, padre.x + padre.w - w);
  const aviso = idx !== undefined && xa !== x ? ('indice-fuera-de-rail' as const) : undefined;
  if (RAIL_ARRIBA.has(clave)) return { caja: { x: xa, y: padre.y - h + 5, w, h }, aviso };
  if (RAIL_ABAJO.has(clave)) return { caja: { x: xa, y: padre.y + padre.h - 5, w, h }, aviso };
  if (clave === 'rail.side.r') return { caja: { x: xa + 6, y: padre.y + (padre.h - h) / 2 - 5, w, h }, aviso };
  if (clave === 'muzzle') return { caja: { x: padre.x + padre.w - 4, y: padre.y + (padre.h - h) / 2, w, h }, aviso };
  return { caja: { x: xa, y: padre.y + (padre.h - h) / 2, w, h }, aviso };
}

// ── Ensamblado del SVG ───────────────────────────────────────────────────────────────────────────────────────────
const C = colors;

function defsGlobales(p: string, ancho: number, altoEscena: number, T: Tema): string {
  const grad = (Object.keys(T.materiales) as Material[])
    .map((m) => {
      const paradas = T.materiales[m].map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('');
      return `<linearGradient id="${p}m-${m}" x1="0" y1="0" x2="0.12" y2="1">${paradas}</linearGradient>`;
    })
    .join('');
  const sombras = SOMBRAS.map(
    ([dx, dy, d, o], k) =>
      `<filter id="${p}sombra-${k + 1}" x="-20%" y="-30%" width="150%" height="190%"><feGaussianBlur in="SourceAlpha" stdDeviation="${d}"/><feOffset dx="${dx}" dy="${dy}" result="s"/><feFlood flood-color="${T.sombra}" flood-opacity="${f(Math.min(0.9, o * T.sombraK))}"/><feComposite in2="s" operator="in"/></filter>`,
  ).join('');
  return (
    `<defs>${grad}${sombras}` +
    `<filter id="${p}sombra-suelo" x="-10%" y="-20%" width="130%" height="170%"><feGaussianBlur in="SourceAlpha" stdDeviation="9"/><feOffset dx="16" dy="30" result="s"/><feFlood flood-color="${T.sombra}" flood-opacity="${f(Math.min(0.85, 0.26 * T.sombraK))}"/><feComposite in2="s" operator="in"/></filter>` +
    // Luz de borde: franja clara en los cantos que miran a la luz (arriba-izquierda) y oscura en los opuestos.
    `<filter id="${p}borde" x="-5%" y="-5%" width="110%" height="115%"><feOffset in="SourceAlpha" dx="1.6" dy="1.6" result="d1"/><feComposite in="SourceAlpha" in2="d1" operator="out" result="luz"/><feFlood flood-color="${T.rimLuz}" flood-opacity="${T.rimLuzOp}"/><feComposite in2="luz" operator="in" result="luzc"/><feOffset in="SourceAlpha" dx="-1.6" dy="-1.6" result="d2"/><feComposite in="SourceAlpha" in2="d2" operator="out" result="som"/><feFlood flood-color="${T.trazo}" flood-opacity="0.55"/><feComposite in2="som" operator="in" result="somc"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="luzc"/><feMergeNode in="somc"/></feMerge></filter>` +
    `<filter id="${p}contacto" x="-30%" y="-200%" width="160%" height="500%"><feGaussianBlur stdDeviation="2.2"/></filter>` +
    `<radialGradient id="${p}luz" cx="0.22" cy="0.08" r="0.9"><stop offset="0" stop-color="${T.luz}" stop-opacity="${T.luzOp}"/><stop offset="1" stop-color="${T.fondo}" stop-opacity="0"/></radialGradient>` +
    `<linearGradient id="${p}neblina" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${T.fondo}" stop-opacity="0"/><stop offset="0.55" stop-color="${T.fondo}" stop-opacity="0"/><stop offset="1" stop-color="${T.fondo}" stop-opacity="0.3"/></linearGradient>` +
    `<linearGradient id="${p}mesa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${T.mesa}" stop-opacity="0"/><stop offset="1" stop-color="${T.mesa}" stop-opacity="${T.mesaOp}"/></linearGradient>` +
    `<pattern id="${p}rayado" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="${T.rayado}" stroke-opacity="${T.rayadoOp}" stroke-width="1.2"/></pattern>` +
    `<clipPath id="${p}lamina"><rect x="0" y="0" width="${ancho}" height="${altoEscena}"/></clipPath>` +
    `</defs>`
  );
}

function siluetaSvg(
  p: string,
  perfil: Perfil,
  ocultas: ReadonlySet<string>,
  fantasma: ReadonlySet<string>,
  T: Tema,
): string {
  if (perfil.regiones.length === 0) {
    // Perfil genérico: zonas sin forma de réplica, solo para situar las piezas.
    return Object.entries(perfil.anclas)
      .filter(([k]) => perfil.fijas.has(k))
      .map(
        ([, a]) =>
          `<rect x="${f(a.x)}" y="${f(a.y)}" width="${f(a.w)}" height="${f(a.h)}" fill="url(#${p}rayado)" stroke="${T.marcas}" stroke-width="1" stroke-dasharray="5 4"/>`,
      )
      .join('');
  }
  return perfil.regiones
    .filter((r) => !ocultas.has(r.id))
    .map((r) => {
      const detalle = r.detalle
        ? `<path d="${r.detalle}" fill="none" stroke="${T.trazo}" stroke-opacity="${T.detalleOp}" stroke-width="1.1" stroke-linecap="round"/>`
        : '';
      const brillo = r.brillo
        ? `<path d="${r.brillo}" fill="none" stroke="${C.hueso}" stroke-opacity="${T.brilloOp}" stroke-width="1.6" stroke-linecap="round"/>`
        : '';
      const velo = fantasma.has(r.id) ? ' opacity="0.4"' : '';
      return `<g${velo}><g filter="url(#${p}borde)"><path d="${r.d}" fill="url(#${p}m-${r.material})" stroke="${T.trazo}" stroke-width="1.3" stroke-linejoin="round"/></g>${detalle}${brillo}</g>`;
    })
    .join('');
}

const FONT = escapa(FONT_FAMILIES.interfaz);
const FONT_GRABADO = escapa(FONT_FAMILIES.grabado);

function texto(x: number, y: number, size: number, fill: string, contenido: string, extra = '', fam = FONT): string {
  return `<text x="${f(x)}" y="${f(y)}" font-family="${fam}" font-size="${size}" fill="${fill}"${extra}>${escapa(contenido)}</text>`;
}

/** Ningún texto de la lámina baja de aquí (px del viewBox, que se enseña a su tamaño o mayor). */
const TEXTO_MIN = 14;
const ANCHO_ROTULO = 152;
const RADIO_GLOBO = 11;

/** Coloca los globos numerados sin que se tapen: cada uno busca sitio hacia la derecha desde la esquina de su pieza. */
function sitiosDeGlobos(cajas: readonly { i: number; caja: Caja }[]): Map<number, readonly [number, number]> {
  const puestos: (readonly [number, number])[] = [];
  const sitios = new Map<number, readonly [number, number]>();
  const paso = RADIO_GLOBO * 2 + 3;
  for (const { i, caja } of cajas) {
    let x = caja.x + 2;
    const y = caja.y + 2;
    // Como mucho una vuelta por globo ya puesto: siempre termina.
    for (let k = 0; k <= puestos.length; k++) {
      const choca = puestos.find(([a, b]) => Math.hypot(a - x, b - y) < paso);
      if (!choca) break;
      x = choca[0] + paso;
    }
    puestos.push([x, y]);
    sitios.set(i, [x, y]);
  }
  return sitios;
}

/** Dónde cabe el rótulo dentro del marcador sin taparse con otras piezas: izquierda, centro o derecha; si no, ninguno. */
function posicionRotulo(caja: Caja, otros: readonly Caja[]): number | null {
  const ancho = ANCHO_ROTULO;
  if (caja.w < ancho + 12 || caja.h < 30) return null;
  const candidatas = [caja.x + 6, caja.x + (caja.w - ancho) / 2, caja.x + caja.w - 6 - ancho];
  for (const x of candidatas) {
    const franja: Caja = { x, y: caja.y + caja.h / 2 - 11, w: ancho, h: 22 };
    if (!otros.some((o) => solapan(franja, o))) return x;
  }
  return null;
}

function marcador(p: string, pz: Pieza, otros: readonly Caja[], T: Tema): string {
  const { x, y, w, h } = pz.caja;
  const xr = posicionRotulo(pz.caja, otros);
  const tira =
    xr === null
      ? ''
      : `<rect x="${f(xr)}" y="${f(y + h / 2 - 11)}" width="${ANCHO_ROTULO}" height="22" fill="${T.rotuloFondo}" fill-opacity="0.94"/>` +
        texto(
          xr + ANCHO_ROTULO / 2,
          y + h / 2 + 5,
          TEXTO_MIN,
          T.rotuloTexto,
          'sin ilustración todavía',
          ' text-anchor="middle"',
        );
  return (
    `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${T.marcaRelleno}" fill-opacity="${T.marcaRellenoOp}"/>` +
    `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="url(#${p}rayado)"/>` +
    `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="none" stroke="${T.marcaHalo}" stroke-opacity="0.85" stroke-width="3.4"/>` +
    `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="none" stroke="${T.marcaTrazo}" stroke-width="1.5" stroke-dasharray="6 4"/>` +
    tira
  );
}

function ilustracion(pz: Pieza): string {
  const { x, y, w, h } = pz.caja;
  const vb = pz.viewBox ?? [0, 0, 100, 100];
  return `<svg x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" viewBox="${vb.join(' ')}" preserveAspectRatio="xMidYMid meet" overflow="hidden" role="presentation">${pz.markup ?? ''}</svg>`;
}

function solapan(a: Caja, b: Caja): boolean {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (ox <= 0 || oy <= 0) return false;
  return (ox * oy) / Math.min(a.w * a.h, b.w * b.h) > 0.3;
}

export function renderVista2D(
  snapshot: CatalogSnapshot,
  build: BuildTree,
  resolverActivo: ResolverActivo,
  opciones: OpcionesVista2D = {},
): Vista2D {
  const avisos: Aviso[] = [];
  const T = opciones.tema === 'claro' ? TEMAS.claro : TEMAS.oscuro;
  const idp = opciones.idPrefix !== undefined && prefijoValido(opciones.idPrefix) ? opciones.idPrefix : 'b2d-';
  const perfilId: PerfilId =
    opciones.perfil !== undefined && PERFIL_IDS.includes(opciones.perfil)
      ? opciones.perfil
      : perfilDeSlug(snapshot.platform.slug);
  const perfil = perfilPorId(perfilId);
  if (perfilId === 'generico')
    avisos.push({
      codigo: 'perfil-generico',
      mensaje: 'La plataforma no tiene silueta propia: se usan zonas neutras.',
    });
  if (build.root.platformSlug !== snapshot.platform.slug)
    avisos.push({ codigo: 'plataforma-distinta', mensaje: 'La build es de otra plataforma que el catálogo recibido.' });
  if (build.catalogEpoch !== snapshot.catalogEpoch)
    avisos.push({
      codigo: 'catalogo-distinto',
      mensaje: 'La build se hizo con otro catálogo: puede haber piezas retiradas.',
    });

  const partes = new Map(snapshot.parts.map((x) => [x.slug, x] as const));
  const replica = snapshot.replicas.find((r) => r.slug === build.root.replicaSlug);
  if (!replica) avisos.push({ codigo: 'replica-desconocida', mensaje: 'La réplica no está en el catálogo recibido.' });

  const resuelve = (
    slug: string,
    nodoId: string,
    clave: string,
    vista: { kind: string } | undefined,
  ): { markup: string; viewBox: readonly [number, number, number, number] } | null => {
    // El catálogo manda: sin una vista `render` declarada no se pregunta siquiera al resolutor (ADR-0011/0016).
    if (vista?.kind !== 'render') return null;
    let crudo: string | null;
    try {
      crudo = resolverActivo(slug);
    } catch {
      avisos.push({ codigo: 'resolutor-fallo', mensaje: 'El resolutor de ilustraciones falló.', nodoId });
      return null;
    }
    if (crudo === null) return null;
    const r = sanitizeSvgFragment(crudo, { idPrefix: `${idp}f${clave}-` });
    if (!r.ok) {
      avisos.push({ codigo: 'fragmento-rechazado', mensaje: `Ilustración rechazada: ${r.motivo}.`, nodoId });
      return null;
    }
    return { markup: r.markup, viewBox: r.viewBox };
  };

  const piezas: Pieza[] = [];
  // Capa base: la réplica.
  const baseIlus = resuelve(build.root.replicaSlug, 'root', '0', replica?.view2d);
  const nivelBase = baseIlus && replica ? nivelDeVista(replica.view2d) : 'T0';
  piezas.push({
    i: 0,
    nodoId: 'root',
    padre: '',
    slug: build.root.replicaSlug,
    slotKey: null,
    titulo: limpia(replica?.name ?? build.root.replicaSlug),
    nivel: nivelBase,
    capa: 1,
    caja: perfil.caja,
    markup: baseIlus?.markup ?? null,
    viewBox: baseIlus?.viewBox ?? null,
  });
  if (baseIlus) {
    avisos.push({
      codigo: 'ilustracion-replica',
      mensaje:
        'La ilustración de la réplica se encaja en el marco del perfil; las ranuras siguen el esquema, no la imagen.',
    });
  }

  const porId = new Map<string, Pieza>([['root', piezas[0] as Pieza]]);
  const nodos = build.nodes.slice(0, MAX_NODOS);
  if (build.nodes.length > MAX_NODOS)
    avisos.push({ codigo: 'build-truncado', mensaje: `Se dibujan solo los primeros ${MAX_NODOS} nodos.` });

  for (const n of nodos) {
    const part = partes.get(n.partSlug);
    if (!part)
      avisos.push({
        codigo: 'pieza-desconocida',
        mensaje: 'Pieza fuera del catálogo recibido (¿retirada?).',
        nodoId: n.id,
      });
    const padre = n.parentId === 'root' ? null : (porId.get(n.parentId) ?? null);
    if (n.parentId !== 'root' && padre === null)
      avisos.push({
        codigo: 'padre-desconocido',
        mensaje: 'El padre de la pieza no existe; se coloca sobre la plataforma.',
        nodoId: n.id,
      });
    const col = coloca(perfil, n.slotKey, n.placement?.railSlotIndex, padre?.caja ?? null);
    if (col.aviso)
      avisos.push({
        codigo: col.aviso,
        mensaje:
          col.aviso === 'ranura-sin-ancla'
            ? `La ranura «${limpia(n.slotKey, 40)}» no tiene posición en el esquema.`
            : 'El índice de raíl cae fuera del raíl: se acota.',
        nodoId: n.id,
      });
    const base = propia(PLANO_RANURA, n.slotKey) ?? PLANO_POR_DEFECTO;
    const capa = Math.min(PLANO_MAX, Math.max(base, padre ? padre.capa + 1 : 0));
    const ilus = part ? resuelve(n.partSlug, n.id, String(piezas.length), part.view2d) : null;
    if (part && !ilus)
      avisos.push({
        codigo: 'sin-ilustracion',
        mensaje: 'La pieza no tiene ilustración publicada: se dibuja un marcador.',
        nodoId: n.id,
      });
    // Nivel: el de la vista del snapshot, y solo si de verdad se dibuja una ilustración aceptada.
    const nivel: Nivel = ilus && part ? nivelDeVista(part.view2d) : 'T0';
    const pz: Pieza = {
      i: piezas.length,
      nodoId: n.id,
      padre: n.parentId,
      slug: n.partSlug,
      slotKey: n.slotKey,
      titulo: limpia(part?.name ?? n.partSlug),
      nivel,
      capa,
      caja: col.caja,
      markup: ilus?.markup ?? null,
      viewBox: ilus?.viewBox ?? null,
    };
    piezas.push(pz);
    porId.set(n.id, pz);
  }

  // Solapes dentro de la misma ranura y padre (dos piezas en el mismo hueco de raíl).
  for (let a = 1; a < piezas.length; a++) {
    for (let b = a + 1; b < piezas.length; b++) {
      const pa = piezas[a] as Pieza;
      const pb = piezas[b] as Pieza;
      if (pa.padre === pb.padre && pa.slotKey === pb.slotKey && solapan(pa.caja, pb.caja))
        avisos.push({ codigo: 'solape', mensaje: 'Dos piezas ocupan el mismo hueco de la ranura.', nodoId: pb.nodoId });
    }
  }

  const leyenda = opciones.leyenda !== false;
  const filas = Math.ceil(piezas.length / (piezas.length > 6 ? 2 : 1));
  const altoLeyenda = leyenda ? filas * ALTO_FILA + 30 : 0;
  const alto = ALTO_ESCENA + altoLeyenda;
  const grupo = opciones.accesibilidad === 'grupo';
  const lang =
    opciones.lang !== undefined && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(opciones.lang) ? opciones.lang : 'es';

  const nombreReplica = escapa(limpia(replica?.name ?? build.root.replicaSlug, 80));
  const lectura = piezas
    .map(
      (pz, k) =>
        `${k === 0 ? 'Réplica' : `Pieza ${k}`}: ${pz.titulo}, nivel ${pz.nivel} ${ETIQUETAS[pz.nivel]}${pz.markup === null ? ', sin ilustración todavía' : ''}.`,
    )
    .join(' ');

  // ── Defs de cada pieza (se usan dos veces: sombra y figura) ────────────────────────────────────────────────────
  const defsPiezas: string[] = [];
  for (const pz of piezas) {
    if (pz.i === 0) continue;
    const figura =
      pz.markup !== null
        ? ilustracion(pz)
        : marcador(
            idp,
            pz,
            piezas.filter((o) => o.i !== pz.i && o.i > 0).map((o) => o.caja),
            T,
          );
    defsPiezas.push(`<g id="${idp}g${pz.i}">${figura}</g>`);
  }

  // Orden de pintado: plano y, a igualdad, orden del build.
  const orden = [...piezas].filter((pz) => pz.i > 0).sort((a, b) => a.capa - b.capa || a.i - b.i);
  const globos = sitiosDeGlobos(orden);
  const paraPintar = (pz: Pieza): string => {
    const elev = Math.min(3, Math.max(1, pz.capa - 1));
    const etiquetaNivel = ETIQUETAS[pz.nivel];
    const bb = pz.caja;
    const lejano = pz.capa === 0;
    const contacto =
      pz.capa >= 3
        ? `<ellipse cx="${f(bb.x + bb.w / 2)}" cy="${f(bb.y + bb.h - 1)}" rx="${f(bb.w * 0.46)}" ry="3.2" fill="${T.sombra}" fill-opacity="${f(Math.min(0.9, 0.55 * T.sombraK))}" filter="url(#${idp}contacto)"/>`
        : '';
    const [gx, gy] = globos.get(pz.i) ?? [bb.x + 2, bb.y + 2];
    const insignia =
      `<circle cx="${f(gx)}" cy="${f(gy)}" r="${RADIO_GLOBO}" fill="${T.insigniaFondo}" stroke="${T.insigniaBorde}" stroke-width="1.6"/>` +
      texto(gx, gy + 4.9, TEXTO_MIN, T.insigniaTexto, String(pz.i), ' text-anchor="middle" font-weight="600"');
    const desc = `${etiquetaNivel}${pz.markup === null ? ', sin ilustración todavía' : ''}${pz.slotKey ? `, ranura ${limpia(pz.slotKey, 40)}` : ''}`;
    return (
      `<g id="${idp}pz${pz.i}" data-pieza="${dataPieza(pz.slug)}" data-nivel="${pz.nivel}" data-capa="${pz.capa}"${grupo ? ' role="img"' : ''}${lejano ? ' opacity="0.6"' : ''}>` +
      `<title>${pz.i}. ${escapa(pz.titulo)}</title><desc>${escapa(desc)}</desc>` +
      contacto +
      `<use href="#${idp}g${pz.i}" filter="url(#${idp}sombra-${elev})"/>` +
      `<use href="#${idp}g${pz.i}"/>` +
      insignia +
      `</g>`
    );
  };

  // La capa 0 (lado lejano) va antes que la silueta; el resto, después de la neblina.
  const lejanas = orden
    .filter((pz) => pz.capa === 0)
    .map(paraPintar)
    .join('');
  const cercanas = orden
    .filter((pz) => pz.capa > 0)
    .map(paraPintar)
    .join('');

  const ilusBase = piezas[0]?.markup !== null && piezas[0] !== undefined;
  const ocultas = new Set(
    piezas
      .filter((pz) => pz.markup !== null && pz.slotKey !== null && pz.padre === 'root')
      .flatMap((pz) => REGIONES_SUSTITUIDAS[pz.slotKey as string] ?? []),
  );
  const fantasma = new Set(
    piezas
      .filter((pz) => pz.markup === null && pz.slotKey !== null && pz.padre === 'root')
      .flatMap((pz) => REGIONES_SUSTITUIDAS[pz.slotKey as string] ?? []),
  );
  const silueta = ilusBase ? '' : siluetaSvg(idp, perfil, ocultas, fantasma, T);
  const sueloDef = ilusBase
    ? `<g id="${idp}suelo">${ilustracion(piezas[0] as Pieza)}</g>`
    : `<g id="${idp}suelo">${perfil.regiones.map((r) => `<path d="${r.d}" fill="${C['negro-pavonado']}"/>`).join('')}</g>`;
  const baseGrupo =
    `<g id="${idp}pz0" data-pieza="${dataPieza(build.root.replicaSlug)}" data-nivel="${piezas[0]?.nivel ?? 'T0'}" data-capa="1"${grupo ? ' role="img"' : ''}>` +
    `<title>${escapa(piezas[0]?.titulo ?? '')}</title><desc>${escapa(`${ETIQUETAS[piezas[0]?.nivel ?? 'T0']}${ilusBase ? '' : ', silueta esquemática propia, sin ilustración de la réplica todavía'}`)}</desc>` +
    `<use href="#${idp}suelo" filter="url(#${idp}sombra-suelo)"/>` +
    (ilusBase ? `<use href="#${idp}suelo"/>` : silueta) +
    `</g>`;

  const fondo =
    opciones.fondo === 'transparente'
      ? ''
      : `<rect width="${ANCHO}" height="${alto}" fill="${T.fondo}"/><rect width="${ANCHO}" height="${ALTO_ESCENA}" fill="url(#${idp}luz)"/>` +
        `<rect x="0" y="${ALTO_ESCENA - 120}" width="${ANCHO}" height="120" fill="url(#${idp}mesa)"/>` +
        `<path d="M0,${ALTO_ESCENA - 1.5} H${ANCHO}" stroke="${T.marcas}" stroke-width="1.5" stroke-opacity="0.6"/>`;

  const marcas = [
    [14, 14, 1, 1],
    [ANCHO - 14, 14, -1, 1],
    [14, ALTO_ESCENA - 16, 1, -1],
    [ANCHO - 14, ALTO_ESCENA - 16, -1, -1],
  ]
    .map(
      ([x, y, sx, sy]) =>
        `<path d="M${f((x ?? 0) + (sx ?? 1) * 16)},${f(y ?? 0)} H${f(x ?? 0)} V${f((y ?? 0) + (sy ?? 1) * 16)}" fill="none" stroke="${T.marcas}" stroke-width="1.5"/>`,
    )
    .join('');

  const cabecera =
    texto(34, 46, 22, T.texto, 'Vista 2D · perfil', ' font-weight="600"', FONT_GRABADO) +
    texto(34, 68, 14, T.textoSec, limpia(replica?.name ?? build.root.replicaSlug, 80)) +
    `<rect x="${ANCHO - 34 - 218}" y="26" width="218" height="26" fill="${T.chipFondo}" stroke="${T.chipBorde}" stroke-width="1.2"/>` +
    texto(
      ANCHO - 34 - 109,
      44,
      TEXTO_MIN,
      T.chipTexto,
      `Réplica: ${piezas[0]?.nivel ?? 'T0'} · ${ETIQUETAS[piezas[0]?.nivel ?? 'T0']}`,
      ' text-anchor="middle" font-weight="600"',
    );
  const pie = texto(34, ALTO_ESCENA - 22, TEXTO_MIN, T.textoSec, 'Esquema sin cotas: las posiciones no son medidas.');

  let leyendaSvg = '';
  if (leyenda) {
    const dosCols = piezas.length > 6;
    const y0 = ALTO_ESCENA + 24;
    leyendaSvg = piezas
      .map((pz, k) => {
        const col = dosCols ? (k < filas ? 0 : 1) : 0;
        const fila = dosCols ? (k < filas ? k : k - filas) : k;
        const x = 34 + col * 570;
        const y = y0 + fila * ALTO_FILA;
        const nota =
          pz.markup === null ? (pz.i === 0 ? 'silueta propia' : 'sin ilustración todavía') : 'con ilustración';
        return (
          `<circle cx="${f(x + 10)}" cy="${f(y - 4.9)}" r="${RADIO_GLOBO}" fill="${T.insigniaFondo}"/>` +
          texto(x + 10, y, TEXTO_MIN, T.insigniaTexto, String(pz.i), ' text-anchor="middle" font-weight="600"') +
          texto(x + 28, y, TEXTO_MIN, T.texto, limpia(pz.titulo, 38), ' font-weight="600"') +
          texto(
            x + 28 + Math.min([...limpia(pz.titulo, 38)].length, 39) * 6.9 + 10,
            y,
            TEXTO_MIN,
            T.textoSec,
            `${pz.nivel} ${ETIQUETAS[pz.nivel]} · ${nota}`,
          )
        );
      })
      .join('');
  }

  const rootRole = grupo ? 'group' : 'img';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ANCHO} ${f(alto)}" width="${ANCHO}" height="${f(alto)}" lang="${lang}" role="${rootRole}" aria-labelledby="${idp}t ${idp}d" data-vista="2d" data-perfil="${perfil.id}">` +
    `<title id="${idp}t">Vista 2D de perfil de ${nombreReplica}</title>` +
    `<desc id="${idp}d">${escapa(`Esquema sin cotas. ${lectura}`)}</desc>` +
    defsGlobales(idp, ANCHO, ALTO_ESCENA, T).replace('</defs>', `${sueloDef}${defsPiezas.join('')}</defs>`) +
    fondo +
    marcas +
    cabecera +
    pie +
    lejanas +
    baseGrupo +
    `<rect x="0" y="0" width="${ANCHO}" height="${ALTO_ESCENA}" fill="url(#${idp}neblina)" pointer-events="none"/>` +
    cercanas +
    leyendaSvg +
    `</svg>`;

  const pieces: PiezaRenderizada[] = piezas.map((pz) => ({
    slug: pz.slug,
    nodoId: pz.nodoId,
    slotKey: pz.slotKey,
    titulo: pz.titulo,
    nivel: pz.nivel,
    etiqueta: ETIQUETAS[pz.nivel],
    ilustrada: pz.markup !== null,
    bbox: { x: redondea(pz.caja.x), y: redondea(pz.caja.y), w: redondea(pz.caja.w), h: redondea(pz.caja.h) },
    capa: pz.capa,
  }));
  return { svg, pieces, avisos };
}

const PERFIL_IDS: readonly string[] = ['ar', 'ak', 'generico'];

function prefijoValido(s: string): boolean {
  if (s.length === 0 || s.length > 24) return false;
  for (const ch of s) {
    const ok = (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch === '-';
    if (!ok) return false;
  }
  return (s[0] ?? '') >= 'a' && (s[0] ?? '') <= 'z';
}
