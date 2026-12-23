// Catálogo del prototipo local: convierte los GLB que encuentra `montar.mjs` en una instantánea del contrato real, para que los
// veredictos los dé el motor (`evaluate`) y no este archivo. Todo es genérico, T0 y de ejemplo (`isDemo`).
import { type CatalogSnapshot, type CatalogSnapshotBody, parseCatalogSnapshot } from '@taller6mm/compat';

/** Lo que se lee de cada GLB, sin abrir su geometría. */
export interface Ficha {
  id: string;
  titulo: string;
  /** Nodos `montaje.*`, sin el prefijo: con qué se sujeta. */
  montajes: string[];
  /** Nodos `socket.*` que ofrece a otras piezas (metros, ejes del GLB). */
  sockets: Record<string, [number, number, number]>;
}

export type Vector = [number, number, number];
/** Posición en los ejes de la réplica (metros; +X boca, +Y arriba) y giro sobre X. Nunca se espeja una pieza. */
export interface Sitio {
  en: Vector;
  giro: number;
}
export interface Ranura {
  clave: string;
  nombre: string;
  /** Punto que señala la marca. */
  marca: Vector;
  arriba: boolean;
  /** Desde dónde se mira al abrirla. */
  mirada: Vector;
  acepta: string;
  clase: string;
  sitio: Sitio;
  /** Pieza de serie: los nodos de la réplica que se ven mientras está puesta. */
  serie?: { titulo: string; nodos: string[] };
  /** Base sobre la que descansa la pieza cuando la réplica no trae dónde sujetarla. Es un apaño visual, no un encaje. */
  base?: string;
  grupos: string[];
}
export interface Replica {
  slug: string;
  nombre: string;
  corto: string;
  archivo: string;
  centro: Vector;
  ancho: number;
  ranuras: Ranura[];
}
export interface Pieza {
  slug: string;
  titulo: string;
  grupo: string;
  /** GLB que la dibuja; las de serie ya están en la réplica. */
  archivo: string | null;
  serieDe?: { replica: string; ranura: string };
  interfaz: string;
  clase: string;
  ajuste?: Vector;
}

const RAIL = 'rail-picatinny';
const MLOK = 'mlok';
const ROSCA = 'rosca-14-ccw';
const TUBO = 'tubo-culata-carabina';
const MICRO = 'huella-micro-mira';
export const GRUPOS: Readonly<Record<string, string>> = {
  rojo: 'Puntos rojos',
  reflex: 'Réflex abiertas',
  holo: 'Holográficas',
  prisma: 'Prismas',
  visor: 'Visores',
  micro: 'Micro miras',
  alza: 'Miras traseras',
  punto: 'Miras delanteras',
  boca: 'Boca',
  mano: 'Empuñaduras',
  luz: 'Linternas',
  culata: 'Culatas',
};
const OPTICAS = ['rojo', 'reflex', 'holo', 'prisma', 'visor', 'micro'];
const MEDIA = Math.PI / 2;

