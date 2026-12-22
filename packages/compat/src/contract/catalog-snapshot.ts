// Instantánea del catálogo de UNA plataforma (ADR-0015 §3): todo lo que el motor y la interfaz necesitan, sin más
// consultas. Honestidad (principios 1-3): una cota o una regla sin fuente no existe; lo desconocido es `null` + bandera;
// el nivel de fidelidad y la disponibilidad de cada vista (2D/3D) van pieza a pieza y nunca se disfrazan (ADR-0016).
import * as z from 'zod/mini';
import { VerdictSchema } from '../verdict.ts';
import { CatalogEpochSchema } from './build-tree.ts';
import {
  FactConfidenceSchema,
  factShape,
  HttpsUrlSchema,
  IsoDateSchema,
  type ParseResult,
  parseWith,
  SlotKeySchema,
  SlugSchema,
} from './common.ts';

export const SNAPSHOT_SCHEMA_VERSION = 1 as const;

const Text = (max: number) => z.string().check(z.trim(), z.minLength(1), z.maxLength(max));
export const FidelityLevelSchema = z.enum(['T0', 'T1', 'T2', 'T3']);
export const FidelityLabelSchema = z.enum(['ilustrativa', 'aproximada', 'verificada']);

/** Etiqueta visible de un nivel (ADR-0011 §4). Copia mínima de `fidelityLabel` de domain: compat no depende de domain. */
const etiquetaDe = (l: z.infer<typeof FidelityLevelSchema>) =>
  l === 'T0' ? 'ilustrativa' : l === 'T3' ? 'verificada' : 'aproximada';

/**
 * Activo que respalda una vista. El nivel y la licencia son LOS DE ESE ACTIVO: la etiqueta que se enseña es siempre la de la
 * vista activa, no la de la ficha. CC-BY/CC0 llevan su atribución exacta (ADR-0016 §3); `derivation` dice qué se modificó.
 */
const activoShape = {
  level: FidelityLevelSchema,
  license: z.enum(['own', 'ceded', 'cc0', 'cc-by']),
  attribution: z.nullable(Text(300)),
  derivation: z.nullable(Text(300)),
} as const;
const atribuida = (a: { license: string; attribution: string | null }) =>
  !(a.license === 'cc-by' || a.license === 'cc0') || a.attribution !== null;
const MSG_ATRIBUCION = 'Una licencia CC exige su atribución';

/** 2D: `esquematica` (la silueta T0 propia, siempre disponible) o `render` (hay un render 2D publicable). */
export const View2dSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('esquematica'), level: z.literal('T0') }),
  z.strictObject({ kind: z.literal('render'), ...activoShape }).check(z.refine(atribuida, MSG_ATRIBUCION)),
]);
/** 3D: `preview` (solo fuera de producción) o `publica`; `ninguna` si no hay: no se «aproxima» con un modelo ajeno. */
export const View3dSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('ninguna') }),
  z.strictObject({ kind: z.enum(['preview', 'publica']), ...activoShape }).check(z.refine(atribuida, MSG_ATRIBUCION)),
]);

const RefSource = z.strictObject({ url: HttpsUrlSchema, checkedOn: IsoDateSchema, confidence: FactConfidenceSchema });
/** Una fuente que no es primaria verificada nunca da confianza alta (ADR-0016 §6). */
const sinConfianzaAltaSinVerificar = (x: { status: string; source: { confidence: string } | null }) =>
  x.status === 'verified' ? x.source !== null : x.source?.confidence !== 'high';
const MSG_FUENTE = 'Verificada exige fuente; sin verificar no puede tener confianza alta';

const SubjectKindSchema = z.enum(['interface', 'platform', 'part_family', 'part', 'replica']);

