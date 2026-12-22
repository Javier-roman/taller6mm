// Catálogo y montaje de EJEMPLO del entorno del Banco: piezas genéricas y ficticias (`isDemo`), sin marcas, con fuentes
// `.example`. Los veredictos NO están escritos aquí: salen del motor real (`evaluate`) a partir de estos hechos. Solo lo
// usan `/demo/banco` y los tests; ninguna ruta de producción lo importa.
import {
  type BuildTree,
  type CatalogSnapshot,
  type CatalogSnapshotBody,
  parseCatalogSnapshot,
} from '@taller6mm/compat';

const EPOCA = 'de30de30de30de30';
const FECHA = '2026-12-22';
const PLATAFORMA = 'm4-ejemplo';
export const REPLICA = 'carabina-ar-ejemplo';

const hecho = (
  confidence: 'high' | 'medium' | 'low' = 'medium',
  sourceKind: 'fabricante' | 'estandar' = 'fabricante',
) => ({
  isDemo: true as const,
  sourceKind,
  sources: ['https://fabricante.example/ficha'],
  checkedOn: FECHA,
  confidence,
});

const PROPIO = {
  level: 'T0',
  license: 'own',
  attribution: null,
  derivation: 'Modelado propio y genérico, sin medidas de ningún producto',
} as const;
const CON_VISTAS = { view2d: { kind: 'render', ...PROPIO }, view3d: { kind: 'preview', ...PROPIO } } as const;
const SIN_VISTAS = { view2d: { kind: 'esquematica', level: 'T0' }, view3d: { kind: 'ninguna' } } as const;

type Parte = CatalogSnapshotBody['parts'][number];
const parte = (slug: string, name: string, vistas: Pick<Parte, 'view2d' | 'view3d'> = CON_VISTAS): Parte => ({
  slug,
  name,
  kind: 'accessory',
  familySlug: null,
  level: 'T0',
  fidelity: 'ilustrativa',
  ...vistas,
  isDemo: true,
  interfaces: [],
});

const interfaz = (slug: string, name: string): CatalogSnapshotBody['interfaces'][number] => ({
  slug,
  name,
  kind: null,
  status: 'pending',
  source: null,
});

const ranura = (slotKey: string, acceptsInterface: string): CatalogSnapshotBody['slots'][number] => ({
  owner: { type: 'platform', slug: PLATAFORMA },
  slotKey,
  acceptsInterface,
  cardinality: 'one',
  required: false,
  position: null,
  positionStatus: 'ilustrativa',
  ...hecho(),
});

const montaje = (partSlug: string, slotClass: string, requiresInterface: string) => ({
  partSlug,
  slotClass,
  requiresInterface,
  railFootprintSlots: null,
  ...hecho(),
});

const RAIL = 'picatinny-mil-std-1913';
const CCW = 'rosca-m14x1-ccw';
const CW = 'rosca-m14x1-cw';
const TUBO = 'tubo-culata-mil-spec';

