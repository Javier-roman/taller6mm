// Configuración de un socio (tienda) del configurador embebido (ADR-0015 §3 y §6-7): tema por tokens, orígenes que pueden
// incrustarlo, mapa pieza → SKU/URL propio y textos. Se guarda como archivo versionado (`socios/<id>.json`) y se valida al arrancar.
// Seguridad: los orígenes alimentan `frame-ancestors`, así que son una lista cerrada SIN comodines; el tema solo admite colores
// `#rrggbb` en claves enumeradas (un valor libre sería un vector de inyección de CSS dentro del iframe).
import * as z from 'zod/mini';
import { HttpsUrlSchema, OriginSchema, type ParseResult, parseWith, SlugSchema } from './common.ts';

export const PARTNER_SCHEMA_VERSION = 1 as const;
export const MAX_PARTNER_ORIGINS = 10;
export const MAX_PARTNER_SKUS = 5000;

const HexColor = z.string().check(z.regex(/^#[0-9a-fA-F]{6}$/, 'Color #rrggbb'));

/** Tokens de tema que un socio puede cambiar; el resto del diseño es nuestro (packages/ui). */
export const THEME_TOKEN_KEYS = ['surface', 'text', 'textMuted', 'accent', 'accentText', 'border'] as const;
export type ThemeTokenKey = (typeof THEME_TOKEN_KEYS)[number];

function luminance(hex: string): number {
  const canal = (i: number) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
}

/** Relación de contraste WCAG entre dos colores `#rrggbb`. */
export function contrastRatio(a: string, b: string): number {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export const ThemeSchema = z
  .strictObject({
    surface: z.optional(HexColor),
    text: z.optional(HexColor),
    textMuted: z.optional(HexColor),
    accent: z.optional(HexColor),
    accentText: z.optional(HexColor),
    border: z.optional(HexColor),
  })
  .check(
    z.superRefine((t, ctx) => {
      // WCAG 2.2 AA (texto normal, 4,5:1) en los pares que el socio fija enteros.
      const pares: [ThemeTokenKey, ThemeTokenKey][] = [
        ['text', 'surface'],
        ['textMuted', 'surface'],
        ['accentText', 'accent'],
      ];
      for (const [fg, bg] of pares) {
        const a = t[fg];
        const b = t[bg];
        if (a && b && contrastRatio(a, b) < 4.5)
          ctx.addIssue({
            code: 'custom',
            path: [fg],
            message: `Contraste insuficiente (AA 4,5:1) entre ${fg} y ${bg}`,
          });
      }
    }),
  );
export type PartnerTheme = z.infer<typeof ThemeSchema>;

function sinControlNiMarcas(s: string): boolean {
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    if (c < 0x20 || c === 0x7f || ch === '<' || ch === '>') return false;
  }
  return true;
}
/** Texto visible: acotado, una línea, sin caracteres de control ni `<`/`>` (se pinta como texto, nunca como HTML). */
const Texto = (max: number) =>
  z.string().check(z.trim(), z.minLength(1), z.maxLength(max), z.refine(sinControlNiMarcas, 'Texto no admitido'));

export const PartnerSkuSchema = z.strictObject({
  sku: Texto(64),
  url: HttpsUrlSchema,
  /** Texto del botón de compra («Ver en Tienda X»). */
  label: Texto(40),
});

export const PartnerConfigSchema = z
  .strictObject({
    schemaVersion: z.literal(PARTNER_SCHEMA_VERSION),
    id: SlugSchema,
    name: Texto(80),
    /** Lista cerrada de orígenes que pueden incrustar el Banco (`frame-ancestors`). Sin comodines, ≥ 1. */
    allowedOrigins: z.array(OriginSchema).check(z.minLength(1), z.maxLength(MAX_PARTNER_ORIGINS)),
    theme: z._default(ThemeSchema, {}),
    /** Slug de pieza → SKU y URL del socio. Una pieza sin entrada no muestra botón de compra. */
    skus: z._default(z.record(SlugSchema, PartnerSkuSchema), {}),
    texts: z._default(
      z.strictObject({
        title: z.optional(Texto(80)),
        intro: z.optional(Texto(240)),
        shopLabel: z.optional(Texto(40)),
      }),
      {},
    ),
    /** Plataformas que el socio ofrece; ausente = todas las publicadas (vacía no vale: sería ambigua). */
    platforms: z.optional(z.array(SlugSchema).check(z.minLength(1), z.maxLength(16))),
  })
  .check(
    z.superRefine((p, ctx) => {
      if (new Set(p.allowedOrigins).size !== p.allowedOrigins.length)
        ctx.addIssue({ code: 'custom', path: ['allowedOrigins'], message: 'Origen repetido' });
      if (Object.keys(p.skus).length > MAX_PARTNER_SKUS)
        ctx.addIssue({ code: 'custom', path: ['skus'], message: 'Demasiados SKU' });
    }),
  );
export type PartnerConfig = z.infer<typeof PartnerConfigSchema>;

/** Valida el archivo de un socio. No lanza. */
export const parsePartnerConfig = (input: unknown): ParseResult<PartnerConfig> => parseWith(PartnerConfigSchema, input);
