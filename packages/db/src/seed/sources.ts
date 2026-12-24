// Formato de los archivos de `catalogo/` (claves en español, tal como los escriben los agentes y Javi).
// Se validan con Zod antes de sembrar: un archivo que cambie de forma rompe la semilla, no la ensucia.
import { z } from 'zod';

const SpanishConfidence = z.enum(['alta', 'media', 'baja']);
const Estado = z.enum(['verificado', 'pendiente']);
const Fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Fuente = z.object({ url: z.string(), fecha_consulta: Fecha }).nullable();

export const InterfacesFileSchema = z.object({
  interfaces: z.array(
    z.object({
      id: z.string(),
      nombre: z.string(),
      tipo: z.string(),
      descripcion: z.string(),
      cotas: z.array(
        z.object({
          nombre: z.string(),
          valor: z.number(),
          unidad: z.enum(['mm', 'in']),
          fuente: z.string(),
          fecha_consulta: Fecha,
          confianza: SpanishConfidence,
          nota: z.string().nullish(),
        }),
      ),
      estado: Estado,
      fuente: Fuente,
      confianza: SpanishConfidence.nullable(),
      notas: z.string().nullable(),
    }),
  ),
});

export const PlataformasFileSchema = z.object({
  familias: z.array(z.object({ id: z.string(), nombre: z.string() })),
  plataformas: z.array(
    z.object({
      id: z.string(),
      nombre: z.string(),
      familia: z.string(),
      mecanismos: z.array(z.string()),
      fabricantes: z.array(z.string()),
      variantes: z.array(z.string()),
      interfaces: z.array(z.string()),
      /** Matiz por interfaz («según variante»): la relación no tiene fuente; esto no la inventa, la acota. */
      interfaces_notas: z.record(z.string(), z.string()).optional(),
      pozo_cargador: z.string().nullable(),
      estado: Estado,
      fuente: Fuente,
      confianza: SpanishConfidence.nullable(),
      notas: z.string().nullable(),
    }),
  ),
});

export const FamiliasFileSchema = z.object({
  familias: z.array(
    z.object({
      id: z.string(),
      nombre: z.string(),
      grupo: z.string(),
      parametros: z.array(z.string()),
      interfaces: z.array(z.string()),
      aplica_a: z.array(z.string()),
      marcas_ejemplo: z.array(z.string()),
      nivel_esperado: z.enum(['T0', 'T1', 'T2', 'T3']),
      estado: Estado,
      fuente: Fuente,
      confianza: SpanishConfidence.nullable(),
      notas: z.string().nullable(),
    }),
  ),
});

export const CotasFileSchema = z.object({
  cotas: z.array(
    z.object({
      id: z.string(),
      ambito: z.enum(['pieza', 'replica']),
      familia: z.string().nullable(),
      producto: z.string(),
      parametro: z.string(),
      valor: z.number().nullable(),
      valor_min: z.number().nullable(),
      valor_max: z.number().nullable(),
      unidad: z.string(),
      fuentes: z.array(z.string()),
      fecha_consulta: Fecha.nullable(),
      confianza: SpanishConfidence.nullable(),
      estado: z.enum(['verificado', 'citado', 'pendiente']),
      nota: z.string().nullable(),
    }),
  ),
});

/** Piezas generadas (m4-tanda3, ak-piezas, pistolas-piezas, m4-oleada1-*): misma forma en todos. */
export const PiezasFileSchema = z.object({
  generado: Fecha,
  interfaces_nuevas: z.array(z.object({ id: z.string(), descripcion: z.string(), estado: z.string() })).default([]),
  piezas: z.array(
    z.object({
      id: z.string(),
      elemento: z.string().nullable(),
      familia: z.string(),
      sha256_glb: z.string().nullable(),
      parametros: z.record(z.string(), z.unknown()),
      cotas: z.array(
        z.object({
          clave: z.string(),
          valor_mm: z.number().nullable(),
          fuente: z.string(),
          fecha: Fecha.optional(),
          confianza: SpanishConfidence.nullable(),
          desconocido: z.boolean(),
        }),
      ),
      pendientes: z.array(z.unknown()).default([]),
      requiere: z.array(z.string()),
      ofrece: z.array(z.string()),
      nivel_puerta: z.enum(['T0', 'T1', 'T2', 'T3']).nullish(),
      publicable_3d: z.boolean(),
      publicable: z.boolean(),
      nivel_nota: z.string().nullish(),
      es_demo: z.boolean(),
      license_status: z.string(),
      licencia_texto: z.string().nullish(),
    }),
  ),
});

