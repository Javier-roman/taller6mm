// URL compartible del build (docs/03 §4, docs/banco/estado-y-url.md): `#b=<versión>.<carga>`.
//   - Compacta y determinista: mismo árbol ⇒ mismos caracteres. Tabla de cadenas (slugs y ranuras se repiten mucho) +
//     filas numéricas, en JSON y base64url. Sin ids de nodo (se regeneran por posición) ni datos personales.
//   - Versionada: el número antes del punto es el formato de la URL, independiente del `schemaVersion` del build.
//   - Estricta al leer: tope de longitud ANTES de decodificar, alfabeto cerrado, forma validada con Zod, contrato del
//     build validado con `BuildTreeSchema` y forma CANÓNICA obligatoria (re-codificar da exactamente lo recibido), de modo
//     que no hay dos URL para el mismo build ni espacio para colar bytes que el decodificador ignore.
//   - Los errores dicen QUÉ falla y DÓNDE, nunca devuelven el valor recibido.
import {
  type BuildTree,
  CatalogEpochSchema,
  type ContractIssue,
  MAX_BUILD_NODES,
  parseBuildTree,
} from '@taller6mm/compat';
import * as z from 'zod/mini';
import { positionalId } from './ulid.ts';

export const URL_PARAM = 'b';
export const URL_FORMAT_VERSION = 1;
/**
 * Tope de la carga. Cubre el MAYOR build que admite el contrato (128 nodos con slugs y ranuras distintos y de longitud máxima:
 * 28 985 caracteres, medido en un test): con un tope menor el Banco escribía enlaces que luego se negaba a abrir. Un build normal
 * (12 piezas) ocupa menos de 1000.
 */
export const MAX_FRAGMENT_CHARS = 32768;

export type UrlErrorCode = 'vacio' | 'demasiado-grande' | 'formato' | 'version-no-soportada' | 'contrato';
export type DecodeResult =
  | { ok: true; build: BuildTree; version: number }
  | { ok: false; code: UrlErrorCode; issues: ContractIssue[] };

const err = (code: UrlErrorCode, message: string, path = ''): DecodeResult => ({
  ok: false,
  code,
  issues: [{ path, message }],
});

