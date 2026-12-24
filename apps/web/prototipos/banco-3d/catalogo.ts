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
  /** Familia, tipo o ranura que declara el catálogo de su fábrica. */
  tipo?: string;
  /** `rifle`, `pistola` o `ak`. Sin dato, `rifle`. */
  usos?: string[];
  /** Ya modelada en los ejes de la réplica: se coloca sin mover. */
  enReplica?: boolean;
  /** Solo guardamanos: qué sujeta debajo y a los lados, y hasta dónde llega (metros). */
  sujecion?: string;
  hasta?: number;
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
  /** Pieza de serie: los nodos de la réplica que se ven mientras está puesta o, en la AK modular, su propio archivo. */
  serie?: { titulo: string; nodos: string[]; archivo?: string };
  /** Parte del cuerpo: siempre toca a sus vecinas, así que no se avisa de que se cruzan. */
  cuerpo?: boolean;
  /** Base sobre la que descansa la pieza cuando la réplica no trae dónde sujetarla. Es un apaño visual, no un encaje. */
  base?: string;
  grupos: string[];
}
/** Un trozo de la réplica: con quince partes cambiables, los nombres solo caben por zonas. */
export interface Zona {
  clave: string;
  nombre: string;
  arriba: boolean;
  mirada: Vector;
  ranuras: readonly string[];
}
export const ZONAS: readonly Zona[] = [
  { clave: 'culata', nombre: 'Culata', arriba: true, mirada: [-0.45, 0.22, 1], ranuras: ['stock'] },
  {
    clave: 'cuerpo',
    nombre: 'Cuerpo',
    arriba: false,
    mirada: [0.12, 0.1, 1],
    ranuras: ['inferior', 'magazine', 'grip', 'superior', 'charging_handle'],
  },
  {
    clave: 'miras',
    nombre: 'Miras',
    arriba: true,
    mirada: [0.3, 0.24, 1],
    ranuras: ['rail.top', 'rail.magni', 'sight.rear', 'sight.front'],
  },
  {
    clave: 'delante',
    nombre: 'Guardamanos',
    arriba: false,
    mirada: [0.42, 0.14, 1],
    ranuras: ['handguard', 'rail.bottom', 'rail.bipod', 'rail.side.r', 'rail.side.l'],
  },
  { clave: 'boca', nombre: 'Boca del cañón', arriba: true, mirada: [0.6, 0.18, 1], ranuras: ['muzzle'] },
];
export interface Replica {
  slug: string;
  nombre: string;
  corto: string;
  archivo: string;
  centro: Vector;
  ancho: number;
  usos: readonly string[];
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
  usos: readonly string[];
}

const RAIL = 'rail-picatinny';
const MLOK = 'mlok';
const ROSCA = 'rosca-14-ccw';
const TUBO = 'tubo-culata-carabina';
const MICRO = 'huella-micro-mira';
const POZO = 'pozo-cargador-m4';
/** Lo que trae la réplica encaja en ella; que otra pieza del mismo sitio encaje no lo dice nadie todavía. */
const PROPIA = 'sujecion-de-la-replica';
const SIN_DATO = 'sujecion-sin-confirmar';
export const GRUPOS: Readonly<Record<string, string>> = {
  rojo: 'Puntos rojos',
  reflex: 'Réflex abiertas',
  holo: 'Holográficas',
  prisma: 'Prismas',
  visor: 'Visores',
  micro: 'Micro miras',
  magni: 'Magnificadores',
  alza: 'Miras traseras',
  punto: 'Miras delanteras',
  silenciador: 'Silenciadores',
  boca: 'Bocachas',
  compensador: 'Compensadores',
  trazador: 'Trazadores',
  punta: 'Puntas y roscas',
  mano: 'Empuñaduras',
  bipode: 'Bípodes',
  luz: 'Linternas',
  laser: 'Láseres',
  soporte: 'Soportes',
  culata: 'Culatas',
  guardamanos: 'Guardamanos',
  pistolete: 'Pistoletes',
  palanca: 'Palancas',
  superior: 'Cuerpos superiores',
  inferior: 'Cuerpos inferiores',
  cargador: 'Cargadores',
  'ak-guardamanos': 'Guardamanos',
  'ak-culata': 'Culatas',
  'ak-pistolete': 'Pistoletes',
  'ak-cargador': 'Cargadores',
  'ak-mira': 'Miras traseras',
};
const OPTICAS = ['rojo', 'reflex', 'holo', 'prisma', 'visor', 'micro'];
const BOCA = ['silenciador', 'boca', 'compensador', 'trazador', 'punta'];
const LADOS = ['luz', 'laser', 'soporte'];
const MEDIA = Math.PI / 2;