/** Cota con fuente. Mismas reglas que `dimensions_honest_ck` de la base y `DimensionSchema` de domain. */
export const SnapshotDimensionSchema = z
  .strictObject({
    subjectType: SubjectKindSchema,
    subjectSlug: SlugSchema,
    key: Text(80),
    value: z.nullable(z.number().check(z.nonnegative())),
    min: z.nullable(z.number().check(z.nonnegative())),
    max: z.nullable(z.number().check(z.nonnegative())),
    unit: z.enum(['mm', 'count']),
    status: z.enum(['verified', 'cited', 'pending']),
    sources: z.array(HttpsUrlSchema).check(z.maxLength(8)),
    confidence: z.nullable(FactConfidenceSchema),
    checkedOn: z.nullable(IsoDateSchema),
  })
  .check(
    z.superRefine((d, ctx) => {
      const sinDato = d.value === null && d.min === null && d.max === null;
      if (d.status === 'pending') {
        if (!sinDato || d.confidence !== null || d.checkedOn !== null || d.sources.length > 0)
          ctx.addIssue({ code: 'custom', message: 'Una cota pendiente no lleva valor, fuente, confianza ni fecha' });
      } else if (sinDato || d.confidence === null || d.checkedOn === null || d.sources.length === 0) {
        ctx.addIssue({ code: 'custom', message: 'Una cota conocida exige valor, fuente, confianza y fecha' });
      }
      if (d.min !== null && d.max !== null && d.min > d.max)
        ctx.addIssue({ code: 'custom', message: 'El mínimo no puede superar al máximo' });
    }),
  );

export const SnapshotInterfaceSchema = z
  .strictObject({
    slug: SlugSchema,
    name: Text(120),
    kind: z.nullable(Text(60)),
    /** `proposed`/`pending`: sin ficha verificada; el motor lo trata como dato débil. */
    status: z.enum(['verified', 'pending', 'proposed']),
    source: z.nullable(RefSource),
  })
  .check(z.refine(sinConfianzaAltaSinVerificar, MSG_FUENTE));

const ViewsShape = { view2d: View2dSchema, view3d: View3dSchema } as const;

const fidelidadCoherente = (x: { level: z.infer<typeof FidelityLevelSchema>; fidelity: string }) =>
  x.fidelity === etiquetaDe(x.level);
const MSG_FIDELIDAD = 'La etiqueta de fidelidad no corresponde al nivel';

export const SnapshotPartSchema = z.strictObject({
  slug: SlugSchema,
  name: Text(160),
  kind: z.enum(['part', 'accessory', 'consumable']),
  familySlug: z.nullable(SlugSchema),
  level: FidelityLevelSchema,
  fidelity: FidelityLabelSchema,
  ...ViewsShape,
  isDemo: z.boolean(),
  /** Orientativo: no tiene fuente propia. El motor decide con `mounts`, `slots`, `adapters` y `overrides`, nunca con esto. */
  interfaces: z
    .array(z.strictObject({ interfaceSlug: SlugSchema, role: z.enum(['offers', 'requires']) }))
    .check(z.maxLength(32)),
});
export const SnapshotPartChecked = SnapshotPartSchema.check(z.refine(fidelidadCoherente, MSG_FIDELIDAD));

export const SnapshotReplicaBase = z.strictObject({
  slug: SlugSchema,
  name: Text(160),
  brand: z.nullable(Text(80)),
  mechanism: z.nullable(Text(40)),
  level: FidelityLevelSchema,
  fidelity: FidelityLabelSchema,
  ...ViewsShape,
  isDemo: z.boolean(),
  source: z.nullable(z.strictObject({ url: HttpsUrlSchema, checkedOn: IsoDateSchema })),
});
export const SnapshotReplicaSchema = SnapshotReplicaBase.check(z.refine(fidelidadCoherente, MSG_FIDELIDAD));

const ownerShape = z.strictObject({ type: z.enum(['platform', 'part']), slug: SlugSchema });

const Fraccion = z.number().check(z.minimum(0), z.maximum(1));

export const SnapshotSlotSchema = z.strictObject({
  owner: ownerShape,
  /**
   * Ámbito de réplica (opcional, solo con dueño `platform`). Una plataforma agrupa réplicas que difieren en lo que
   * importa (rosca de boca CCW frente a CW): un hecho que no vale para TODAS no puede colgar de la plataforma. Con este
   * campo la ranura vale solo para esa réplica y sustituye a la de plataforma de la misma clave. La base aún no lo
   * guarda (una migración aditiva lo hará): hasta entonces `construirSnapshot` nunca lo emite.
   */
  replicaSlug: z.optional(SlugSchema),
  slotKey: SlotKeySchema,
  acceptsInterface: SlugSchema,
  cardinality: z.enum(['one', 'many']),
  required: z.boolean(),
  /** Posición esquemática normalizada (0-1) para la vista 2D; `ilustrativa` salvo que la cite una fuente. */
  position: z.nullable(z.strictObject({ x: Fraccion, y: Fraccion })),
  positionStatus: z.enum(['ilustrativa', 'citada']),
  ...factShape,
});

