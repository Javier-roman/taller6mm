// `catalogo/semilla-tanda3-mp5-g36-scar.json` (B5, tanda 3): réplicas y accesorios de MP5, G36 y SCAR con ficha oficial
// del fabricante. Va en su propio archivo para no tocar el formato de las tandas anteriores: cada cota dice su `estado`
// (`verified` con el dominio oficial de la marca y confianza alta, `cited` si es menor, `pending` si no hay valor), y la semilla puede traer
// las interfaces y familias de pieza que propone (se siembran como `pending`, con fuente y confianza).
import { z } from 'zod';
import { FamiliasFileSchema } from './sources.ts';

const Fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Confianza = z.enum(['alta', 'media', 'baja']);
const FuenteSemilla = z.object({ url: z.string().url().startsWith('https://'), fecha_consulta: Fecha });

/** Dominio oficial de cada marca de la tanda: solo con él una cota puede ir `verified`. */
const HOST_OFICIAL: Record<string, string> = { 'Tokyo Marui': 'www.tokyo-marui.co.jp', LCT: 'www.lctairsoft.com' };

const CotaTanda3 = z
  .object({
    clave: z.string().min(1),
    valor: z.number().nonnegative().nullable(),
    unidad: z.enum(['mm', 'in', 'count']),
    estado: z.enum(['verified', 'cited', 'pending']),
    fuente: z.string().url().startsWith('https://').nullable(),
    fecha_consulta: Fecha.nullable(),
    confianza: Confianza.nullable(),
    nota: z.string().nullable(),
  })
  .superRefine((c, ctx) => {
    if (c.valor !== null && (!c.fuente || !c.fecha_consulta || !c.confianza))
      ctx.addIssue({ code: 'custom', message: `«${c.clave}»: una cota con valor necesita fuente, fecha y confianza` });
    if (c.valor === null && (c.fuente || c.fecha_consulta || c.confianza || c.estado !== 'pending'))
      ctx.addIssue({ code: 'custom', message: `«${c.clave}»: una cota desconocida es pending y no lleva fuente` });
    if (c.valor !== null && c.estado !== (c.confianza === 'alta' ? 'verified' : 'cited'))
      ctx.addIssue({
        code: 'custom',
        message: `«${c.clave}»: con valor es verified si la confianza es alta y cited si es menor`,
      });
  });

/** `verified` solo si la fuente de la cota cuelga del dominio oficial de la marca del sujeto. */
function hostsOficiales(
  s: { id: string; marca: string; cotas: { clave: string; fuente: string | null }[] },
  ctx: z.RefinementCtx,
) {
  const host = HOST_OFICIAL[s.marca];
  if (!host) ctx.addIssue({ code: 'custom', message: `${s.id}: marca sin dominio oficial registrado` });
  for (const c of s.cotas)
    if (c.fuente && new URL(c.fuente).host !== host)
      ctx.addIssue({
        code: 'custom',
        message: `${s.id} · ${c.clave}: la fuente no es del dominio oficial de ${s.marca}`,
      });
}

export const SemillaTanda3Schema = z.object({
  esquema: z.literal('semilla-tanda3/v1'),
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
      confianza: Confianza,
      notas: z.string(),
    }),
  ),
  familias_nuevas: FamiliasFileSchema.shape.familias.default([]),
  replicas: z.array(
    z
      .object({
        id: z.string(),
        plataforma: z.string(),
        marca: z.string(),
        modelo: z.string(),
        mecanismo: z.string().nullable(),
        fuente: FuenteSemilla,
        notas: z.string(),
        cotas: z.array(CotaTanda3),
      })
      .superRefine(hostsOficiales),
  ),
  accesorios: z.array(
    z
      .object({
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
        cotas: z.array(CotaTanda3),
      })
      .superRefine(hostsOficiales),
  ),
});
export type SemillaTanda3 = z.infer<typeof SemillaTanda3Schema>;