export const REPLICAS: readonly Replica[] = [
  {
    slug: 'm4',
    nombre: 'M4 de airsoft',
    corto: 'M4',
    archivo: 'm4',
    centro: [-0.012, -0.045, 0],
    ancho: 0.86,
    usos: ['rifle'],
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
        clave: 'rail.magni',
        nombre: 'Magnificador',
        marca: [-0.1351, 0.031, 0],
        arriba: true,
        mirada: [-0.4, 0.3, 1],
        acepta: RAIL,
        clase: 'rail',
        sitio: { en: [-0.1351, 0.0292, 0], giro: 0 },
        grupos: ['magni'],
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
        grupos: BOCA,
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
        grupos: LADOS,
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
        grupos: LADOS,
      },
      {
        clave: 'rail.bottom',
        nombre: 'Empuñadura delantera',
        marca: [0.078, -0.0224, 0],
        arriba: false,
        mirada: [0.45, -0.08, 1],
        acepta: MLOK,
        clase: 'rail',
        sitio: { en: [0.078, -0.0304, 0], giro: Math.PI },
        grupos: ['mano'],
      },
      {
        clave: 'charging_handle',
        nombre: 'Palanca de carga',
        marca: [-0.193, 0.02, 0],
        arriba: true,
        mirada: [-0.7, 0.4, 1],
        acepta: PROPIA,
        clase: 'charging_handle',
        sitio: { en: [0, 0, 0], giro: 0 },
        serie: { titulo: 'Palanca de serie', nodos: ['palanca_carga'] },
        cuerpo: true,
        grupos: ['palanca'],
      },
      {
        clave: 'superior',
        nombre: 'Cuerpo superior',
        marca: [-0.06, 0.008, 0.0195],
        arriba: true,
        mirada: [0.2, 0.16, 1],
        acepta: PROPIA,
        clase: 'superior',
        sitio: { en: [0, 0, 0], giro: 0 },
        serie: { titulo: 'Cuerpo superior de serie', nodos: ['receptor_superior', 'tapa_expulsion', 'empujador'] },
        cuerpo: true,
        grupos: ['superior'],
      },
      {
        clave: 'handguard',
        nombre: 'Guardamanos',
        marca: [0.06, 0.012, 0.0195],
        arriba: true,
        mirada: [0.4, 0.2, 1],
        acepta: PROPIA,
        clase: 'handguard',
        sitio: { en: [0, 0, 0], giro: 0 },
        serie: { titulo: 'Guardamanos de serie', nodos: ['guardamanos', 'tornillos_guardamanos'] },
        cuerpo: true,
        grupos: ['guardamanos'],
      },
      {
        clave: 'grip',
        nombre: 'Pistolete',
        marca: [-0.185, -0.1, 0],
        arriba: false,
        mirada: [-0.35, 0.06, 1],
        acepta: PROPIA,
        clase: 'grip',
        sitio: { en: [0, 0, 0], giro: 0 },
        serie: { titulo: 'Pistolete de serie', nodos: ['empunadura'] },
        cuerpo: true,
        grupos: ['pistolete'],
      },
      {
        clave: 'inferior',
        nombre: 'Cuerpo inferior',
        marca: [-0.115, -0.03, 0.0155],
        arriba: false,
        mirada: [0.1, 0.06, 1],
        acepta: PROPIA,
        clase: 'inferior',
        sitio: { en: [0, 0, 0], giro: 0 },
        serie: { titulo: 'Cuerpo inferior de serie', nodos: ['receptor_inferior', 'mandos', 'gatillo'] },
        cuerpo: true,
        grupos: ['inferior'],
      },
      {
        clave: 'magazine',
        nombre: 'Cargador',
        marca: [-0.03, -0.14, 0],
        arriba: false,
        mirada: [0.25, 0.04, 1],
        acepta: POZO,
        clase: 'magazine',
        sitio: { en: [-0.04575, -0.074, 0], giro: 0 },
        serie: { titulo: 'Cargador de serie', nodos: ['cargador', 'base_cargador'] },
        grupos: ['cargador'],
      },
      {
        clave: 'rail.bipod',
        nombre: 'Bípode',
        marca: [0.198, -0.0224, 0],
        arriba: false,
        mirada: [0.5, -0.02, 1],
        acepta: MLOK,
        clase: 'rail',
        sitio: { en: [0.198, -0.0304, 0], giro: Math.PI },
        grupos: ['bipode'],
      },
    ],
  },
  {
    slug: 'ak',
    nombre: 'AK de airsoft',
    corto: 'AK',
    archivo: 'akm-cuerpo',
    centro: [-0.07, -0.06, 0],
    ancho: 0.92,
    usos: ['rifle', 'ak'],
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
        serie: { titulo: 'Bocacha de serie', nodos: [], archivo: 'akm-bocacha-corte' },
        grupos: BOCA,
      },
      {
        clave: 'stock',
        nombre: 'Culata',
        marca: [-0.36, 0, 0],
        arriba: true,
        mirada: [-0.45, 0.22, 1],
        acepta: PROPIA,
        clase: 'stock',
        sitio: { en: [-0.261, -0.0142, 0], giro: 0 },
        serie: { titulo: 'Culata fija de madera', nodos: [], archivo: 'akm-culata-madera' },
        cuerpo: true,
        grupos: ['ak-culata'],
      },
      {
        clave: 'sight.rear',
        nombre: 'Mira trasera',
        marca: [0.012, 0.045, 0],
        arriba: true,
        mirada: [-0.3, 0.3, 1],
        acepta: PROPIA,
        clase: 'sight.rear',
        sitio: { en: [0.0215, 0.0429, 0], giro: 0 },
        serie: { titulo: 'Alza de serie', nodos: [], archivo: 'akm-mira-alza' },
        grupos: ['ak-mira'],
      },
      {
        clave: 'handguard',
        nombre: 'Guardamanos',
        marca: [0.05, -0.005, 0.0205],
        arriba: true,
        mirada: [0.4, 0.2, 1],
        acepta: PROPIA,
        clase: 'handguard',
        sitio: { en: [0, 0, 0], giro: 0 },
        serie: { titulo: 'Guardamanos de madera', nodos: [], archivo: 'akm-guardamanos-madera' },
        cuerpo: true,
        grupos: ['ak-guardamanos'],
      },
      {
        clave: 'grip',
        nombre: 'Pistolete',
        marca: [-0.225, -0.09, 0],
        arriba: false,
        mirada: [-0.35, 0.06, 1],
        acepta: PROPIA,
        clase: 'grip',
        sitio: { en: [-0.2155, -0.0314, 0], giro: 0 },
        serie: { titulo: 'Pistolete clásico', nodos: [], archivo: 'akm-empunadura-clasica' },
        cuerpo: true,
        grupos: ['ak-pistolete'],
      },
      {
        clave: 'magazine',
        nombre: 'Cargador',
        marca: [-0.045, -0.14, 0],
        arriba: false,
        mirada: [0.25, 0.04, 1],
        acepta: PROPIA,
        clase: 'magazine',
        sitio: { en: [-0.078, -0.022, 0], giro: 0 },
        serie: { titulo: 'Cargador de acero', nodos: [], archivo: 'akm-cargador-acero' },
        grupos: ['ak-cargador'],
      },
      {
        clave: 'rail.side.r',
        nombre: 'Lado derecho',
        marca: [0.1, 0, 0.021],
        arriba: false,
        mirada: [0.5, 0.22, 1],
        acepta: RAIL,
        clase: 'rail',
        sitio: { en: [0.1, 0, 0.024], giro: MEDIA },
        grupos: LADOS,
      },
      {
        clave: 'rail.side.l',
        nombre: 'Lado izquierdo',
        marca: [0.1, 0, -0.021],
        arriba: true,
        mirada: [0.5, 0.22, -1],
        acepta: RAIL,
        clase: 'rail',
        sitio: { en: [0.1, 0, -0.024], giro: -MEDIA },
        grupos: LADOS,
      },
      {
        clave: 'rail.bottom',
        nombre: 'Empuñadura delantera',
        marca: [0.08, -0.03, 0],
        arriba: false,
        mirada: [0.45, -0.08, 1],
        acepta: RAIL,
        clase: 'rail',
        sitio: { en: [0.08, -0.034, 0], giro: Math.PI },
        grupos: ['mano', 'bipode'],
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
    usos: ['pistola'],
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
        sitio: { en: [0.0061, 0, 0], giro: 0 },
        base: 'ada_rosca_pistola',
        grupos: BOCA,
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
        grupos: LADOS,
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
    usos: ['pistola'],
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
        sitio: { en: [0.0048, 0, 0], giro: 0 },
        base: 'ada_rosca_pistola',
        grupos: BOCA,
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
        grupos: LADOS,
      },
    ],
  },
];