export const SnapshotMountSchema = z.strictObject({
  partSlug: SlugSchema,
  slotClass: SlotKeySchema,
  requiresInterface: SlugSchema,
  /** Ranuras de raíl que ocupa; `null` = desconocido (nunca se supone). */
  railFootprintSlots: z.nullable(z.int().check(z.minimum(1), z.maximum(999))),
  ...factShape,
});

export const SnapshotAdapterSchema = z
  .strictObject({
    fromInterface: SlugSchema,
    toInterface: SlugSchema,
    partSlug: SlugSchema,
    ...factShape,
  })
  .check(z.refine((a) => a.fromInterface !== a.toInterface, 'Un adaptador cambia de interfaz'));

export const SnapshotOverrideSchema = z.strictObject({
  partSlug: SlugSchema,
  target: z.strictObject({ type: z.enum(['platform', 'replica', 'part']), slug: SlugSchema }),
  slotKey: z.nullable(SlotKeySchema),
  verdict: VerdictSchema,
  reason: Text(500),
  ...factShape,
});

/**
 * Equivalencia declarada entre interfaces y DIRECCIONAL (p. ej. una ranura Picatinny acepta una pieza Weaver, no al
 * revés): «una ranura que ofrece `slotInterface` acepta una pieza que requiere `partInterface`». Sin transitividad.
 * Opcional y hoy sin tabla en la base: ninguna equivalencia tiene aún fuente primaria (principio 2).
 */
export const SnapshotEquivalenceSchema = z
  .strictObject({ slotInterface: SlugSchema, partInterface: SlugSchema, ...factShape })
  .check(z.refine((e) => e.slotInterface !== e.partInterface, 'Una equivalencia relaciona dos interfaces distintas'));

/**
 * Exclusión declarada con fuente: «una ranura que ofrece `slotInterface` NO admite una pieza que requiere `partInterface`»
 * (la ficha lo dice expresamente). Es lo único que da `incompatible` por interfaz: que dos normas sean distintas no basta.
 * Opcional y hoy sin tabla en la base.
 */
export const SnapshotExclusionSchema = SnapshotEquivalenceSchema;

const unico = (items: readonly string[]) => new Set(items).size === items.length;

