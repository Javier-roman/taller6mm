// Ejemplos válidos del contrato (los usan los tests y `docs/banco/contrato.md`). Datos FICTICIOS: slugs y fuentes de
// ejemplo, nada que parezca un dato real del catálogo.
import type { BuildTree } from './build-tree.ts';
import type { CatalogSnapshotBody } from './catalog-snapshot.ts';
import type { PartnerConfig } from './partner-config.ts';

const hecho: Pick<
  CatalogSnapshotBody['mounts'][number],
  'isDemo' | 'sourceKind' | 'sources' | 'checkedOn' | 'confidence'
> = {
  isDemo: true,
  sourceKind: 'fabricante',
  sources: ['https://fabricante.example/ficha/ejemplo'],
  checkedOn: '2026-12-20',
  confidence: 'medium',
};

export const validBuild: BuildTree = {
  schemaVersion: 1,
  catalogEpoch: '0123456789abcdef',
  root: { platformSlug: 'm4-ejemplo', replicaSlug: 'marca-m4-ejemplo' },
  nodes: [
    {
      id: '01JFZ0000000000000000000A1',
      parentId: 'root',
      slotKey: 'handguard',
      partSlug: 'guardamanos-ejemplo',
    },
    {
      id: '01JFZ0000000000000000000A2',
      parentId: '01JFZ0000000000000000000A1',
      slotKey: 'rail.top',
      partSlug: 'optica-ejemplo',
      placement: { railSlotIndex: 3 },
      owned: true,
    },
  ],
};

export const validSnapshotBody: CatalogSnapshotBody = {
  schemaVersion: 1,
  platform: {
    slug: 'm4-ejemplo',
    name: 'M4 de ejemplo',
    mechanisms: ['AEG'],
    isDemo: true,
    source: { url: 'https://fabricante.example/m4', checkedOn: '2026-12-20', confidence: 'medium' },
  },
  replicas: [
    {
      slug: 'marca-m4-ejemplo',
      name: 'Marca M4 ejemplo',
      brand: 'Marca',
      mechanism: 'AEG',
      level: 'T0',
      fidelity: 'ilustrativa',
      view2d: { kind: 'esquematica', level: 'T0' },
      view3d: { kind: 'ninguna' },
      isDemo: true,
      source: null,
    },
  ],
  parts: [
    {
      slug: 'guardamanos-ejemplo',
      name: 'Guardamanos de ejemplo',
      kind: 'part',
      familySlug: null,
      level: 'T0',
      fidelity: 'ilustrativa',
      view2d: { kind: 'esquematica', level: 'T0' },
      view3d: {
        kind: 'preview',
        level: 'T2',
        license: 'cc-by',
        attribution: 'Autor Ficticio, CC BY 4.0',
        derivation: 'Escalado y ejes',
      },
      isDemo: true,
      interfaces: [{ interfaceSlug: 'picatinny-ejemplo', role: 'offers' }],
    },
    {
      slug: 'optica-ejemplo',
      name: 'Óptica de ejemplo',
      kind: 'accessory',
      familySlug: null,
      level: 'T0',
      fidelity: 'ilustrativa',
      view2d: { kind: 'esquematica', level: 'T0' },
      view3d: { kind: 'ninguna' },
      isDemo: true,
      interfaces: [{ interfaceSlug: 'picatinny-ejemplo', role: 'requires' }],
    },
  ],
  interfaces: [
    {
      slug: 'picatinny-ejemplo',
      name: 'Picatinny (ejemplo)',
      kind: 'rail',
      status: 'verified',
      source: { url: 'https://norma.example/picatinny', checkedOn: '2026-12-20', confidence: 'high' },
    },
  ],
  dimensions: [
    {
      subjectType: 'interface',
      subjectSlug: 'picatinny-ejemplo',
      key: 'slot_pitch',
      value: 10,
      min: null,
      max: null,
      unit: 'mm',
      status: 'verified',
      sources: ['https://norma.example/picatinny'],
      confidence: 'high',
      checkedOn: '2026-12-20',
    },
    {
      subjectType: 'part',
      subjectSlug: 'optica-ejemplo',
      key: 'length',
      value: null,
      min: null,
      max: null,
      unit: 'mm',
      status: 'pending',
      sources: [],
      confidence: null,
      checkedOn: null,
    },
  ],
  slots: [
    {
      owner: { type: 'part', slug: 'guardamanos-ejemplo' },
      slotKey: 'rail.top',
      acceptsInterface: 'picatinny-ejemplo',
      cardinality: 'many',
      required: false,
      position: { x: 0.5, y: 0.1 },
      positionStatus: 'ilustrativa',
      ...hecho,
    },
  ],
  mounts: [
    {
      partSlug: 'optica-ejemplo',
      slotClass: 'rail',
      requiresInterface: 'picatinny-ejemplo',
      railFootprintSlots: null,
      ...hecho,
    },
  ],
  adapters: [],
  overrides: [],
};

export const validPartner: PartnerConfig = {
  schemaVersion: 1,
  id: 'tienda-ficticia',
  name: 'Tienda Ficticia',
  allowedOrigins: ['https://tienda-ficticia.example', 'http://localhost:4400'],
  theme: { surface: '#ffffff', text: '#111111', accent: '#0b5cad', accentText: '#ffffff' },
  skus: {
    'optica-ejemplo': {
      sku: 'TF-0001',
      url: 'https://tienda-ficticia.example/p/tf-0001',
      label: 'Ver en Tienda Ficticia',
    },
  },
  texts: { title: 'Monta tu M4' },
};
