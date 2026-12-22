// Protocolo `postMessage` v1 entre el iframe del Banco y la página del socio (ADR-0015 §5). Todo mensaje lleva
// `{origen: 'taller6mm-banco', v: 1}` y un `type`. Quien recibe valida con estos esquemas Y comprueba `event.origin` /
// `event.source`; lo que no encaja se IGNORA (sin respuesta, sin error). El `targetOrigin` de quien envía nunca es `*`.
// El socio solo recibe el JSON del build (slugs y veredictos): nada personal.
import * as z from 'zod/mini';
import { BuildVerdictSchema, VerdictSchema } from '../verdict.ts';
import { BuildTreeSchema, CatalogEpochSchema, MAX_BUILD_NODES } from './build-tree.ts';
import { FactConfidenceSchema, HttpsUrlSchema, type ParseResult, parseWith, SlugSchema, UlidSchema } from './common.ts';
import { ThemeSchema } from './partner-config.ts';

export const EMBED_ORIGIN_TAG = 'taller6mm-banco' as const;
export const EMBED_PROTOCOL_VERSION = 1 as const;
/** Altura máxima admitida en `resize` (px): un valor absurdo no debe poder desmontar la página del socio. */
export const MAX_EMBED_HEIGHT = 20000;

const envelope = { origen: z.literal(EMBED_ORIGIN_TAG), v: z.literal(EMBED_PROTOCOL_VERSION) } as const;
const Sku = z.string().check(
  z.trim(),
  z.minLength(1),
  z.maxLength(64),
  z.refine((s) => ![...s].some((c) => (c.codePointAt(0) ?? 0) < 0x20 || c === '<' || c === '>'), 'SKU no admitido'),
);

// --- Salientes (Banco → página del socio) ----------------------------------------------------------

export const ReadyMessageSchema = z.strictObject({
  ...envelope,
  type: z.literal('ready'),
  catalogEpoch: CatalogEpochSchema,
  platformSlug: z.nullable(SlugSchema),
});
/** Texto de motivo: una línea, sin caracteres de control ni `<`/`>` (el socio lo pinta como texto, nunca como HTML). */
const Motivo = z.string().check(
  z.trim(),
  z.minLength(1),
  z.maxLength(300),
  z.refine((s) => !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>]/u.test(s), 'Texto no admitido'),
);

/**
 * `reason`, `confidence`, `sources` y `engineVersion` son opcionales (B2): un socio con el v1 original sigue siendo válido.
 * Principio 3: el veredicto sin motivo ni fuente no se explica. Solo viajan datos del catálogo público, nada personal.
 */
export const BuildChangedMessageSchema = z.strictObject({
  ...envelope,
  type: z.literal('build-changed'),
  build: BuildTreeSchema,
  verdict: BuildVerdictSchema,
  engineVersion: z.optional(z.string().check(z.regex(/^\d{1,4}\.\d{1,4}\.\d{1,4}$/, 'Versión no válida'))),
  nodeVerdicts: z
    .array(
      z.strictObject({
        nodeId: UlidSchema,
        verdict: VerdictSchema,
        reason: z.optional(Motivo),
        confidence: z.optional(FactConfidenceSchema),
        sources: z.optional(z.array(HttpsUrlSchema).check(z.maxLength(8))),
      }),
    )
    .check(z.maxLength(MAX_BUILD_NODES)),
});
export const GoToShopMessageSchema = z.strictObject({
  ...envelope,
  type: z.literal('go-to-shop'),
  partSlug: SlugSchema,
  sku: Sku,
  url: HttpsUrlSchema,
});
export const AddToCartMessageSchema = z.strictObject({
  ...envelope,
  type: z.literal('add-to-cart'),
  partSlug: SlugSchema,
  sku: Sku,
  url: HttpsUrlSchema,
});
export const ResizeMessageSchema = z.strictObject({
  ...envelope,
  type: z.literal('resize'),
  height: z.int().check(z.minimum(0), z.maximum(MAX_EMBED_HEIGHT)),
});

export const OutgoingEmbedMessageSchema = z.discriminatedUnion('type', [
  ReadyMessageSchema,
  BuildChangedMessageSchema,
  GoToShopMessageSchema,
  AddToCartMessageSchema,
  ResizeMessageSchema,
]);
export type OutgoingEmbedMessage = z.infer<typeof OutgoingEmbedMessageSchema>;

// --- Entrantes (página del socio → Banco) ----------------------------------------------------------

export const HelloMessageSchema = z.strictObject({ ...envelope, type: z.literal('hello') });
export const SetBuildMessageSchema = z.strictObject({
  ...envelope,
  type: z.literal('set-build'),
  build: BuildTreeSchema,
});
export const SetThemeMessageSchema = z.strictObject({ ...envelope, type: z.literal('set-theme'), theme: ThemeSchema });

export const IncomingEmbedMessageSchema = z.discriminatedUnion('type', [
  HelloMessageSchema,
  SetBuildMessageSchema,
  SetThemeMessageSchema,
]);
export type IncomingEmbedMessage = z.infer<typeof IncomingEmbedMessageSchema>;

export const EmbedMessageSchema = z.union([OutgoingEmbedMessageSchema, IncomingEmbedMessageSchema]);
export type EmbedMessage = z.infer<typeof EmbedMessageSchema>;

export const parseOutgoingEmbedMessage = (input: unknown): ParseResult<OutgoingEmbedMessage> =>
  parseWith(OutgoingEmbedMessageSchema, input);
export const parseIncomingEmbedMessage = (input: unknown): ParseResult<IncomingEmbedMessage> =>
  parseWith(IncomingEmbedMessageSchema, input);
export const parseEmbedMessage = (input: unknown): ParseResult<EmbedMessage> => parseWith(EmbedMessageSchema, input);