/** Dónde se ofrece cada tipo que declaran los catálogos de las fábricas. Lo que no está aquí no se ofrece (`montar.mjs` lo enumera). */
const TIPOS: Readonly<Record<string, string>> = {
  punto_rojo_tubo: 'rojo',
  abierta: 'reflex',
  holografica: 'holo',
  visor_prisma: 'prisma',
  visor: 'visor',
  termica: 'visor',
  micro_pistola: 'micro',
  magnificador: 'magni',
  silenciador: 'silenciador',
  silenciador_pistola: 'silenciador',
  bocacha: 'boca',
  compensador: 'compensador',
  trazador: 'trazador',
  punta: 'punta',
  empunadura_delantera: 'mano',
  culata: 'culata',
  guardamanos: 'guardamanos',
  pistolete: 'pistolete',
  palanca_carga: 'palanca',
  receptor_superior: 'superior',
  receptor_inferior: 'inferior',
  guardamanos_ak: 'ak-guardamanos',
  culata_ak: 'ak-culata',
  empunadura_ak: 'ak-pistolete',
  cargador_ak: 'ak-cargador',
  bocacha_ak: 'boca',
  mira_ak: 'ak-mira',
  linterna: 'luz',
  'linterna-compacta': 'luz',
  laser: 'laser',
  'laser-pistola': 'laser',
};
/** Las que no tienen catálogo, y las que su tipo no basta para colocar. */
const SUELTAS: Readonly<Record<string, string>> = {
  punto_rojo: 'rojo',
  reflex: 'reflex',
  trazador: 'trazador',
  empunadura: 'mano',
  linterna: 'luz',
  ada_rosca: 'punta',
  ada_protector: 'punta',
  ada_tres_orejas: 'punta',
  anc02: 'soporte',
  sop03: 'soporte',
  crl04: 'soporte',
};
/** Piezas que otras necesitan para sujetarse. */
export const SOPORTES = [
  'adaptador',
  'riser-micro-bajo',
  'carril-ak-lateral',
  'montura-corredera-glock',
  'montura-corredera-hicapa',
  'ada_rosca_pistola',
];
export const grupoDe = (f: Ficha): string | null => {
  // Los cuerpos largos no casan con el resto de esta M4: tapan sus vecinos.
  if (/^r[is]-308$/.test(f.id)) return null;
  const suelta = SUELTAS[f.id];
  if (suelta) return suelta;
  if (f.tipo === 'abatible') return /tras/.test(f.id) ? 'alza' : 'punto';
  const sujeta = (m: string) => f.montajes.includes(m);
  if (f.tipo === 'cargador') return sujeta('pozo_m4') ? 'cargador' : null;
  if (f.tipo?.startsWith('bipode')) return sujeta('picatinny') || sujeta('mlok') ? 'bipode' : null;
  if (f.tipo === 'laser-pistola' && !sujeta('picatinny')) return null;
  return TIPOS[f.tipo ?? ''] ?? null;
};