const cuerpo: CatalogSnapshot = {
  schemaVersion: 1,
  catalogEpoch: EPOCA,
  platform: { slug: PLATAFORMA, name: 'M4 / AR (ejemplo)', mechanisms: ['AEG'], isDemo: true, source: null },
  replicas: [
    {
      slug: REPLICA,
      name: 'Carabina AR de ejemplo',
      brand: null,
      mechanism: 'AEG',
      level: 'T0',
      fidelity: 'ilustrativa',
      ...CON_VISTAS,
      isDemo: true,
      source: null,
    },
  ],
  parts: [
    parte('punto-rojo-tubular', 'Punto rojo tubular'),
    parte('reflex-abierto', 'Réflex abierto'),
    parte('mini-reflex', 'Mini réflex'),
    // Los dos adaptadores están modelados dentro de la pieza montada que los usa.
    parte('montura-mini-reflex', 'Montura alta para mini réflex'),
    { ...parte('prisma-compacto', 'Prisma compacto', SIN_VISTAS), familySlug: 'optic' },
    parte('visor-anillas-11', 'Visor de anillas de 11 mm'),
    parte('aumento-abatible', 'Magnificador abatible'),
    parte('linterna-tactica', 'Linterna de raíl'),
    parte('empunadura-vertical', 'Empuñadura vertical'),
    parte('empunadura-angular-mlok', 'Empuñadura angular M-LOK'),
    parte('apagallamas', 'Apagallamas'),
    parte('silenciador-ccw', 'Silenciador estriado'),
    parte('silenciador-cw', 'Silenciador corto'),
    parte('adaptador-rosca', 'Adaptador de rosca'),
    parte('cargador-polimero', 'Cargador de polímero'),
    parte('cargador-corto', 'Cargador corto'),
    parte('culata-telescopica', 'Culata telescópica'),
    parte('culata-fija', 'Culata fija'),
  ],
  interfaces: [
    interfaz(RAIL, 'raíl Picatinny'),
    interfaz('mlok', 'ranura M-LOK'),
    interfaz('rail-11mm-cola-milano', 'cola de milano de 11 mm'),
    interfaz('huella-mini-reflex', 'huella de mini réflex'),
    interfaz(CCW, 'rosca de 14 mm a izquierdas (CCW)'),
    interfaz(CW, 'rosca de 14 mm a derechas (CW)'),
    interfaz('cargador-m4-aeg', 'brocal de cargador M4 AEG'),
    interfaz(TUBO, 'tubo de culata mil-spec'),
    interfaz('tubo-culata-comercial', 'tubo de culata comercial'),
  ],
  dimensions: [],
  slots: [
    ranura('optic', RAIL),
    ranura('magnifier', RAIL),
    ranura('light', RAIL),
    ranura('foregrip', RAIL),
    ranura('muzzle', CCW),
    ranura('magazine', 'cargador-m4-aeg'),
    ranura('stock', TUBO),
    {
      ...ranura('optic', 'huella-mini-reflex'),
      owner: { type: 'part', slug: 'montura-mini-reflex' },
    },
    { ...ranura('muzzle', CW), owner: { type: 'part', slug: 'adaptador-rosca' } },
  ],
  mounts: [
    montaje('punto-rojo-tubular', 'optic', RAIL),
    montaje('reflex-abierto', 'optic', RAIL),
    montaje('mini-reflex', 'optic', 'huella-mini-reflex'),
    montaje('montura-mini-reflex', 'optic', RAIL),
    montaje('visor-anillas-11', 'optic', 'rail-11mm-cola-milano'),
    montaje('aumento-abatible', 'magnifier', RAIL),
    montaje('linterna-tactica', 'light', RAIL),
    montaje('empunadura-vertical', 'foregrip', RAIL),
    montaje('empunadura-angular-mlok', 'foregrip', 'mlok'),
    montaje('apagallamas', 'muzzle', CCW),
    montaje('silenciador-ccw', 'muzzle', CCW),
    montaje('silenciador-cw', 'muzzle', CW),
    montaje('adaptador-rosca', 'muzzle', CCW),
    montaje('cargador-polimero', 'magazine', 'cargador-m4-aeg'),
    montaje('cargador-corto', 'magazine', 'cargador-m4-aeg'),
    montaje('culata-telescopica', 'stock', TUBO),
    montaje('culata-fija', 'stock', 'tubo-culata-comercial'),
  ],
  adapters: [
    { fromInterface: RAIL, toInterface: 'huella-mini-reflex', partSlug: 'montura-mini-reflex', ...hecho() },
    { fromInterface: CCW, toInterface: CW, partSlug: 'adaptador-rosca', ...hecho() },
  ],
  overrides: [],
  interfaceExclusions: [
    { slotInterface: RAIL, partInterface: 'rail-11mm-cola-milano', ...hecho() },
    { slotInterface: RAIL, partInterface: 'mlok', ...hecho() },
  ],
};

/** El mismo catálogo con una segunda réplica sin ilustrar: con dos hay que elegir, que es cuando se ve el banco libre. */
export function catalogoDemoVarias(): CatalogSnapshot {
  const c = catalogoDemo();
  const otra = c.replicas.map((r) => ({
    ...r,
    ...SIN_VISTAS,
    slug: 'carabina-corta-ejemplo',
    name: 'Carabina corta de ejemplo',
  }));
  return { ...c, replicas: [...c.replicas, ...otra] };
}

/** Catálogo de ejemplo, validado con el contrato real. */
export function catalogoDemo(): CatalogSnapshot {
  const r = parseCatalogSnapshot(cuerpo);
  if (!r.ok) throw new Error(`catálogo de ejemplo fuera de contrato: ${JSON.stringify(r.issues)}`);
  return r.value;
}

const nodo = (n: number, slotKey: string, partSlug: string) => ({
  id: `01JFZ00000000000000000D${String(n).padStart(3, '0')}`,
  parentId: 'root' as const,
  slotKey,
  partSlug,
});

/** Réplica recién sacada de la caja (`base`) o con algunos accesorios puestos (`montada`). */
export function montajeDemo(estado: 'base' | 'montada'): BuildTree {
  const serie = [
    nodo(1, 'stock', 'culata-telescopica'),
    nodo(2, 'magazine', 'cargador-polimero'),
    nodo(3, 'muzzle', 'apagallamas'),
  ];
  return {
    schemaVersion: 1,
    catalogEpoch: EPOCA,
    root: { platformSlug: PLATAFORMA, replicaSlug: REPLICA },
    nodes:
      estado === 'base'
        ? serie
        : [...serie, nodo(4, 'optic', 'punto-rojo-tubular'), nodo(5, 'magnifier', 'aumento-abatible')],
  };
}
