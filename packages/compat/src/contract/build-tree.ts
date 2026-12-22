// Árbol del build v1 (ADR-0015 §3, docs/03 §4). Las piezas se referencian por SLUG estable, nunca por ordinal (ADR-0012):
// un build guardado o compartido sigue siendo válido aunque el catálogo crezca. La posición en un raíl es un índice de
// ranura (`railSlotIndex`), no milímetros: los mm solo se muestran si la interfaz tiene cota citada (ADR-0011, ADR-0016 §5).
import { z } from 'zod';
import { type ParseResult, parseWith, SlotKeySchema, SlugSchema, UlidSchema } from './common.ts';

export const BUILD_SCHEMA_VERSION = 1 as const;
/** Tope de nodos: acota el trabajo del motor y el tamaño de la URL compartible. */
export const MAX_BUILD_NODES = 128;

/** Huella del contenido del catálogo con el que se hizo el build (`catalogEpochOf`): 16 hex. */
export const CatalogEpochSchema = z.string().regex(/^[0-9a-f]{16}$/, 'catalogEpoch no válido');

export const PlacementSchema = z.strictObject({
  /** Índice (desde 0) de la ranura de raíl donde empieza la pieza; el paso real vive en la interfaz. */
  railSlotIndex: z.int().min(0).max(999).optional(),
  flipped: z.boolean().optional(),
});

export const BuildNodeSchema = z.strictObject({
  id: UlidSchema,
  /** `root` = la réplica; si no, el id de otro nodo. */
  parentId: z.union([z.literal('root'), UlidSchema]),
  /** Ranura del padre donde se monta. */
  slotKey: SlotKeySchema,
  partSlug: SlugSchema,
  placement: PlacementSchema.optional(),
  /** «Ya la tengo»: la excluye de la lista de la compra (sin precios en el v1). */
  owned: z.boolean().optional(),
});
export type BuildNode = z.infer<typeof BuildNodeSchema>;

export const BuildTreeSchema = z
  .strictObject({
    schemaVersion: z.literal(BUILD_SCHEMA_VERSION),
    catalogEpoch: CatalogEpochSchema,
    root: z.strictObject({ platformSlug: SlugSchema, replicaSlug: SlugSchema }),
    /** Orden estable: un padre siempre va antes que sus hijos. */
    nodes: z.array(BuildNodeSchema).max(MAX_BUILD_NODES),
  })
  .superRefine((tree, ctx) => {
    const vistos = new Set<string>();
    tree.nodes.forEach((n, i) => {
      if (vistos.has(n.id)) ctx.addIssue({ code: 'custom', path: ['nodes', i, 'id'], message: 'Id de nodo repetido' });
      if (n.parentId !== 'root' && !vistos.has(n.parentId))
        ctx.addIssue({
          code: 'custom',
          path: ['nodes', i, 'parentId'],
          message: 'El padre debe existir y aparecer antes que el hijo',
        });
      vistos.add(n.id);
    });
  });
export type BuildTree = z.infer<typeof BuildTreeSchema>;
export type BuildPlacement = z.infer<typeof PlacementSchema>;

/** Valida un build recibido (URL, código, almacenamiento local, mensaje de un socio). No lanza. */
export const parseBuildTree = (input: unknown): ParseResult<BuildTree> => parseWith(BuildTreeSchema, input);
