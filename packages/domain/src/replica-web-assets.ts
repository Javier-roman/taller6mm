// Contrato de `catalogo/replicas-web-assets.json`: versiones web (GLB con LOD0/LOD1 y vistas 2D WebP) de las
// réplicas ilustrativas, con su procedencia y la puerta de licencias de docs/05 §5. Presupuestos de docs/05 §4:
// réplica ≤ 1,5 MB y ≤ 60.000 triángulos en LOD0, ≤ 600 KB en LOD1; vista 2D ≤ 150 KB.
import { z } from 'zod';
import { FidelityLevelSchema, fidelityLabel, IsoDateSchema, LicenseStatusSchema } from './catalog.ts';

export const REPLICA_WEB_BUDGETS = {
  lod0Bytes: 1.5 * 1024 * 1024,
  lod0Triangles: 60_000,
  lod1Bytes: 600 * 1024,
  view2dBytes: 150 * 1024,
  minSilhouetteIoU: 0.99,
} as const;

/**
 * Estado de publicación de un activo (ADR-0011, docs/05 §5). `interno`: no sale de casa. `preview`: se ve en el entorno de
 * preview (cerrado a buscadores), con su atribución CC exacta. `publico`: lo único que se sirve en producción; exige la
 * revisión humana de procedencia y que el activo no sea de demostración.
 */
export const PUBLICATION_STATES = ['interno', 'preview', 'publico'] as const;
export const PublicationStateSchema = z.enum(PUBLICATION_STATES);
export type PublicationState = z.infer<typeof PublicationStateSchema>;

/** Revisión humana de procedencia: quién, cuándo y qué comprobó. Sin ella un activo nunca pasa a `publico`. */
export const RevisionHumanaSchema = z.object({
  revisor: z.string().min(1),
  fecha: IsoDateSchema,
  nota: z.string().min(1),
});

/** Marca de las réplicas sin fabricante conocido: `replicas.brand_id` es obligatorio, y lo desconocido se dice, no se inventa. */
export const MARCA_DESCONOCIDA = { id: 'sin-marca', nombre: 'Marca desconocida' } as const;

const Sha256Schema = z.string().regex(/^[0-9a-f]{64}$/, 'SHA-256 en hexadecimal');
const HttpsUrlSchema = z.string().regex(/^https:\/\/\S+$/, 'URL https');
const SlugSchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Slug estable en minúsculas (ADR-0012)');
const IoUSchema = z.object({
  lado: z.number().min(0).max(1),
  planta: z.number().min(0).max(1),
  frente: z.number().min(0).max(1),
});

const LodSchema = z.object({
  archivo: z.string(),
  sha256: Sha256Schema,
  bytes: z.number().int().positive(),
  triangulos: z.number().int().positive(),
  textura_lado_px: z.number().int().positive(),
  iou_silueta_blender: IoUSchema,
  gltf_validator: z.object({ errores: z.number().int(), avisos: z.number().int() }),
  three_gltfloader: z.object({ ok: z.boolean(), error: z.string().nullable() }),
  blender_reimportado: z.object({ errores: z.array(z.string()), iou_silueta: IoUSchema }),
});

const Vista2dSchema = z.object({
  vista: z.enum(['lateral', 'tres-cuartos', 'frontal']),
  archivo: z.string(),
  sha256: Sha256Schema,
  bytes: z.number().int().positive(),
  ancho_px: z.number().int().positive(),
  alto_px: z.number().int().positive(),
});

