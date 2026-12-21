// Perfiles esquemáticos de plataforma (vista de perfil, boca a la derecha): la silueta T0 propia del ADR-0016 §1 y las
// ANCLAS de cada ranura. Las unidades son «unidades de lámina» (px del viewBox): NO son milímetros ni se muestran como
// tales (ADR-0011 §2). Las siluetas son dibujo propio de Taller6mm, simplificado; no copian ningún producto concreto.

export interface Caja {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export type Material = 'polimero' | 'aluminio' | 'acero' | 'madera';

export interface Region {
  readonly id: string;
  readonly material: Material;
  readonly d: string;
  /** Trazos finos de detalle (juntas, ventilación…), en color de línea. */
  readonly detalle?: string;
  /** Trazo de brillo en el canto que mira a la luz (arriba-izquierda). */
  readonly brillo?: string;
}

export interface Carril {
  readonly x0: number;
  readonly x1: number;
  readonly y: number;
}

/** Regiones de la silueta que sustituye una ilustración aceptada de la pieza de esa ranura. */
export const REGIONES_SUSTITUIDAS: Readonly<Record<string, readonly string[]>> = {
  magazine: ['cargador'],
  stock: ['culata'],
  grip: ['empunadura'],
  handguard: ['guardamanos', 'guardamanos-alto', 'varilla'],
  muzzle: ['boca'],
  buffer_tube: ['tubo'],
};

export interface Perfil {
  readonly id: 'ar' | 'ak' | 'generico';
  readonly nombre: string;
  readonly regiones: readonly Region[];
  /** Caja que contiene la silueta entera (para encajar una ilustración de la réplica). */
  readonly caja: Caja;
  readonly carril: Carril;
  /** Cajas por ranura de la plataforma. Las de `region` cubren la parte homónima de la silueta. */
  readonly anclas: Readonly<Record<string, Caja>>;
  /** Ranuras cuya ancla es una región fija (no se desplaza por índice de raíl). */
  readonly fijas: ReadonlySet<string>;
}

/** Paso nominal entre ranuras de raíl, en unidades de lámina. El paso real vive en la interfaz y nunca se convierte aquí. */
export const PASO_RAIL = 14;

/** Marcas de las ranuras de un raíl, como un único trazo (da lectura de «raíl» y de índice sin cotas). */
function dientes(x0: number, x1: number, y: number, h: number): string {
  let d = '';
  for (let x = x0 + PASO_RAIL / 2; x < x1; x += PASO_RAIL) d += `M${x},${y} L${x},${y + h} `;
  return d.trim();
}

const AR_REGIONES: readonly Region[] = [
  {
    id: 'culata',
    material: 'polimero',
    d: 'M112,178 Q112,170 121,170 L262,184 L262,222 L196,238 L130,241 Q112,241 112,231 Z',
    detalle: 'M128,174 L128,238 M148,176 L148,240 M168,179 L168,240 M190,182 L190,236',
    brillo: 'M123,172 L261,186',
  },
  {
    id: 'tubo',
    material: 'aluminio',
    d: 'M254,186 L352,186 L352,208 L254,208 Z',
    detalle: 'M276,186 L276,208 M330,186 L330,208',
    brillo: 'M256,188 L350,188',
  },
  {
    id: 'cargador',
    material: 'acero',
    d: 'M556,256 L614,256 L632,360 Q634,377 618,379 L582,379 Q567,379 565,364 Z',
    detalle: 'M566,296 L624,296 M570,326 L628,326 M574,352 L630,352',
    brillo: 'M560,260 L572,355',
  },
  {
    id: 'empunadura',
    material: 'polimero',
    d: 'M452,252 L502,252 L482,360 Q480,373 466,373 L438,373 Q428,373 431,362 Z',
    detalle: 'M448,292 L494,292 M444,314 L490,314 M441,336 L486,336',
    brillo: 'M455,255 L440,345',
  },
  {
    id: 'inferior',
    material: 'aluminio',
    d: 'M344,214 L606,214 L606,252 L596,257 L560,257 L420,257 L344,244 Z',
    detalle: 'M592,252 L592,220 M536,228 Q544,236 536,244 M368,222 L368,238',
    brillo: 'M348,216 L604,216',
  },
  {
    id: 'superior',
    material: 'aluminio',
    d: 'M338,170 L356,160 L644,160 L644,216 L342,216 Z',
    detalle:
      'M470,174 L564,174 L564,198 L470,198 Z M470,174 L486,186 L470,198 M606,176 L606,214 M640,164 L640,214 M618,192 L632,192 L632,200 L618,200 Z',
    brillo: 'M360,162 L642,162',
  },
  {
    id: 'guardamonte',
    material: 'polimero',
    d: 'M504,257 L504,286 Q504,296 514,296 L560,296 Q570,296 570,286 L570,257 L562,257 L562,282 Q562,288 556,288 L518,288 Q512,288 512,282 L512,257 Z',
  },
  { id: 'gatillo', material: 'acero', d: 'M526,258 L534,258 L530,280 L524,280 Z' },
  { id: 'cañon', material: 'acero', d: 'M900,187 L1046,187 L1046,199 L900,199 Z' },
  {
    id: 'guardamanos',
    material: 'polimero',
    d: 'M640,170 L896,173 L903,179 L903,215 L896,220 L640,222 Z',
    detalle:
      'M668,178 L668,214 M692,178 L692,214 M716,178 L716,214 M740,178 L740,214 M764,178 L764,214 M788,178 L788,214 M812,178 L812,214 M836,178 L836,214 M860,178 L860,214',
    brillo: 'M646,175 L894,175',
  },
  { id: 'anillo', material: 'aluminio', d: 'M632,166 L644,166 L644,226 L632,226 Z' },
  { id: 'base-punto', material: 'acero', d: 'M870,150 L892,150 L892,172 L870,172 Z' },
  { id: 'punto', material: 'acero', d: 'M878,130 L884,130 L884,150 L878,150 Z' },
  {
    id: 'boca',
    material: 'acero',
    d: 'M1040,183 L1108,183 L1114,189 L1114,197 L1108,203 L1040,203 Z',
    detalle: 'M1056,183 L1056,203 M1070,183 L1070,203 M1084,183 L1084,203',
  },
  {
    id: 'carril',
    material: 'aluminio',
    d: 'M346,150 L902,150 L902,160 L346,160 Z',
    detalle: dientes(346, 902, 150, 10),
  },
  { id: 'palanca', material: 'acero', d: 'M334,145 L364,145 L364,160 L334,160 Z' },
];

const AR_ANCLAS: Readonly<Record<string, Caja>> = {
  stock: { x: 112, y: 170, w: 150, h: 71 },
  buffer_tube: { x: 254, y: 186, w: 98, h: 22 },
  grip: { x: 428, y: 252, w: 76, h: 122 },
  magazine: { x: 556, y: 256, w: 78, h: 124 },
  trigger_guard: { x: 504, y: 257, w: 68, h: 40 },
  charging_handle: { x: 334, y: 145, w: 30, h: 15 },
  handguard: { x: 640, y: 170, w: 263, h: 52 },
  battery: { x: 656, y: 174, w: 120, h: 44 },
  muzzle: { x: 1040, y: 181, w: 76, h: 24 },
  optic: { x: 470, y: 90, w: 150, h: 64 },
  magnifier: { x: 330, y: 92, w: 120, h: 62 },
  'rail.top': { x: 620, y: 124, w: 64, h: 30 },
  'rail.bottom': { x: 700, y: 218, w: 70, h: 30 },
  'rail.side.l': { x: 700, y: 180, w: 84, h: 26 },
  'rail.side.r': { x: 730, y: 176, w: 84, h: 26 },
  foregrip: { x: 770, y: 218, w: 40, h: 84 },
  bipod: { x: 810, y: 218, w: 70, h: 80 },
  light: { x: 800, y: 178, w: 92, h: 36 },
  laser: { x: 700, y: 184, w: 70, h: 28 },
  'backup_sight.front': { x: 868, y: 100, w: 30, h: 52 },
  'backup_sight.rear': { x: 350, y: 102, w: 30, h: 50 },
  'sling.front': { x: 888, y: 206, w: 20, h: 20 },
  'sling.rear': { x: 262, y: 206, w: 20, h: 20 },
  selector: { x: 430, y: 220, w: 22, h: 22 },
};

const AK_REGIONES: readonly Region[] = [
  {
    id: 'culata',
    material: 'madera',
    d: 'M72,198 Q72,189 83,189 L302,214 L302,262 L124,296 Q72,304 72,276 Z',
    detalle: 'M96,200 Q92,248 100,292 M180,222 L180,282',
    brillo: 'M80,191 L300,216',
  },
  {
    id: 'cargador',
    material: 'acero',
    d: 'M520,260 L588,260 Q598,322 652,370 Q664,384 652,396 L612,410 Q548,378 520,260 Z',
    detalle: 'M540,300 L596,300 M556,340 L616,350 M586,372 L640,386',
    brillo: 'M524,264 Q560,360 640,398',
  },
  {
    id: 'empunadura',
    material: 'polimero',
    d: 'M394,258 L446,258 L430,352 Q428,366 414,366 L380,366 Q371,366 373,355 Z',
    detalle: 'M392,286 L436,286 M388,308 L432,308 M384,330 L428,330',
  },
  {
    id: 'inferior',
    material: 'acero',
    d: 'M300,194 Q300,190 308,190 L652,190 L652,264 L300,264 Z',
    detalle: 'M410,264 L410,200 M322,206 L636,206 M560,208 L560,262',
    brillo: 'M312,192 L650,192',
  },
  {
    id: 'guardamonte',
    material: 'acero',
    d: 'M446,262 L446,292 Q446,302 456,302 L512,302 Q522,302 524,292 L526,264 L517,264 L515,288 Q514,293 509,293 L459,293 Q455,293 455,289 L455,264 Z',
  },
  { id: 'tapa', material: 'acero', d: 'M316,190 Q330,174 348,174 L618,174 L652,190 Z', brillo: 'M334,177 L610,177' },
  { id: 'mira-trasera', material: 'acero', d: 'M566,156 L612,156 L620,174 L560,174 Z' },
  {
    id: 'guardamanos-alto',
    material: 'madera',
    d: 'M650,194 L842,196 L852,214 L650,216 Z',
    detalle: 'M690,196 L690,214 M730,196 L730,214 M770,196 L770,214',
    brillo: 'M652,197 L840,198',
  },
  { id: 'cañon', material: 'acero', d: 'M850,208 L1004,208 L1004,221 L850,221 Z' },
  {
    id: 'guardamanos',
    material: 'madera',
    d: 'M650,220 L832,222 L842,262 L650,264 Z',
    detalle: 'M680,224 L680,262 M720,224 L720,262 M760,224 L760,262 M800,224 L800,262',
    brillo: 'M652,223 L830,224',
  },
  { id: 'base-punto', material: 'acero', d: 'M866,196 L906,196 L906,224 L866,224 Z' },
  { id: 'punto', material: 'acero', d: 'M880,166 L896,166 L896,196 L880,196 Z' },
  {
    id: 'boca',
    material: 'acero',
    d: 'M1000,203 L1070,203 L1074,212 L1074,224 L1000,224 Z',
    detalle: 'M1018,203 L1018,224 M1032,203 L1032,224 M1046,203 L1046,224',
  },
  { id: 'varilla', material: 'acero', d: 'M650,230 L906,230 L906,234 L650,234 Z' },
];

const AK_ANCLAS: Readonly<Record<string, Caja>> = {
  stock: { x: 72, y: 189, w: 230, h: 115 },
  buffer_tube: { x: 262, y: 200, w: 50, h: 40 },
  grip: { x: 373, y: 258, w: 73, h: 108 },
  magazine: { x: 520, y: 260, w: 144, h: 150 },
  trigger_guard: { x: 446, y: 262, w: 80, h: 40 },
  charging_handle: { x: 520, y: 190, w: 40, h: 20 },
  handguard: { x: 650, y: 194, w: 202, h: 70 },
  battery: { x: 660, y: 198, w: 120, h: 60 },
  muzzle: { x: 1000, y: 203, w: 74, h: 22 },
  optic: { x: 430, y: 96, w: 150, h: 64 },
  magnifier: { x: 330, y: 98, w: 120, h: 62 },
  'rail.top': { x: 380, y: 144, w: 64, h: 30 },
  'rail.bottom': { x: 700, y: 262, w: 70, h: 30 },
  'rail.side.l': { x: 700, y: 226, w: 84, h: 26 },
  'rail.side.r': { x: 730, y: 220, w: 84, h: 26 },
  foregrip: { x: 770, y: 262, w: 40, h: 84 },
  bipod: { x: 810, y: 262, w: 70, h: 80 },
  light: { x: 770, y: 228, w: 92, h: 36 },
  laser: { x: 700, y: 232, w: 70, h: 28 },
  'backup_sight.front': { x: 872, y: 116, w: 30, h: 52 },
  'backup_sight.rear': { x: 560, y: 106, w: 30, h: 50 },
  'sling.front': { x: 880, y: 236, w: 20, h: 20 },
  'sling.rear': { x: 290, y: 252, w: 20, h: 20 },
  selector: { x: 560, y: 220, w: 24, h: 22 },
};

const FIJAS = new Set([
  'stock',
  'buffer_tube',
  'grip',
  'magazine',
  'trigger_guard',
  'charging_handle',
  'handguard',
  'battery',
  'muzzle',
  'selector',
]);

const PERFIL_AR: Perfil = {
  id: 'ar',
  nombre: 'Perfil esquemático AR',
  regiones: AR_REGIONES,
  caja: { x: 112, y: 128, w: 1006, h: 252 },
  carril: { x0: 346, x1: 902, y: 150 },
  anclas: AR_ANCLAS,
  fijas: FIJAS,
};

const PERFIL_AK: Perfil = {
  id: 'ak',
  nombre: 'Perfil esquemático AK',
  regiones: AK_REGIONES,
  caja: { x: 72, y: 156, w: 1002, h: 254 },
  carril: { x0: 340, x1: 612, y: 174 },
  anclas: AK_ANCLAS,
  fijas: FIJAS,
};

/** Perfil neutro: solo cajas de zona, sin forma de réplica alguna (plataformas sin esquema propio). */
const PERFIL_GENERICO: Perfil = {
  id: 'generico',
  nombre: 'Esquema genérico (sin silueta propia)',
  regiones: [],
  caja: PERFIL_AR.caja,
  carril: PERFIL_AR.carril,
  anclas: AR_ANCLAS,
  fijas: FIJAS,
};

const PERFILES = { ar: PERFIL_AR, ak: PERFIL_AK, generico: PERFIL_GENERICO } as const;
export type PerfilId = keyof typeof PERFILES;

export const perfilPorId = (id: PerfilId): Perfil => PERFILES[id];

const TOKENS_AR = new Set(['ar', 'ar15', 'ar-15', 'm4', 'm4a1', 'm16', 'hk416', 'mws']);
const TOKENS_AK = new Set(['ak', 'ak47', 'ak74', 'akm', 'aks', 'rpk']);

/** Elige el perfil por los segmentos del slug de la plataforma (`m4-ejemplo` → `ar`). Sin coincidencia: `generico`. */
export function perfilDeSlug(slug: string): PerfilId {
  for (const parte of slug.split('-')) {
    if (TOKENS_AK.has(parte)) return 'ak';
    if (TOKENS_AR.has(parte)) return 'ar';
  }
  return 'generico';
}

/** Tamaño por defecto de una pieza según su ranura cuando el perfil no fija caja. */
export function tamanoPorRanura(clave: string): { w: number; h: number } {
  const a = AR_ANCLAS[clave];
  if (a) return { w: a.w, h: a.h };
  const base = clave.split('.')[0] ?? clave;
  const b = AR_ANCLAS[base];
  return b ? { w: b.w, h: b.h } : { w: 72, h: 34 };
}