// --- base64url (alfabeto cerrado, sin relleno) --------------------------------------------------------------

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** `null` si hay un carácter fuera del alfabeto o la longitud es imposible (4n+1). */
function fromBase64Url(text: string): Uint8Array | null {
  for (const ch of text) if (!B64.includes(ch)) return null;
  if (text.length % 4 === 1) return null;
  try {
    const bin = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

// --- formato v1 -----------------------------------------------------------------------------------------------

const MAX_STRINGS = 2 + 2 * MAX_BUILD_NODES;
const PayloadV1 = z.tuple([
  CatalogEpochSchema,
  z.array(z.string().check(z.maxLength(80))).check(z.maxLength(MAX_STRINGS)),
  z.int().check(z.minimum(0), z.maximum(MAX_STRINGS)),
  z.int().check(z.minimum(0), z.maximum(MAX_STRINGS)),
  z
    .array(
      z.tuple([
        z.int().check(z.minimum(-1), z.maximum(MAX_BUILD_NODES)), // padre: -1 = raíz, si no, índice de un nodo anterior
        z.int().check(z.minimum(0), z.maximum(MAX_STRINGS)), // ranura (índice en la tabla)
        z.int().check(z.minimum(0), z.maximum(MAX_STRINGS)), // pieza (índice en la tabla)
        z.int().check(z.minimum(-1), z.maximum(999)), // railSlotIndex, -1 = sin posición
        z.int().check(z.minimum(0), z.maximum(3)), // bit 0: owned, bit 1: flipped
      ]),
    )
    .check(z.maxLength(MAX_BUILD_NODES)),
]);
type PayloadV1T = z.infer<typeof PayloadV1>;

function toPayloadV1(build: BuildTree): PayloadV1T {
  const table: string[] = [];
  const index = new Map<string, number>();
  const ref = (s: string) => {
    let i = index.get(s);
    if (i === undefined) {
      i = table.length;
      table.push(s);
      index.set(s, i);
    }
    return i;
  };
  const platform = ref(build.root.platformSlug);
  const replica = ref(build.root.replicaSlug);
  const position = new Map(build.nodes.map((n, i) => [n.id, i]));
  const rows = build.nodes.map((n): PayloadV1T[4][number] => [
    n.parentId === 'root' ? -1 : (position.get(n.parentId) ?? -1),
    ref(n.slotKey),
    ref(n.partSlug),
    n.placement?.railSlotIndex ?? -1,
    (n.owned ? 1 : 0) | (n.placement?.flipped ? 2 : 0),
  ]);
  return [build.catalogEpoch, table, platform, replica, rows];
}

/** Valor del parámetro (`1.<carga>`), sin `#b=`. Lanza solo si el build tiene más nodos que el contrato admite. */
export function encodeBuild(build: BuildTree): string {
  const json = JSON.stringify(toPayloadV1(build));
  return `${URL_FORMAT_VERSION}.${toBase64Url(new TextEncoder().encode(json))}`;
}

/** Fragmento listo para `location.hash`. */
export const buildToFragment = (build: BuildTree): string => `#${URL_PARAM}=${encodeBuild(build)}`;

function fromPayloadV1(p: PayloadV1T): BuildTree | null {
  const [catalogEpoch, table, platform, replica, rows] = p;
  const platformSlug = table[platform];
  const replicaSlug = table[replica];
  if (platformSlug === undefined || replicaSlug === undefined) return null;
  const nodes: BuildTree['nodes'] = [];
  for (const [i, [parent, slot, part, rail, flags]] of rows.entries()) {
    const slotKey = table[slot];
    const partSlug = table[part];
    if (slotKey === undefined || partSlug === undefined) return null;
    if (parent >= i) return null; // el padre va antes que el hijo (y nadie es su propio padre)
    const placement: NonNullable<BuildTree['nodes'][number]['placement']> = {};
    if (rail >= 0) placement.railSlotIndex = rail;
    if (flags & 2) placement.flipped = true;
    nodes.push({
      id: positionalId(i + 1),
      parentId: parent === -1 ? 'root' : positionalId(parent + 1),
      slotKey,
      partSlug,
      ...(Object.keys(placement).length > 0 ? { placement } : {}),
      ...(flags & 1 ? { owned: true } : {}),
    });
  }
  return { schemaVersion: 1, catalogEpoch, root: { platformSlug, replicaSlug }, nodes };
}

/**
 * Decodificadores por versión del formato de URL. Una versión anterior que dejemos de escribir se queda aquí, leyendo y
 * devolviendo un `BuildTree` actual (migrado); `decodeBuild` la acepta y quien guarde de nuevo ya escribe la última.
 * Hoy solo existe la 1.
 */
export type UrlDecoder = (payload: string) => DecodeResult;

function decodeV1(payload: string): DecodeResult {
  const bytes = fromBase64Url(payload);
  if (!bytes) return err('formato', 'La carga no es base64url válido');
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return err('formato', 'La carga no es JSON válido');
  }
  const shape = PayloadV1.safeParse(json);
  if (!shape.success)
    return {
      ok: false,
      code: 'formato',
      issues: shape.error.issues.slice(0, 20).map((i) => ({ path: i.path.join('.'), message: 'Estructura no válida' })),
    };
  const tree = fromPayloadV1(shape.data);
  if (!tree) return err('formato', 'Referencias fuera de la tabla o padre no anterior');
  const valid = parseBuildTree(tree);
  if (!valid.ok) return { ok: false, code: 'contrato', issues: valid.issues };
  // Canónica: una sola URL por build. Rechaza espacios en el JSON, tablas reordenadas o con cadenas sin usar…
  if (encodeBuild(valid.value) !== `1.${payload}`) return err('formato', 'La URL no está en forma canónica');
  return { ok: true, build: valid.value, version: 1 };
}

export const URL_DECODERS: Readonly<Record<number, UrlDecoder>> = { 1: decodeV1 };

/** Lee el valor del parámetro (`1.<carga>`). No lanza, sea cual sea la entrada. */
export function decodeBuild(
  value: string,
  decoders: Readonly<Record<number, UrlDecoder>> = URL_DECODERS,
): DecodeResult {
  if (typeof value !== 'string' || value.length === 0) return err('vacio', 'No hay build en la URL');
  if (value.length > MAX_FRAGMENT_CHARS) return err('demasiado-grande', 'La URL del build es demasiado larga');
  const dot = value.indexOf('.');
  const versionText = dot === -1 ? '' : value.slice(0, dot);
  // Solo dígitos y de 1 a 3: nada de signos, exponentes ni espacios que `Number()` aceptaría. Sin ceros delante (forma canónica).
  if (versionText.length > 1 && versionText.startsWith('0')) return err('formato', 'Versión del formato no canónica');
  if (versionText.length < 1 || versionText.length > 3 || [...versionText].some((c) => c < '0' || c > '9'))
    return err('formato', 'Falta la versión del formato');
  const version = Number(versionText);
  const decoder = Object.hasOwn(decoders, version) ? decoders[version] : undefined;
  if (!decoder) return err('version-no-soportada', 'Esta URL se creó con una versión del Banco que no conozco');
  return decoder(value.slice(dot + 1));
}

/**
 * Lee un `location.hash` completo (`#b=…`). Solo se admite ESE parámetro: cualquier otra cosa en el fragmento (otros
 * parámetros, `&`, texto suelto) se rechaza en vez de interpretarse a medias.
 */
export function readFragment(hash: string): DecodeResult {
  if (typeof hash !== 'string' || hash.length === 0 || hash === '#') return err('vacio', 'No hay build en la URL');
  if (hash.length > MAX_FRAGMENT_CHARS + 8) return err('demasiado-grande', 'La URL del build es demasiado larga');
  const prefix = `#${URL_PARAM}=`;
  if (!hash.startsWith(prefix)) return err('formato', 'El fragmento no es un build');
  return decodeBuild(hash.slice(prefix.length));
}

/**
 * Migración de un build ya parseado de JSON (almacenamiento local, mensaje de un socio) desde un `schemaVersion` anterior.
 * `migrations[n]` convierte la versión n en la n+1. Hoy solo existe la 1, así que no hay migraciones: una versión más NUEVA
 * que la nuestra se rechaza (`version-no-soportada`) en vez de intentar adivinarla, y una desconocida también.
 */
export type BuildMigration = (raw: Record<string, unknown>) => Record<string, unknown>;
export type MigrateResult =
  | { ok: true; build: BuildTree; migratedFrom: number | null }
  | { ok: false; code: 'version-no-soportada' | 'contrato'; issues: ContractIssue[] };

export function migrateBuild(
  raw: unknown,
  migrations: Readonly<Record<number, BuildMigration>> = {},
  current = 1,
): MigrateResult {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    return { ok: false, code: 'contrato', issues: [{ path: '', message: 'El build debe ser un objeto' }] };
  let cur: Record<string, unknown> = { ...(raw as Record<string, unknown>) };
  const from = cur['schemaVersion'];
  if (typeof from !== 'number' || !Number.isInteger(from) || from < 0 || from > current)
    return {
      ok: false,
      code: 'version-no-soportada',
      issues: [{ path: 'schemaVersion', message: 'Versión de build no soportada' }],
    };
  let v = from;
  while (v < current) {
    const step = Object.hasOwn(migrations, v) ? migrations[v] : undefined;
    if (!step)
      return {
        ok: false,
        code: 'version-no-soportada',
        issues: [{ path: 'schemaVersion', message: 'No hay migración desde esta versión' }],
      };
    cur = { ...step(cur), schemaVersion: v + 1 };
    v += 1;
  }
  const valid = parseBuildTree(cur);
  if (!valid.ok) return { ok: false, code: 'contrato', issues: valid.issues };
  return { ok: true, build: valid.value, migratedFrom: from === current ? null : from };
}