/** Lo que cabe en el raíl corto de una pistola; el resto es de rifle y saldría del armazón. */
const DE_PISTOLA = ['lin08', 'lin09', 'lin10', 'lin11', 'lin12', 'lin13', 'lin15', 'lin16', 'las04', 'lpi01'];
const usosDe = (f: Ficha, grupo: string): readonly string[] => {
  if (grupo === 'micro') return ['rifle', 'pistola'];
  if (f.id === 'lpi01') return ['pistola'];
  if (DE_PISTOLA.includes(f.id)) return ['rifle', 'pistola'];
  return f.usos ?? ['rifle'];
};

/** Nombres que conviene decir de otra forma: aquí solo hay airsoft. */
const TITULOS: Readonly<Record<string, string>> = {
  linterna: 'Linterna de raíl',
  lin10: 'Larga con bisel dentado',
  bip06: 'Corto con pinchos y muelles',
  // Sus tapas están modeladas sueltas, sin bisagra: no se dibujan (`escena.ts`) ni se anuncian.
  'tubo-tapas': 'Punto rojo micro sin tapas',
};

const titulo = (f: Ficha): string => {
  if (!f.id.startsWith('cul-')) return TITULOS[f.id] ?? f.titulo;
  const t = f.titulo.replace(/^(Carabina|Culata) /, '');
  return `Culata ${t.charAt(0).toLowerCase()}${t.slice(1)}`;
};