export const CatalogSnapshotSchema = z
  .strictObject({
    schemaVersion: z.literal(SNAPSHOT_SCHEMA_VERSION),
    catalogEpoch: CatalogEpochSchema,
    platform: z.strictObject({
      slug: SlugSchema,
      name: Text(160),
      mechanisms: z.array(Text(40)).check(z.maxLength(16)),
      isDemo: z.boolean(),
      source: z.nullable(RefSource),
    }),
    replicas: z.array(SnapshotReplicaSchema).check(z.maxLength(500)),
    parts: z.array(SnapshotPartChecked).check(z.maxLength(5000)),
    interfaces: z.array(SnapshotInterfaceSchema).check(z.maxLength(500)),
    dimensions: z.array(SnapshotDimensionSchema).check(z.maxLength(20000)),
    slots: z.array(SnapshotSlotSchema).check(z.maxLength(5000)),
    mounts: z.array(SnapshotMountSchema).check(z.maxLength(5000)),
    adapters: z.array(SnapshotAdapterSchema).check(z.maxLength(2000)),
    overrides: z.array(SnapshotOverrideSchema).check(z.maxLength(2000)),
    /** Opcional (B2): ausente = ninguna equivalencia declarada. Añadirlo no cambia `schemaVersion`. */
    interfaceEquivalences: z.optional(z.array(SnapshotEquivalenceSchema).check(z.maxLength(500))),
    interfaceExclusions: z.optional(z.array(SnapshotExclusionSchema).check(z.maxLength(500))),
  })
  .check(
    z.superRefine((s, ctx) => {
      const fail = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
      if (!unico(s.replicas.map((r) => r.slug))) fail(['replicas'], 'Slug de réplica repetido');
      if (!unico(s.parts.map((p) => p.slug))) fail(['parts'], 'Slug de pieza repetido');
      if (!unico(s.interfaces.map((i) => i.slug))) fail(['interfaces'], 'Slug de interfaz repetido');
      const ifaces = new Set(s.interfaces.map((i) => i.slug));
      const parts = new Set(s.parts.map((p) => p.slug));
      const replicas = new Set(s.replicas.map((r) => r.slug));
      s.dimensions.forEach((d, i) => {
        const ok =
          d.subjectType === 'platform'
            ? d.subjectSlug === s.platform.slug
            : d.subjectType === 'replica'
              ? replicas.has(d.subjectSlug)
              : d.subjectType === 'part'
                ? parts.has(d.subjectSlug)
                : d.subjectType === 'interface'
                  ? ifaces.has(d.subjectSlug)
                  : true;
        if (!ok) fail(['dimensions', i, 'subjectSlug'], 'El sujeto de la cota no está en el snapshot');
      });
      s.parts.forEach((p, i) => {
        p.interfaces.forEach((x, j) => {
          if (!ifaces.has(x.interfaceSlug)) fail(['parts', i, 'interfaces', j], 'Interfaz desconocida en el snapshot');
        });
      });
      s.slots.forEach((x, i) => {
        if (!ifaces.has(x.acceptsInterface)) fail(['slots', i, 'acceptsInterface'], 'Interfaz desconocida');
        const ok = x.owner.type === 'platform' ? x.owner.slug === s.platform.slug : parts.has(x.owner.slug);
        if (!ok) fail(['slots', i, 'owner'], 'El dueño de la ranura no está en el snapshot');
        if (x.replicaSlug !== undefined && (x.owner.type !== 'platform' || !replicas.has(x.replicaSlug)))
          fail(['slots', i, 'replicaSlug'], 'El ámbito de réplica exige dueño plataforma y una réplica del snapshot');
      });
      s.mounts.forEach((x, i) => {
        if (!parts.has(x.partSlug)) fail(['mounts', i, 'partSlug'], 'Pieza desconocida');
        if (!ifaces.has(x.requiresInterface)) fail(['mounts', i, 'requiresInterface'], 'Interfaz desconocida');
      });
      s.adapters.forEach((x, i) => {
        if (!parts.has(x.partSlug)) fail(['adapters', i, 'partSlug'], 'Pieza desconocida');
        if (!ifaces.has(x.fromInterface) || !ifaces.has(x.toInterface)) fail(['adapters', i], 'Interfaz desconocida');
      });
      for (const [name, list] of [
        ['interfaceEquivalences', s.interfaceEquivalences],
        ['interfaceExclusions', s.interfaceExclusions],
      ] as const)
        list?.forEach((x, i) => {
          if (!ifaces.has(x.slotInterface) || !ifaces.has(x.partInterface)) fail([name, i], 'Interfaz desconocida');
        });
      s.overrides.forEach((x, i) => {
        if (!parts.has(x.partSlug)) fail(['overrides', i, 'partSlug'], 'Pieza desconocida');
        const t = x.target;
        const ok =
          t.type === 'platform'
            ? t.slug === s.platform.slug
            : t.type === 'replica'
              ? replicas.has(t.slug)
              : parts.has(t.slug);
        if (!ok) fail(['overrides', i, 'target'], 'El sujeto de la excepción no está en el snapshot');
      });
    }),
  );
export type CatalogSnapshot = z.infer<typeof CatalogSnapshotSchema>;
export type CatalogSnapshotBody = Omit<CatalogSnapshot, 'catalogEpoch'>;

/** Valida un snapshot recibido (por ejemplo, el que baja el cliente). No lanza. */
export const parseCatalogSnapshot = (input: unknown): ParseResult<CatalogSnapshot> =>
  parseWith(CatalogSnapshotSchema, input);

/**
 * JSON canónico: claves ordenadas, sin espacios. Mismo contenido ⇒ mismos bytes, en cualquier motor: es lo que hace
 * estable el `catalogEpoch` (y con él el ETag y las URL compartidas). Solo admite JSON (nada de `undefined` ni funciones).
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new RangeError('Número no finito');
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

/** `catalogEpoch`: los 16 primeros hex del SHA-256 del cuerpo canónico (sin el propio epoch ni fechas de generación). */
export async function catalogEpochOf(body: CatalogSnapshotBody): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJson(body));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