export const REPLICAS: readonly Replica[] = [
  {
    slug: 'm4',
    nombre: 'M4 de airsoft',
    corto: 'M4',
    archivo: 'm4',
    centro: [-0.012, -0.045, 0],
    ancho: 0.86,
    ranuras: [
      {
        clave: 'stock',
        nombre: 'Culata',
        marca: [-0.33, 0.02, 0],
        arriba: true,
        mirada: [-0.45, 0.22, 1],
        acepta: TUBO,
        clase: 'stock',
        sitio: { en: [0, 0, 0], giro: 0 },
        serie: {
          titulo: 'Culata de serie',
          nodos: ['culata', 'leva_culata', 'cantonera', 'casquillos_culata'],
        },
        grupos: ['culata'],
      },
      {
        clave: 'sight.rear',
        nombre: 'Mira trasera',
        marca: [-0.166, 0.034, 0],
        arriba: true,
        mirada: [-0.5, 0.3, 1],
        acepta: RAIL,
        clase: 'sight',
        sitio: { en: [-0.1651, 0.0292, 0], giro: 0 },
        serie: { titulo: 'Mira trasera de serie', nodos: ['mira_trasera', 'tornillo_mira_tras'] },
        grupos: ['alza'],
      },
      {
        clave: 'rail.top',
        nombre: 'Óptica',
        marca: [-0.0951, 0.031, 0],
        arriba: true,
        mirada: [0.55, 0.28, 1],
        acepta: RAIL,
        clase: 'rail',
        sitio: { en: [-0.0951, 0.0292, 0], giro: 0 },
        grupos: OPTICAS,
      },
      {
        clave: 'sight.front',
        nombre: 'Mira delantera',
        marca: [0.236, 0.034, 0],
        arriba: true,
        mirada: [0.5, 0.3, 1],
        acepta: RAIL,
        clase: 'sight',
        sitio: { en: [0.2352, 0.0292, 0], giro: 0 },
        serie: { titulo: 'Mira delantera de serie', nodos: ['mira_delantera', 'tornillo_mira_del'] },
        grupos: ['punto'],
      },
      {
        clave: 'muzzle',
        nombre: 'Boca del cañón',
        marca: [0.37, 0, 0],
        arriba: false,
        mirada: [0.6, 0.18, 1],
        acepta: ROSCA,
        clase: 'muzzle',
        sitio: { en: [0.34603, 0, 0], giro: 0 },
        serie: { titulo: 'Bocacha de serie', nodos: ['bocacha'] },
        grupos: ['boca'],
      },
      {
        clave: 'rail.side.r',
        nombre: 'Lado derecho',
        marca: [0.198, -0.0004, 0.0203],
        arriba: false,
        mirada: [0.5, 0.22, 1],
        acepta: MLOK,
        clase: 'rail',
        sitio: { en: [0.198, -0.0004, 0.0283], giro: MEDIA },
        grupos: ['luz'],
      },
      {
        clave: 'rail.side.l',
        nombre: 'Lado izquierdo',
        marca: [0.198, -0.0004, -0.0203],
        arriba: true,
        mirada: [0.5, 0.22, -1],
        acepta: MLOK,
        clase: 'rail',
        sitio: { en: [0.198, -0.0004, -0.0283], giro: -MEDIA },
        grupos: ['luz'],
      },
      {
        clave: 'rail.bottom',
        nombre: 'Empuñadura delantera',
        marca: [0.118, -0.0224, 0],
        arriba: false,
        mirada: [0.45, -0.08, 1],
        acepta: MLOK,
        clase: 'rail',
        sitio: { en: [0.118, -0.0304, 0], giro: Math.PI },
        grupos: ['mano'],
      },
    ],
  },
  {
    slug: 'ak',
    nombre: 'AK de airsoft',
    corto: 'AK',
    archivo: 'ak',
    centro: [-0.07, -0.06, 0],
    ancho: 0.92,
    ranuras: [
      {
        clave: 'rail.top',
        nombre: 'Óptica',
        marca: [-0.13, 0.036, 0],
        arriba: true,
        mirada: [0.5, 0.28, 1],
        acepta: 'receptor-ak-sin-carril',
        clase: 'rail',
        sitio: { en: [-0.13, 0.0372, 0], giro: 0 },
        base: 'carril-ak-lateral',
        grupos: OPTICAS,
      },
      {
        clave: 'muzzle',
        nombre: 'Boca del cañón',
        marca: [0.357, 0, 0],
        arriba: false,
        mirada: [0.6, 0.18, 1],
        acepta: ROSCA,
        clase: 'muzzle',
        sitio: { en: [0.3446, 0, 0], giro: 0 },
        serie: { titulo: 'Bocacha de serie', nodos: ['bocacha'] },
        grupos: ['boca'],
      },
    ],
  },
  {
    slug: 'hi-capa',
    nombre: 'Hi-Capa de airsoft',
    corto: 'Hi-Capa',
    archivo: 'hicapa',
    centro: [-0.105, -0.06, 0],
    ancho: 0.3,
    ranuras: [
      {
        clave: 'rail.top',
        nombre: 'Óptica',
        marca: [-0.139, 0.012, 0],
        arriba: true,
        mirada: [0.6, 0.35, 1],
        acepta: 'corredera-hi-capa',
        clase: 'rail',
        sitio: { en: [-0.139, 0.0122, 0], giro: 0 },
        base: 'montura-corredera-hicapa',
        grupos: ['micro'],
      },
      {
        clave: 'muzzle',
        nombre: 'Boca del cañón',
        marca: [0.0036, 0, 0],
        arriba: true,
        mirada: [0.7, 0.2, 1],
        acepta: 'canon-pistola-liso',
        clase: 'muzzle',
        sitio: { en: [0.0036, 0, 0], giro: 0 },
        grupos: ['boca'],
      },
      {
        clave: 'rail.bottom',
        nombre: 'Bajo el armazón',
        marca: [-0.04, -0.0276, 0],
        arriba: false,
        mirada: [0.6, 0, 1],
        acepta: 'rail-pistola',
        clase: 'rail',
        sitio: { en: [-0.04, -0.0276, 0], giro: Math.PI },
        grupos: ['luz'],
      },
    ],
  },
  {
    slug: 'glock',
    nombre: 'Glock de airsoft',
    corto: 'Glock',
    archivo: 'glock',
    centro: [-0.095, -0.055, 0],
    ancho: 0.3,
    ranuras: [
      {
        clave: 'rail.top',
        nombre: 'Óptica',
        marca: [-0.138, 0.0103, 0],
        arriba: true,
        mirada: [0.6, 0.35, 1],
        acepta: 'corredera-glock',
        clase: 'rail',
        sitio: { en: [-0.138, 0.0103, 0], giro: 0 },
        base: 'montura-corredera-glock',
        grupos: ['micro'],
      },
      {
        clave: 'muzzle',
        nombre: 'Boca del cañón',
        marca: [0.0022, 0, 0],
        arriba: true,
        mirada: [0.7, 0.2, 1],
        acepta: 'canon-pistola-liso',
        clase: 'muzzle',
        sitio: { en: [0.0022, 0, 0], giro: 0 },
        grupos: ['boca'],
      },
      {
        clave: 'rail.bottom',
        nombre: 'Bajo el armazón',
        marca: [-0.0226, -0.0261, 0],
        arriba: false,
        mirada: [0.6, 0, 1],
        acepta: 'rail-pistola',
        clase: 'rail',
        sitio: { en: [-0.0166, -0.0261, 0], giro: Math.PI },
        grupos: ['luz'],
      },
    ],
  },
];

