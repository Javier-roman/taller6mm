// Datos de ejemplo del renderizador 2D: catálogos FICTICIOS (`isDemo`, fuentes `.example`), tres builds y un resolutor
// de ilustraciones propias muy simples (nivel T0). Viven aquí y no en el paquete de producción del renderizador:
// el resolutor real lo pondrá la web con lo que haya publicado. Los tests los pasan por el contrato de `compat`.
import type { BuildTree, CatalogSnapshot, CatalogSnapshotBody } from '@taller6mm/compat';
import { colors } from '@taller6mm/ui/tokens';
import type { ResolverActivo } from './render.ts';

const C = colors;
const T0 = { kind: 'esquematica', level: 'T0' } as const;
const RENDER_T0 = {
  kind: 'render',
  level: 'T0',
  license: 'own',
  attribution: null,
  derivation: 'Ilustración propia simplificada',
} as const;
const SIN_3D = { kind: 'ninguna' } as const;
const FUENTE = { url: 'https://fabricante.example/ficha', checkedOn: '2026-12-20', confidence: 'medium' } as const;

type Parte = CatalogSnapshotBody['parts'][number];
const parte = (slug: string, name: string, ilustrada: boolean, kind: Parte['kind'] = 'accessory'): Parte => ({
  slug,
  name,
  kind,
  familySlug: null,
  level: 'T0',
  fidelity: 'ilustrativa',
  view2d: ilustrada ? RENDER_T0 : T0,
  view3d: SIN_3D,
  isDemo: true,
  interfaces: [],
});

const replica = (slug: string, name: string, brand: string): CatalogSnapshotBody['replicas'][number] => ({
  slug,
  name,
  brand,
  mechanism: 'AEG',
  level: 'T0',
  fidelity: 'ilustrativa',
  view2d: T0,
  view3d: SIN_3D,
  isDemo: true,
  source: null,
});

const cuerpo = (
  platform: { slug: string; name: string },
  replicas: CatalogSnapshotBody['replicas'],
  parts: CatalogSnapshotBody['parts'],
): CatalogSnapshotBody => ({
  schemaVersion: 1,
  platform: { ...platform, mechanisms: ['AEG'], isDemo: true, source: FUENTE },
  replicas,
  parts,
  interfaces: [],
  dimensions: [],
  slots: [],
  mounts: [],
  adapters: [],
  overrides: [],
});

export const snapshotM4Body: CatalogSnapshotBody = cuerpo(
  { slug: 'm4-ejemplo', name: 'M4 de ejemplo' },
  [replica('marca-m4-ejemplo', 'Marca M4 ejemplo', 'Marca')],
  [
    parte('culata-ejemplo', 'Culata retráctil de ejemplo', false, 'part'),
    parte('cargador-ejemplo', 'Cargador de ejemplo', true, 'part'),
    parte('bocacha-ejemplo', 'Apagallamas de ejemplo', true),
    parte('guardamanos-ejemplo', 'Guardamanos de ejemplo', false, 'part'),
    parte('optica-ejemplo', 'Visor de ejemplo', true),
    parte('linterna-ejemplo', 'Linterna de ejemplo', true),
    parte('empunadura-ejemplo', 'Empuñadura delantera de ejemplo', true),
  ],
);

export const snapshotAkBody: CatalogSnapshotBody = cuerpo(
  { slug: 'ak-ejemplo', name: 'AK de ejemplo' },
  [replica('marca-ak-ejemplo', 'Marca AK ejemplo', 'Marca')],
  [
    parte('culata-ak-ejemplo', 'Culata de madera de ejemplo', false, 'part'),
    parte('cargador-ak-ejemplo', 'Cargador curvo de ejemplo', true, 'part'),
    parte('freno-ak-ejemplo', 'Freno de boca de ejemplo', true),
  ],
);

const nodo = (n: number, parentId: string, slotKey: string, partSlug: string, railSlotIndex?: number) => ({
  id: `01JFZ00000000000000000A${String(n).padStart(3, '0')}`,
  parentId,
  slotKey,
  partSlug,
  ...(railSlotIndex === undefined ? {} : { placement: { railSlotIndex } }),
});

export const EPOCH_EJEMPLO = '0123456789abcdef';

export const snapshotM4: CatalogSnapshot = { ...snapshotM4Body, catalogEpoch: EPOCH_EJEMPLO };
export const snapshotAk: CatalogSnapshot = { ...snapshotAkBody, catalogEpoch: EPOCH_EJEMPLO };

export const buildM4Basica: BuildTree = {
  schemaVersion: 1,
  catalogEpoch: EPOCH_EJEMPLO,
  root: { platformSlug: 'm4-ejemplo', replicaSlug: 'marca-m4-ejemplo' },
  nodes: [
    nodo(1, 'root', 'stock', 'culata-ejemplo'),
    nodo(2, 'root', 'magazine', 'cargador-ejemplo'),
    nodo(3, 'root', 'muzzle', 'bocacha-ejemplo'),
  ],
};