/** `catalogo/nombres-piezas.json`: nombre visible es-ES de cada pieza y qué poses son de qué pieza (C3, B4). */
export const NombresPiezasFileSchema = z.object({
  piezas: z.record(
    z.string(),
    z.object({
      nombre: z.string().min(3),
      pose_de: z.string().optional(),
      pose: z.string().optional(),
    }),
  ),
});

/**
 * `catalogo/semilla-m4-tanda1.json` (Fase 2): réplicas y accesorios con ficha citada de fabricante.
 * Una cota con valor trae fuente https, confianza y fecha; sin esas tres cosas el archivo no valida.
 */
const CotaSemillaCampos = z.object({
  clave: z.string().min(1),
  valor: z.number().nonnegative().nullable(),
  unidad: z.enum(['mm', 'in', 'count']),
  fuente: z.string().url().startsWith('https://').nullable(),
  fecha_consulta: Fecha.nullable(),
  confianza: SpanishConfidence.nullable(),
  nota: z.string().nullable(),
});
/** Reglas comunes a todas las tandas: respaldo completo si hay valor, ninguno si no lo hay, y `verified` solo con confianza alta. */
function validarCota(c: z.infer<typeof CotaSemillaCampos> & { estado: string | null }, ctx: z.RefinementCtx) {
  const conocida = c.valor !== null;
  if (conocida && (!c.fuente || !c.fecha_consulta || !c.confianza))
    ctx.addIssue({ code: 'custom', message: `«${c.clave}»: una cota con valor necesita fuente, fecha y confianza` });
  if (c.estado === 'verified' && c.confianza !== 'alta')
    ctx.addIssue({ code: 'custom', message: `«${c.clave}»: una cota verificada lleva confianza alta` });
  if (!conocida && (c.fuente || c.fecha_consulta || c.confianza))
    ctx.addIssue({
      code: 'custom',
      message: `«${c.clave}»: una cota desconocida no lleva fuente, fecha ni confianza`,
    });
}
const CotaSemilla = CotaSemillaCampos.extend({
  /**
   * Cuánto respalda la fuente la cifra (mismo criterio que `DIMENSION_STATUSES`): `verified` = leída tal cual en la ficha
   * del fabricante del producto; `cited` = fuente pública no oficial, cifra ambigua o sacada de un listado. Explícito en
   * cada cota (no se deduce); la desconocida lleva `null`.
   */
  estado: z.enum(['verified', 'cited']).nullable(),
}).superRefine((c, ctx) => {
  validarCota(c, ctx);
  if (c.valor !== null && !c.estado)
    ctx.addIssue({
      code: 'custom',
      message: `«${c.clave}»: una cota con valor necesita su estado (verified o cited)`,
    });
  if (c.valor === null && c.estado)
    ctx.addIssue({ code: 'custom', message: `«${c.clave}»: una cota desconocida no lleva estado` });
});
/** Tanda 2: igual que la anterior, pero la cota sin valor se marca `pending` en vez de `null`. */
const CotaSemillaT2 = CotaSemillaCampos.extend({ estado: z.enum(['verified', 'cited', 'pending']) }).superRefine(
  (c, ctx) => {
    validarCota(c, ctx);
    if ((c.valor === null) !== (c.estado === 'pending'))
      ctx.addIssue({ code: 'custom', message: `«${c.clave}»: pending es solo para la cota sin valor` });
  },
);
const FuenteSemilla = z.object({ url: z.string().url().startsWith('https://'), fecha_consulta: Fecha });

/**
 * Dominios de la ficha oficial de cada marca (docs/fuentes/marcas.md, grupo A, y las marcas de óptica y linterna de la
 * semilla). Una cota `verified` solo puede citar una URL de estos dominios: si no, es `cited`.
 */
export const DOMINIOS_OFICIALES: Readonly<Record<string, readonly string[]>> = {
  'Tokyo Marui': ['tokyo-marui.co.jp'],
  APS: ['aps-concept.com'],
  Holosun: ['holosun.com'],
  'Vector Optics': ['vectoroptics.com'],
  'Vortex Optics': ['vortexoptics.com'],
  Streamlight: ['streamlight.com'],
  LCT: ['lctairsoft.com'],
};

/** ¿La URL pertenece al dominio oficial de la marca (o a un subdominio suyo)? */
export function esDominioOficial(marca: string, url: string): boolean {
  const host = new URL(url).hostname.toLowerCase();
  return (DOMINIOS_OFICIALES[marca] ?? []).some((d) => host === d || host.endsWith(`.${d}`));
}