/** Grupo de cada GLB según su nombre. Los que no están aquí no se ofrecen (`montar.mjs` los enumera). */
const REGLAS: readonly [RegExp, string][] = [
  [/^(tubo-|punto_rojo$)/, 'rojo'],
  [/^(abierta-|reflex$)/, 'reflex'],
  [/^holo-/, 'holo'],
  [/^prisma-/, 'prisma'],
  [/^(visor-|mira-termica$)/, 'visor'],
  [/^(micro-|pistola-(abierta|cerrada)-)/, 'micro'],
  [/^(abatible|fija)-.*tras/, 'alza'],
  [/^((abatible|fija)-.*del|anilla-delantera$)/, 'punto'],
  [/^trazador$/, 'boca'],
  [/^(emp-|empunadura$)/, 'mano'],
  [/^linterna$/, 'luz'],
  [/^cul-m4-/, 'culata'],
];
/** Piezas que otras necesitan para sujetarse. */
export const SOPORTES = [
  'adaptador',
  'riser-micro-bajo',
  'carril-ak-lateral',
  'montura-corredera-glock',
  'montura-corredera-hicapa',
];
export const grupoDe = (id: string): string | null => {
  if (id.startsWith('fija-') && !id.endsWith('del')) return 'alza';
  return REGLAS.find(([r]) => r.test(id))?.[1] ?? null;
};

/** Nombres que conviene decir de otra forma: aquí solo hay airsoft. */
const TITULOS: Readonly<Record<string, string>> = { linterna: 'Linterna de raíl' };

const titulo = (f: Ficha): string => {
  if (!f.id.startsWith('cul-')) return TITULOS[f.id] ?? f.titulo;
  const t = f.titulo.replace(/^Carabina /, '');
  return `Culata ${t.charAt(0).toLowerCase()}${t.slice(1)}`;
};

const interfazDe = (f: Ficha, grupo: string): string => {
  if (grupo === 'culata') return TUBO;
  if (grupo === 'boca') return ROSCA;
  if (grupo === 'micro') return MICRO;
  // Las empuñaduras de la fábrica dicen en su ficha si van directas a M-LOK; el resto se sujeta a un raíl.
  return f.montajes.includes('mlok') ? MLOK : RAIL;
};
const CLASES: Readonly<Record<string, string>> = {
  culata: 'stock',
  boca: 'muzzle',
  alza: 'sight',
  punto: 'sight',
};

export function crearPiezas(fichas: readonly Ficha[]): Pieza[] {
  const piezas: Pieza[] = [];
  for (const f of fichas) {
    const grupo = grupoDe(f.id);
    if (!grupo) continue;
    piezas.push({
      slug: f.id.replaceAll('_', '-'),
      titulo: titulo(f),
      grupo,
      archivo: f.id,
      interfaz: interfazDe(f, grupo),
      clase: CLASES[grupo] ?? 'rail',
    });
  }
  for (const r of REPLICAS)
    for (const s of r.ranuras)
      if (s.serie)
        piezas.unshift({
          slug: serie(r, s),
          titulo: s.serie.titulo,
          grupo: s.grupos[0] ?? '',
          archivo: null,
          serieDe: { replica: r.slug, ranura: s.clave },
          interfaz: s.acepta,
          clase: s.clase,
        });
  return piezas;
}
export const serie = (r: Replica, s: Ranura) => `${r.slug}-${s.clave.replaceAll('.', '-')}-serie`;