export const ReplicaWebAssetSchema = z
  .object({
    slug: SlugSchema,
    plataforma: SlugSchema,
    titulo: z.string().min(1),
    /** Nombre corto editorial (el H1 de la ficha): el de la plataforma que imita la silueta, sin marca. */
    nombre_corto: z.string().min(1).max(32),
    /** Entradilla de la ficha: una línea, sin cifras ni afirmaciones de exactitud. */
    descripcion: z.string().min(1).max(75),
    /** Pendientes de revisión humana que no bloquean el esquema (p. ej. dudas de atribución). */
    pendientes: z.array(z.string().min(1)).optional(),
    /** Forma general: decide la proporción del escenario del visor (fusil 2:1, pistola 3:2). */
    forma: z.enum(['fusil', 'pistola']),
    nivel: FidelityLevelSchema,
    etiqueta_fidelidad: z.enum(['ilustrativa', 'aproximada', 'verificada']),
    es_replica_exacta: z.boolean(),
    medidas_verificadas: z.boolean(),
    longitud_mm_verificada: z.number().positive().nullable(),
    aviso: z.string().min(1),
    origen: z.object({
      modelo: z.string().min(1),
      autor: z.string().min(1),
      plataforma: z.string().min(1),
      url_ficha: HttpsUrlSchema,
      url_descarga: HttpsUrlSchema,
      licencia: z.enum(['CC0 1.0', 'CC BY 4.0']),
      url_licencia: HttpsUrlSchema,
      fecha_verificacion: IsoDateSchema,
      verificacion: z.string().min(1),
      sha256: Sha256Schema,
      bytes: z.number().int().positive(),
    }),
    derivada: z.string().min(1),
    license_status: LicenseStatusSchema,
    atribucion_obligatoria: z.boolean(),
    atribucion: z.string().min(1),
    publishable: z.boolean(),
    estado_publicacion: PublicationStateSchema,
    revision_humana: RevisionHumanaSchema.nullable(),
    motivo_no_publicable: z.string().min(1).nullable(),
    fuente_web: z.object({ glb_limpio_sha256: Sha256Schema, hash_geometria: Sha256Schema }),
    sockets: z.array(z.string().regex(/^socket\./)),
    web: z.object({ lod0: LodSchema, lod1: LodSchema }),
    vistas_2d: z.array(Vista2dSchema),
    nota_aspecto: z.number().min(1).max(10).nullable(),
  })
  .superRefine((r, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: 'custom', message: `${r.slug}: ${message}` });
    if (r.etiqueta_fidelidad !== fidelityLabel(r.nivel)) issue('la etiqueta no corresponde al nivel (ADR-0011)');
    if (r.nivel === 'T0' && r.es_replica_exacta) issue('una T0 ilustrativa nunca es la réplica exacta');
    if (!r.medidas_verificadas && r.longitud_mm_verificada !== null)
      issue('sin medidas verificadas, la longitud es null');
    // puerta de licencias (docs/05 §5)
    if (r.license_status === 'third-party-reference' && r.publishable)
      issue('una referencia de terceros no se publica');
    if (r.publishable && r.motivo_no_publicable !== null) issue('publicable con motivo de no publicable');
    if (!r.publishable && r.motivo_no_publicable === null) issue('no publicable sin motivo');
    // Estados de publicación: `publico` es la única puerta de producción y exige revisión humana de procedencia.
    if (r.estado_publicacion === 'publico') {
      if (!r.publishable) issue('«publico» exige publishable');
      if (r.revision_humana === null) issue('«publico» exige la revisión humana de procedencia (docs/05 §5)');
    } else {
      if (r.publishable) issue('publishable solo con estado «publico»');
      if (r.revision_humana !== null && r.estado_publicacion === 'interno')
        issue('un activo interno no necesita revisión humana registrada');
    }
    if (r.estado_publicacion !== 'interno' && r.license_status === 'third-party-reference')
      issue('una referencia de terceros se queda en «interno»');
    if (r.estado_publicacion !== 'interno' && r.atribucion.trim() === '')
      issue('«preview» y «publico» llevan su atribución exacta');
    const esperado = r.origen.licencia === 'CC0 1.0' ? 'cc0' : 'cc-by';
    if (r.license_status !== esperado) issue(`license_status ${r.license_status} no casa con ${r.origen.licencia}`);
    if (r.license_status === 'cc-by') {
      if (!r.atribucion_obligatoria) issue('CC BY exige atribución');
      for (const parte of [r.origen.modelo, r.origen.autor, r.origen.url_ficha, r.origen.url_licencia, 'CC BY 4.0'])
        if (!r.atribucion.includes(parte)) issue(`a la atribución le falta «${parte}»`);
      if (!/Modificado/.test(r.atribucion)) issue('CC BY exige indicar que se modificó');
    }
    // presupuestos y fidelidad de silueta
    const { lod0, lod1 } = r.web;
    if (lod0.bytes > REPLICA_WEB_BUDGETS.lod0Bytes) issue(`LOD0 pesa ${lod0.bytes} B (> 1,5 MB)`);
    if (lod0.triangulos > REPLICA_WEB_BUDGETS.lod0Triangles) issue(`LOD0 con ${lod0.triangulos} triángulos`);
    if (lod1.bytes > REPLICA_WEB_BUDGETS.lod1Bytes) issue(`LOD1 pesa ${lod1.bytes} B (> 600 KB)`);
    for (const [nombre, lod] of [
      ['LOD0', lod0],
      ['LOD1', lod1],
    ] as const) {
      if (!lod.archivo.startsWith(`assets-src/web/replicas/${r.slug}/`)) issue(`${nombre} fuera de su carpeta`);
      if (lod.gltf_validator.errores !== 0) issue(`${nombre} con errores de gltf-validator`);
      if (!lod.three_gltfloader.ok) issue(`${nombre} no carga en GLTFLoader`);
      if (lod.blender_reimportado.errores.length > 0) issue(`${nombre} no se importa limpio en Blender`);
      for (const iou of [lod.iou_silueta_blender, lod.blender_reimportado.iou_silueta])
        if (Math.min(iou.lado, iou.planta, iou.frente) < REPLICA_WEB_BUDGETS.minSilhouetteIoU)
          issue(`${nombre} con IoU de silueta < 0,99`);
    }
    const vistas = new Set(r.vistas_2d.map((v) => v.vista));
    if (vistas.size !== 3 || r.vistas_2d.length !== 3) issue('faltan vistas 2D (lateral, tres cuartos y frontal)');
    for (const v of r.vistas_2d) {
      if (v.bytes > REPLICA_WEB_BUDGETS.view2dBytes) issue(`vista ${v.vista} de ${v.bytes} B (> 150 KB)`);
      if (!v.archivo.startsWith(`assets-src/web/replicas/${r.slug}/`)) issue(`vista ${v.vista} fuera de su carpeta`);
    }
  });