export const buildM4Optica: BuildTree = {
  schemaVersion: 1,
  catalogEpoch: EPOCH_EJEMPLO,
  root: { platformSlug: 'm4-ejemplo', replicaSlug: 'marca-m4-ejemplo' },
  nodes: [
    nodo(1, 'root', 'stock', 'culata-ejemplo'),
    nodo(2, 'root', 'magazine', 'cargador-ejemplo'),
    nodo(3, 'root', 'handguard', 'guardamanos-ejemplo'),
    nodo(4, 'root', 'optic', 'optica-ejemplo', 6),
    nodo(5, nodoId(3), 'rail.side.l', 'linterna-ejemplo', 2),
    nodo(6, nodoId(3), 'foregrip', 'empunadura-ejemplo', 12),
    nodo(7, 'root', 'muzzle', 'bocacha-ejemplo'),
  ],
};

function nodoId(n: number): string {
  return `01JFZ00000000000000000A${String(n).padStart(3, '0')}`;
}

export const buildAkBasica: BuildTree = {
  schemaVersion: 1,
  catalogEpoch: EPOCH_EJEMPLO,
  root: { platformSlug: 'ak-ejemplo', replicaSlug: 'marca-ak-ejemplo' },
  nodes: [
    nodo(1, 'root', 'stock', 'culata-ak-ejemplo'),
    nodo(2, 'root', 'magazine', 'cargador-ak-ejemplo'),
    nodo(3, 'root', 'muzzle', 'freno-ak-ejemplo'),
  ],
};

// ── Ilustraciones propias de ejemplo (T0): marco propio por pieza, con sombreado interior ──────────────────────────
const grad = (id: string, a: string, b: string, c: string): string =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0.1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="0.45" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;

const OPTICA =
  `<svg viewBox="0 0 150 64"><defs>${grad('c', C['trazo-fuerte'], C.acero, C['negro-pavonado'])}${grad('b', C.grafito, C.carbon, C['negro-pavonado'])}` +
  `<radialGradient id="l" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="${C.cota}"/><stop offset="0.6" stop-color="${C.acero}"/><stop offset="1" stop-color="${C['negro-pavonado']}"/></radialGradient></defs>` +
  `<path d="M38,49 L112,49 L108,59 L42,59 Z" fill="url(#c)" stroke="${C['negro-pavonado']}" stroke-width="1.2"/>` +
  `<rect x="46" y="42" width="14" height="9" fill="url(#b)" stroke="${C['negro-pavonado']}" stroke-width="1"/><rect x="92" y="42" width="14" height="9" fill="url(#b)" stroke="${C['negro-pavonado']}" stroke-width="1"/>` +
  `<path d="M16,22 Q16,12 28,12 L120,12 Q134,12 134,22 L134,38 Q134,48 120,48 L28,48 Q16,48 16,38 Z" fill="url(#b)" stroke="${C['negro-pavonado']}" stroke-width="1.4"/>` +
  `<path d="M26,17 L122,17" stroke="${C.niebla}" stroke-opacity="0.45" stroke-width="2" stroke-linecap="round" fill="none"/>` +
  `<path d="M16,26 L10,26 L10,34 L16,34 Z" fill="url(#c)" stroke="${C['negro-pavonado']}" stroke-width="1"/>` +
  `<ellipse cx="136" cy="30" rx="6" ry="19" fill="url(#l)" stroke="${C['negro-pavonado']}" stroke-width="1.4"/><path d="M134,18 Q138,24 136,30" stroke="${C.hueso}" stroke-opacity="0.7" fill="none" stroke-width="1.2"/>` +
  `<rect x="64" y="4" width="20" height="10" rx="1" fill="url(#c)" stroke="${C['negro-pavonado']}" stroke-width="1.1"/><rect x="100" y="24" width="14" height="22" fill="url(#c)" stroke="${C['negro-pavonado']}" stroke-width="1" opacity="0"/>` +
  `<path d="M60,12 L60,48 M90,12 L90,48" stroke="${C['negro-pavonado']}" stroke-opacity="0.6" stroke-width="2"/></svg>`;

const CARGADOR_AR =
  `<svg viewBox="0 0 90 124"><defs>${grad('m', C.niebla, C['trazo-fuerte'], C.acero)}</defs>` +
  `<path d="M2,2 L68,2 L88,108 Q90,122 76,122 L24,122 Q10,122 8,108 Z" fill="url(#m)" stroke="${C['negro-pavonado']}" stroke-width="1.5" stroke-linejoin="round"/>` +
  `<path d="M16,34 L76,34 M20,60 L80,60 M24,86 L84,86" stroke="${C['negro-pavonado']}" stroke-opacity="0.5" stroke-width="2" fill="none"/>` +
  `<path d="M6,6 L8,100" stroke="${C.hueso}" stroke-opacity="0.45" stroke-width="2" fill="none"/>` +
  `<rect x="6" y="112" width="76" height="8" fill="${C.carbon}" stroke="${C['negro-pavonado']}" stroke-width="1"/></svg>`;

