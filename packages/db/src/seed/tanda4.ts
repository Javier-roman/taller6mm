// `catalogo/semilla-pistolas-tanda4.json` (B5, tanda 4): réplicas y accesorios de las pistolas de gas Hi-Capa, Glock 17/19
// y P226 con ficha del fabricante. Va en su propio archivo para no tocar el formato de las otras tandas: cada cota dice su
// `estado` (`verified` si la fuente es el dominio oficial de la marca; sin `estado` es «citada»; `pending` si no hay valor)
// y la semilla trae las interfaces y familias de pieza propias de la tanda (así no se toca el catálogo compartido).
import { z } from 'zod';
import { FamiliasFileSchema, InterfacesFileSchema, type RawCatalog, type SemillaM4Tanda1 } from './sources.ts';

const Fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Confianza = z.enum(['alta', 'media', 'baja']);
const FuenteSemilla = z.object({ url: z.string().url().startsWith('https://'), fecha_consulta: Fecha });

const CotaTanda4 = z
  .object({
    clave: z.string().min(1),
    valor: z.number().nonnegative().nullable(),
    unidad: z.enum(['mm', 'in', 'count']),
    estado: z.enum(['verified', 'pending']).optional(),
    fuente: z.string().url().startsWith('https://').nullable(),
    fecha_consulta: Fecha.nullable(),
    confianza: Confianza.nullable(),
    nota: z.string().nullable(),
  })
  .superRefine((c, ctx) => {
    if (c.valor !== null && (!c.fuente || !c.fecha_consulta || !c.confianza))
      ctx.addIssue({ code: 'custom', message: `«${c.clave}»: una cota con valor necesita fuente, fecha y confianza` });
    if (c.valor === null && (c.fuente || c.fecha_consulta || c.confianza || (c.estado && c.estado !== 'pending')))
      ctx.addIssue({
        code: 'custom',
        message: `«${c.clave}»: una cota desconocida no lleva fuente ni estado verificado`,
      });
  });

export const SemillaPistolasTanda4Schema = z.object({
  esquema: z.literal('semilla-pistolas-tanda4/v1'),
  titulo: z.string(),
  nota: z.string(),
  generado: Fecha,
  fuentes_descartadas: z.array(z.object({ fuente: z.string(), motivo: z.string() })),
  marcas: z.array(z.string()),
  interfaces_nuevas: InterfacesFileSchema.shape.interfaces.default([]),
  familias_nuevas: FamiliasFileSchema.shape.familias.default([]),
  replicas: z.array(
    z.object({
      id: z.string(),
      plataforma: z.string(),
      marca: z.string(),
      modelo: z.string(),
      mecanismo: z.string().nullable(),
      fuente: FuenteSemilla,
      notas: z.string(),
      cotas: z.array(CotaTanda4),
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
      cotas: z.array(CotaTanda4),
    }),
  ),
});
export type SemillaPistolasTanda4 = z.infer<typeof SemillaPistolasTanda4Schema>;

type Interfaz = z.infer<typeof InterfacesFileSchema>['interfaces'][number];
type Familia = z.infer<typeof FamiliasFileSchema>['familias'][number];

/** Suma la tanda 4 (si el archivo existe) a lo ya leído: réplicas y accesorios, marcas sin repetir, interfaces y familias propias. */
export function conTanda4<S extends { semilla: SemillaM4Tanda1; interfaces: Interfaz[]; familias: Familia[] }>(
  src: S,
  raw: RawCatalog,
): S {
  if (raw.semillaPistolasTanda4 === undefined) return src;
  const t4 = SemillaPistolasTanda4Schema.parse(raw.semillaPistolasTanda4);
  return {
    ...src,
    semilla: {
      ...src.semilla,
      marcas: [...new Set([...src.semilla.marcas, ...t4.marcas])],
      replicas: [...src.semilla.replicas, ...t4.replicas],
      accesorios: [...src.semilla.accesorios, ...t4.accesorios],
    },
    interfaces: [...src.interfaces, ...t4.interfaces_nuevas],
    familias: [...src.familias, ...t4.familias_nuevas],
  };
}