/** Forma común de las tandas sin refinar: Zod no permite `omit` sobre un objeto con reglas propias. */
const SemillaTandaBase = z.object({
  esquema: z.literal('semilla-m4-tanda1/v1'),
  generado: Fecha,
  fuentes_descartadas: z.array(z.object({ fuente: z.string(), motivo: z.string() })),
  marcas: z.array(z.string()),
  replicas: z.array(
    z.object({
      id: z.string(),
      plataforma: z.string(),
      marca: z.string(),
      modelo: z.string(),
      mecanismo: z.string().nullable(),
      fuente: FuenteSemilla,
      notas: z.string(),
      cotas: z.array(CotaSemilla),
    }),
  ),
  accesorios: z.array(
    z.object({
      id: z.string(),
      nombre: z.string(),
      familia: z.string(),
      marca: z.string(),
      modelo: z.string(),
      tipo: z.enum(['accessory', 'consumable', 'part']),
      requiere: z.array(z.string()),
      ofrece: z.array(z.string()),
      fuente: FuenteSemilla,
      notas: z.string(),
      cotas: z.array(CotaSemilla),
    }),
  ),
});

/** `verified` solo con fuente del dominio oficial de la marca. */
function exigirDominioOficial(
  semilla: Record<
    'replicas' | 'accesorios',
    readonly {
      id: string;
      marca: string;
      cotas: readonly { clave: string; estado: string | null; fuente: string | null }[];
    }[]
  >,
  ctx: z.RefinementCtx,
): void {
  for (const s of [...semilla.replicas, ...semilla.accesorios])
    for (const c of s.cotas)
      if (c.estado === 'verified' && !(c.fuente && esDominioOficial(s.marca, c.fuente)))
        ctx.addIssue({
          code: 'custom',
          message: `«${s.id}» · «${c.clave}»: verified exige una fuente del dominio oficial de ${s.marca}`,
        });
}

export const SemillaM4Tanda1Schema = SemillaTandaBase.superRefine(exigirDominioOficial);
export type SemillaM4Tanda1 = z.infer<typeof SemillaM4Tanda1Schema>;

/**
 * `catalogo/semilla-ak-tanda1.json` (B5): misma forma que la semilla M4, con otro `esquema` y, opcionalmente,
 * las interfaces y familias de pieza propias de la tanda (así no se toca el catálogo compartido). Se fusiona con la M4.
 */
export const SemillaAkTanda1Schema = SemillaTandaBase.omit({ esquema: true })
  .extend({
    esquema: z.literal('semilla-ak-tanda1/v1'),
    interfaces_nuevas: InterfacesFileSchema.shape.interfaces.default([]),
    familias_nuevas: FamiliasFileSchema.shape.familias.default([]),
  })
  .superRefine(exigirDominioOficial);
export type SemillaAkTanda1 = z.infer<typeof SemillaAkTanda1Schema>;

/**
 * `catalogo/semilla-m4-tanda2.json` (B5 del plan del MVP): solo accesorios (las réplicas son las de la tanda 1), cada
 * cota con su `estado`, y las interfaces que la tanda propone porque no existían en el catálogo (se siembran como
 * `proposed`, con su fuente y confianza, nunca como verificadas).
 */
export const SemillaM4Tanda2Schema = z
  .object({
    esquema: z.literal('semilla-m4-tanda2/v1'),
    titulo: z.string(),
    nota: z.string(),
    generado: Fecha,
    fuentes_descartadas: z.array(z.object({ fuente: z.string(), motivo: z.string() })),
    marcas: z.array(z.string()),
    interfaces_propuestas: z.array(
      z.object({
        id: z.string(),
        nombre: z.string(),
        tipo: z.string(),
        descripcion: z.string(),
        fuente: FuenteSemilla,
        confianza: SpanishConfidence,
        notas: z.string(),
      }),
    ),
    accesorios: z.array(
      z.object({
        id: z.string(),
        nombre: z.string(),
        familia: z.string(),
        marca: z.string(),
        modelo: z.string(),
        tipo: z.enum(['accessory', 'consumable', 'part']),
        requiere: z.array(z.string()),
        ofrece: z.array(z.string()),
        fuente: FuenteSemilla,
        notas: z.string(),
        cotas: z.array(CotaSemillaT2),
      }),
    ),
  })
  .superRefine((s, ctx) => exigirDominioOficial({ replicas: [], accesorios: s.accesorios }, ctx));