const CARGADOR_AK =
  `<svg viewBox="0 0 144 150"><defs>${grad('m', C.niebla, C['trazo-fuerte'], C.acero)}</defs>` +
  `<path d="M2,2 L70,2 Q80,64 132,110 Q144,124 132,136 L92,150 Q28,118 2,2 Z" fill="url(#m)" stroke="${C['negro-pavonado']}" stroke-width="1.5" stroke-linejoin="round"/>` +
  `<path d="M22,40 L74,40 M40,80 L100,92 M72,114 L120,128" stroke="${C['negro-pavonado']}" stroke-opacity="0.5" stroke-width="2.2" fill="none"/>` +
  `<path d="M8,8 Q26,90 80,138" stroke="${C.hueso}" stroke-opacity="0.4" stroke-width="2" fill="none"/></svg>`;

const BOCACHA =
  `<svg viewBox="0 0 78 26"><defs>${grad('m', C.niebla, C.acero, C.carbon)}</defs>` +
  `<path d="M2,3 L70,3 L76,9 L76,17 L70,23 L2,23 Z" fill="url(#m)" stroke="${C['negro-pavonado']}" stroke-width="1.3" stroke-linejoin="round"/>` +
  `<path d="M18,3 L18,23 M32,3 L32,23 M46,3 L46,23" stroke="${C['negro-pavonado']}" stroke-width="3" fill="none"/>` +
  `<path d="M4,5 L68,5" stroke="${C.hueso}" stroke-opacity="0.5" stroke-width="1.4" fill="none"/></svg>`;

const BOCACHA_AK =
  `<svg viewBox="0 0 74 22"><defs>${grad('m', C.niebla, C.acero, C.carbon)}</defs>` +
  `<path d="M2,2 L66,2 L72,6 L72,20 L2,20 Z" fill="url(#m)" stroke="${C['negro-pavonado']}" stroke-width="1.3" stroke-linejoin="round"/>` +
  `<path d="M16,2 L16,20 M28,2 L28,20 M40,2 L40,20" stroke="${C['negro-pavonado']}" stroke-width="3" fill="none"/>` +
  `<path d="M4,4 L64,4" stroke="${C.hueso}" stroke-opacity="0.5" stroke-width="1.4" fill="none"/></svg>`;

const LINTERNA =
  `<svg viewBox="0 0 92 36"><defs>${grad('m', C['trazo-fuerte'], C.grafito, C['negro-pavonado'])}` +
  `<radialGradient id="h" cx="0.4" cy="0.4" r="0.8"><stop offset="0" stop-color="${C['laton-claro']}"/><stop offset="1" stop-color="${C.laton}"/></radialGradient></defs>` +
  `<path d="M4,8 L64,8 L64,28 L4,28 Z" fill="url(#m)" stroke="${C['negro-pavonado']}" stroke-width="1.3"/>` +
  `<path d="M64,4 L86,2 L86,34 L64,32 Z" fill="url(#m)" stroke="${C['negro-pavonado']}" stroke-width="1.3"/>` +
  `<ellipse cx="86" cy="18" rx="3.5" ry="14" fill="url(#h)" stroke="${C['negro-pavonado']}" stroke-width="1"/>` +
  `<path d="M16,8 L16,28 M24,8 L24,28 M32,8 L32,28" stroke="${C['negro-pavonado']}" stroke-opacity="0.6" stroke-width="2" fill="none"/>` +
  `<path d="M6,11 L62,11" stroke="${C.hueso}" stroke-opacity="0.4" stroke-width="1.6" fill="none"/></svg>`;

const EMPUNADURA =
  `<svg viewBox="0 0 40 84"><defs>${grad('m', C.acero, C.grafito, C['negro-pavonado'])}</defs>` +
  `<path d="M4,2 L36,2 L36,10 L30,74 Q29,82 20,82 Q10,82 9,74 L4,10 Z" fill="url(#m)" stroke="${C['negro-pavonado']}" stroke-width="1.3" stroke-linejoin="round"/>` +
  `<path d="M10,22 L32,22 M10,36 L31,36 M11,50 L30,50 M12,64 L29,64" stroke="${C['negro-pavonado']}" stroke-opacity="0.6" stroke-width="2" fill="none"/>` +
  `<path d="M7,8 L12,72" stroke="${C.hueso}" stroke-opacity="0.4" stroke-width="1.6" fill="none"/></svg>`;

const ILUSTRACIONES: Readonly<Record<string, string>> = {
  'optica-ejemplo': OPTICA,
  'cargador-ejemplo': CARGADOR_AR,
  'cargador-ak-ejemplo': CARGADOR_AK,
  'bocacha-ejemplo': BOCACHA,
  'freno-ak-ejemplo': BOCACHA_AK,
  'linterna-ejemplo': LINTERNA,
  'empunadura-ejemplo': EMPUNADURA,
};

/** Resolutor de ejemplo: ilustraciones propias solo para algunas piezas; el resto, `null` (el renderizador pone marcador). */
export const resolverEjemplo: ResolverActivo = (slug) => ILUSTRACIONES[slug] ?? null;