const EPOCA = 'de303dde303dde30';
const hecho = {
  isDemo: true as const,
  sourceKind: 'fabricante' as const,
  sources: ['https://fabricante.example/ficha'],
  checkedOn: '2026-12-23',
  confidence: 'low' as const,
};
const VISTAS = {
  view2d: { kind: 'esquematica', level: 'T0' },
  view3d: {
    kind: 'preview',
    level: 'T0',
    license: 'own',
    attribution: null,
    derivation: 'Modelado propio y genérico, sin medidas de ningún producto',
  },
} as const;
const NOMBRES: Readonly<Record<string, string>> = {
  [RAIL]: 'raíl Picatinny',
  [MLOK]: 'ranura M-LOK',
  [ROSCA]: 'rosca de 14 mm a izquierdas',
  [TUBO]: 'tubo de culata de carabina',
  [MICRO]: 'huella de micro mira',
  'receptor-ak-sin-carril': 'cajón de AK sin carril',
  'corredera-hi-capa': 'corredera de Hi-Capa',
  'corredera-glock': 'corredera de Glock',
  'canon-pistola-liso': 'cañón de pistola liso',
  'rail-pistola': 'raíl de pistola',
};

export function instantanea(r: Replica, piezas: readonly Pieza[], fichas: readonly Ficha[]): CatalogSnapshot {
  const suyas = piezas.filter(
    (p) => (!p.serieDe || p.serieDe.replica === r.slug) && r.ranuras.some((s) => s.grupos.includes(p.grupo)),
  );
  const soporte = (id: string) => fichas.find((f) => f.id === id);
  const adaptadores = (
    [
      ['adaptador', MLOK, RAIL],
      ['riser-micro-bajo', RAIL, MICRO],
    ] as const
  ).flatMap(([id, de, a]) => {
    const f = soporte(id);
    return f ? [{ slug: id, titulo: f.titulo, de, a }] : [];
  });
  const parte = (slug: string, name: string): CatalogSnapshotBody['parts'][number] => ({
    slug,
    name,
    kind: 'accessory',
    familySlug: null,
    level: 'T0',
    fidelity: 'ilustrativa',
    ...VISTAS,
    isDemo: true,
    interfaces: [],
  });
  const ranura = (
    owner: CatalogSnapshotBody['slots'][number]['owner'],
    slotKey: string,
    acceptsInterface: string,
  ): CatalogSnapshotBody['slots'][number] => ({
    owner,
    slotKey,
    acceptsInterface,
    cardinality: 'one',
    required: false,
    position: null,
    positionStatus: 'ilustrativa',
    ...hecho,
  });
  const montaje = (partSlug: string, slotClass: string, requiresInterface: string) => ({
    partSlug,
    slotClass,
    requiresInterface,
    railFootprintSlots: null,
    ...hecho,
  });
  const leido = parseCatalogSnapshot({
    schemaVersion: 1,
    catalogEpoch: EPOCA,
    platform: { slug: r.slug, name: r.nombre, mechanisms: ['AEG'], isDemo: true, source: null },
    replicas: [
      {
        slug: r.slug,
        name: r.nombre,
        brand: null,
        mechanism: 'AEG',
        level: 'T0',
        fidelity: 'ilustrativa',
        ...VISTAS,
        isDemo: true,
        source: null,
      },
    ],
    parts: [...suyas.map((p) => parte(p.slug, p.titulo)), ...adaptadores.map((a) => parte(a.slug, a.titulo))],
    interfaces: Object.entries(NOMBRES).map(([slug, name]) => ({
      slug,
      name,
      kind: null,
      status: 'pending',
      source: null,
    })),
    dimensions: [],
    slots: [
      ...r.ranuras.map((s) => ranura({ type: 'platform', slug: r.slug }, s.clave, s.acepta)),
      ...adaptadores.map((a) => ranura({ type: 'part', slug: a.slug }, 'rail', a.a)),
    ],
    mounts: [
      ...suyas.map((p) => montaje(p.slug, p.clase, p.interfaz)),
      ...adaptadores.map((a) => montaje(a.slug, 'rail', a.de)),
    ],
    adapters: adaptadores.map((a) => ({ fromInterface: a.de, toInterface: a.a, partSlug: a.slug, ...hecho })),
    overrides: [],
    interfaceExclusions: [],
  });
  if (!leido.ok) throw new Error(`catálogo del prototipo fuera de contrato: ${JSON.stringify(leido.issues)}`);
  return leido.value;
}

export function deSerie(r: Replica) {
  return {
    schemaVersion: 1 as const,
    catalogEpoch: EPOCA,
    root: { platformSlug: r.slug, replicaSlug: r.slug },
    nodes: r.ranuras
      .filter((s) => s.serie)
      .map((s, i) => ({
        id: `01JFZ00000000000000000E${String(i).padStart(3, '0')}`,
        parentId: 'root' as const,
        slotKey: s.clave,
        partSlug: serie(r, s),
      })),
  };
}