export type ReplicaWebAsset = z.infer<typeof ReplicaWebAssetSchema>;

export const ReplicaWebAssetsManifestSchema = z
  .object({
    esquema: z.literal(1),
    fecha: IsoDateSchema,
    replicas: z.array(ReplicaWebAssetSchema).min(1),
  })
  .superRefine((m, ctx) => {
    const slugs = m.replicas.map((r) => r.slug);
    if (new Set(slugs).size !== slugs.length) ctx.addIssue({ code: 'custom', message: 'Slugs repetidos' });
  });
export type ReplicaWebAssetsManifest = z.infer<typeof ReplicaWebAssetsManifestSchema>;

const Sha12 = z.string().regex(/^[0-9a-f]{12}$/);
const Archivo = z.string().regex(/^[a-z0-9][a-z0-9-]*\.(?:glb|webp)$/);
const ArchivoWeb = z.object({ archivo: Archivo, sha12: Sha12, bytes: z.number().int().positive() });
const VistaWeb = ArchivoWeb.extend({ ancho: z.number().int().positive(), alto: z.number().int().positive() });
const SlugReplica = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** Contrato de `replicas-web.json` (derivado de `catalogo/replicas-web-assets.json` por scripts/replicas/replicas.mjs). */
export const ReplicasWebSchema = z.object({
  esquema: z.literal(1),
  replicas: z.record(
    SlugReplica,
    z.object({
      estado: PublicationStateSchema,
      forma: z.enum(['fusil', 'pistola']),
      lod0: ArchivoWeb,
      lod1: ArchivoWeb,
      vistas: z.object({ lateral: VistaWeb, 'tres-cuartos': VistaWeb, frontal: VistaWeb }),
    }),
  ),
});
export type ReplicasWeb = z.infer<typeof ReplicasWebSchema>;
export type ReplicaWeb = ReplicasWeb['replicas'][string];