const interfazDe = (f: Ficha, grupo: string): string => {
  if (grupo === 'culata') return TUBO;
  if (grupo === 'cargador') return POZO;
  if (f.id.startsWith('akm-') || CUERPO.has(grupo)) return SIN_DATO;
  if (BOCA.includes(grupo)) return ROSCA;
  if (grupo === 'micro') return MICRO;
  // Las empuñaduras de la fábrica dicen en su ficha si van directas a M-LOK; el resto se sujeta a un raíl.
  return f.montajes.includes('mlok') ? MLOK : RAIL;
};
const CUERPO: ReadonlySet<string> = new Set([
  'guardamanos',
  'pistolete',
  'palanca',
  'superior',
  'inferior',
  'ak-guardamanos',
  'ak-culata',
  'ak-pistolete',
  'ak-cargador',
  'ak-mira',
]);
const CLASES: Readonly<Record<string, string>> = {
  culata: 'stock',
  silenciador: 'muzzle',
  boca: 'muzzle',
  compensador: 'muzzle',
  trazador: 'muzzle',
  punta: 'muzzle',
  alza: 'sight',
  punto: 'sight',
  guardamanos: 'handguard',
  pistolete: 'grip',
  palanca: 'charging_handle',
  superior: 'superior',
  inferior: 'inferior',
  cargador: 'magazine',
  'ak-guardamanos': 'handguard',
  'ak-culata': 'stock',
  'ak-pistolete': 'grip',
  'ak-cargador': 'magazine',
  'ak-mira': 'sight',
};