export type SemillaM4Tanda2 = z.infer<typeof SemillaM4Tanda2Schema>;

const ClaveRanura = z.string().regex(/^[a-z0-9._]{1,64}$/);
/** Lo que respalda una regla del Banco: sin fuente oficial, fecha y confianza no hay regla. `evidencia` es para quien revisa. */
const reglaCitada = {
  fuentes: z.array(z.string().url().startsWith('https://')).min(1).max(8),
  fecha_consulta: Fecha,
  confianza: SpanishConfidence,
  evidencia: z.string().min(1),
};
const ranuraCitada = {
  clave: ClaveRanura,
  interfaz: z.string(),
  cardinalidad: z.enum(['one', 'many']),
  obligatoria: z.boolean(),
  ...reglaCitada,
};
/**
 * `catalogo/banco-*.json`: cada archivo hace montable a UNA réplica en el Banco. Las ranuras cuelgan de la réplica (tabla
 * `replica_slots`), nunca de su plataforma, que agrupa otras a las que estas fichas no se refieren.
 */
export const SemillaBancoSchema = z.strictObject({
  esquema: z.literal('semilla-banco/v1'),
  titulo: z.string(),
  nota: z.string(),
  generado: Fecha,
  replica: z.string(),
  interfaces_propuestas: SemillaM4Tanda2Schema.shape.interfaces_propuestas,
  accesorios: SemillaM4Tanda2Schema.shape.accesorios,
  ranuras: z.array(z.strictObject(ranuraCitada)).min(1),
  ranuras_pieza: z.array(z.strictObject({ pieza: z.string(), ...ranuraCitada })),
  monturas: z.array(
    z.strictObject({
      pieza: z.string(),
      clase: ClaveRanura,
      interfaz: z.string(),
      /** Ranuras de raíl que ocupa; null = la ficha no lo dice. */
      huella_ranuras: z.int().min(1).nullable(),
      ...reglaCitada,
    }),
  ),
  adaptadores: z.array(z.strictObject({ pieza: z.string(), desde: z.string(), hacia: z.string(), ...reglaCitada })),
  /** `ranura` y `pieza` son interfaces: la que ofrece la ranura no admite la que exige la pieza. */
  exclusiones: z.array(z.strictObject({ ranura: z.string(), pieza: z.string(), ...reglaCitada })),
});
export type SemillaBanco = z.infer<typeof SemillaBancoSchema>;

export type InterfacesFile = z.infer<typeof InterfacesFileSchema>;
export type PlataformasFile = z.infer<typeof PlataformasFileSchema>;
export type FamiliasFile = z.infer<typeof FamiliasFileSchema>;
export type CotasFile = z.infer<typeof CotasFileSchema>;
export type PiezasFile = z.infer<typeof PiezasFileSchema>;

/** Archivos ya leídos (JSON sin validar), indexados por nombre. */
export interface RawCatalog {
  interfaces: unknown;
  plataformas: unknown;
  familias: unknown;
  cotas: unknown;
  nombresPiezas: unknown;
  /** `catalogo/replicas-web-assets.json`: las réplicas con modelo 3D web (preview). */
  replicasWeb: unknown;
  /** nombre del archivo (sin .json) → contenido */
  piezas: Record<string, unknown>;
  /** `catalogo/semilla-m4-tanda1.json`: réplicas y accesorios con ficha citada (Fase 2). */
  semillaM4Tanda1: unknown;
  /** `catalogo/semilla-ak-tanda1.json`: réplicas y accesorios AK con ficha oficial citada (B5). Opcional. */
  semillaAkTanda1?: unknown;
  /** `catalogo/semilla-m4-tanda2.json`: accesorios de la tanda 2 (B5). Opcional: los tests antiguos no la traen. */
  semillaM4Tanda2?: unknown;
  /** `catalogo/semilla-tanda3-mp5-g36-scar.json`: réplicas y accesorios de MP5, G36 y SCAR (B5, tanda 3). Opcional. */
  semillaTanda3?: unknown;
  /** `catalogo/semilla-pistolas-tanda4.json`: pistolas de gas Hi-Capa, Glock y P226 (B5, tanda 4). Opcional. */
  semillaPistolasTanda4?: unknown;
  /** `catalogo/banco-*.json`: ranuras y monturas de cada réplica montable. Citan piezas de las demás tandas. */
  semillasBanco?: unknown[];
}