/** Lo que cambia en la réplica según el guardamanos puesto: qué sujeta, dónde y hasta dónde llega. */
const GUARDAS_AK: Readonly<Record<string, { acepta: string; bajo: number; lado: number }>> = {
  'ak-gua-quad': { acepta: RAIL, bajo: -0.034, lado: 0.024 },
  'ak-gua-mlok': { acepta: MLOK, bajo: -0.0376, lado: 0.029 },
  'ak-gua-mlok-corto': { acepta: MLOK, bajo: -0.0376, lado: 0.029 },
};
export function ranurasCon(r: Replica, guarda: Ficha | null): Ranura[] {
  const mueve = (s: Ranura, x: number, acepta: string, bajo: number, lado: number): Ranura => {
    const [, y, z] = s.sitio.en;
    const abajo = s.clave === 'rail.bottom' || s.clave === 'rail.bipod';
    const en: Vector = abajo ? [x, bajo, 0] : [x, y, Math.sign(z) * lado];
    return { ...s, acepta, marca: [x, abajo ? s.marca[1] : y, s.marca[2]], sitio: { ...s.sitio, en } };
  };
  const depende = (s: Ranura) => /^rail\.(side|bottom|bipod)/.test(s.clave);
  if (r.slug === 'ak') {
    const g = guarda && GUARDAS_AK[guarda.id];
    const rail = guarda?.id === 'akm-guardamanos-rail' ? guarda.sockets['rail'] : undefined;
    return r.ranuras.flatMap((s) => {
      if (rail && s.clave === 'rail.top') {
        const { base: _, ...resto } = s;
        return [{ ...resto, acepta: RAIL, marca: rail, sitio: { en: rail, giro: 0 } }];
      }
      if (!depende(s)) return [s];
      return g ? [mueve(s, s.sitio.en[0], g.acepta, g.bajo, g.lado)] : [];
    });
  }
  if (r.slug !== 'm4' || !guarda) return [...r.ranuras];
  const hasta = guarda.hasta ?? 0.262;
  const punta = hasta > 0.235 ? 0.198 : hasta > 0.2 ? 0.158 : 0.118;
  return r.ranuras.flatMap((s) => {
    if (s.clave === 'sight.front') {
      const x = (guarda.sockets['mira_delantera']?.[0] ?? 0.236) - 0.0008;
      const [, y, z] = s.sitio.en;
      return [{ ...s, marca: [x, s.marca[1], 0], sitio: { en: [x, y, z], giro: 0 } }];
    }
    if (!depende(s)) return [s];
    const x = s.clave === 'rail.bottom' ? s.sitio.en[0] : punta;
    if (guarda.sujecion === 'mlok') return [mueve(s, x, MLOK, -0.0304, 0.0283)];
    if (guarda.sujecion === 'picatinny') return [mueve(s, x, RAIL, -0.0296, 0.0272)];
    return [];
  });
}

export function crearPiezas(fichas: readonly Ficha[]): Pieza[] {
  const piezas: Pieza[] = [];
  const deCasa = new Set(REPLICAS.flatMap((r) => r.ranuras.map((s) => s.serie?.archivo)));
  for (const f of fichas) {
    const grupo = grupoDe(f);
    if (!grupo || deCasa.has(f.id)) continue;
    piezas.push({
      slug: f.id.replaceAll('_', '-'),
      titulo: titulo(f),
      grupo,
      archivo: f.id,
      interfaz: interfazDe(f, grupo),
      clase: CLASES[grupo] ?? 'rail',
      usos: usosDe(f, grupo),
    });
  }
  for (const r of REPLICAS)
    for (const s of r.ranuras)
      if (s.serie)
        piezas.unshift({
          slug: serie(r, s),
          titulo: s.serie.titulo,
          grupo: s.grupos[0] ?? '',
          archivo: s.serie.archivo ?? null,
          usos: r.usos,
          serieDe: { replica: r.slug, ranura: s.clave },
          interfaz: s.acepta,
          clase: s.clase,
        });
  return piezas;
}
export const serie = (r: Replica, s: Ranura) => `${r.slug}-${s.clave.replaceAll(/[._]/g, '-')}-serie`;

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
  [POZO]: 'pozo de cargador de M4',
  [PROPIA]: 'sujeción de la réplica',
  [SIN_DATO]: 'sujeción sin confirmar',
  'receptor-ak-sin-carril': 'cajón de AK sin carril',
  'corredera-hi-capa': 'corredera de Hi-Capa',
  'corredera-glock': 'corredera de Glock',
  'canon-pistola-liso': 'cañón de pistola liso',
  'rail-pistola': 'raíl de pistola',
};

/** Lo que se ofrece en una ranura de una réplica. */
export const sirve = (r: Replica, s: Ranura, p: Pieza): boolean =>
  p.serieDe
    ? p.serieDe.replica === r.slug && p.serieDe.ranura === s.clave
    : s.grupos.includes(p.grupo) && p.usos.some((u) => r.usos.includes(u));

export function instantanea(
  r: Replica,
  ranuras: readonly Ranura[],
  piezas: readonly Pieza[],
  fichas: readonly Ficha[],
): CatalogSnapshot {
  // Todas las de la réplica, también las de ranuras que ahora no están: el almacén rechaza lo que no conoce.
  const suyas = piezas.filter((p) => r.ranuras.some((s) => sirve(r, s, p)));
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
      ...ranuras.map((s) => ranura({ type: 'platform', slug: r.slug }, s.clave, s.acepta)),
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
