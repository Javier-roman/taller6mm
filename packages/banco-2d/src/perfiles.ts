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
    d: 'M112,181 Q112,173 121,173 L252,186 L252,222 L190,236 L128,238 Q112,238 112,229 Z',
    detalle: 'M126,176 L126,236 M144,178 L144,237 M162,181 L162,236 M180,184 L180,232 M200,196 L240,201',
    brillo: 'M123,175 L250,188',
  },
  {
    id: 'tubo',
    material: 'aluminio',
    d: 'M246,190 L352,190 L352,210 L246,210 Z',
    detalle: 'M268,190 L268,210 M332,190 L332,210',
    brillo: 'M248,192 L350,192',
  },
  {
    id: 'cargador',
    material: 'acero',
    d: 'M542,262 L588,262 L614,396 Q616,412 602,414 L576,414 Q561,414 559,400 Z',
    detalle: 'M550,300 L596,300 M554,330 L602,330 M558,360 L608,360 M562,388 L612,388',
    brillo: 'M546,266 L563,402',
  },
  {
    id: 'empunadura',
    material: 'polimero',
    d: 'M448,236 L490,236 L474,330 Q472,343 460,343 L438,343 Q428,343 430,333 Z',
    detalle: 'M446,268 L486,268 M442,290 L482,290 M439,312 L478,312',
    brillo: 'M451,240 L436,334',
  },
  {
    id: 'inferior',
    material: 'aluminio',
    d: 'M346,214 L614,214 L618,262 L536,262 L530,244 L452,244 L418,232 L346,226 Z',
    detalle: 'M596,262 L596,220 M376,222 L376,232',
    brillo: 'M350,216 L612,216',
  },
  {
    id: 'superior',
    material: 'aluminio',
    d: 'M340,170 L350,160 L648,160 L648,214 L344,214 Z',
    detalle:
      'M470,172 L556,172 L556,198 L470,198 Z M478,172 L478,198 M590,184 L612,184 L616,190 L616,198 L590,198 Z M562,166 L586,166 L590,214 M370,200 a3,3 0 1,0 6,0 a3,3 0 1,0 -6,0 M400,166 L400,214',
    brillo: 'M354,162 L646,162',
  },
  {
    id: 'guardamonte',
    material: 'polimero',
    d: 'M492,244 L492,268 Q492,278 502,278 L528,278 L536,262 L528,262 L524,270 L506,270 Q500,270 500,264 L500,244 Z',
  },
  { id: 'gatillo', material: 'acero', d: 'M510,246 L517,246 L514,266 L508,266 Z' },
  { id: 'cañon', material: 'acero', d: 'M880,190 L1048,190 L1048,201 L880,201 Z', brillo: 'M882,192 L1046,192' },
  {
    id: 'guardamanos',
    material: 'polimero',
    d: 'M654,176 L872,178 Q882,179 884,186 L884,206 Q882,213 872,214 L654,216 Z',
    detalle:
      'M672,187 L686,187 M672,205 L686,205 M694,187 L708,187 M694,205 L708,205 M716,187 L730,187 M716,205 L730,205 M738,187 L752,187 M738,205 L752,205 M760,187 L774,187 M760,205 L774,205 M782,187 L796,187 M782,205 L796,205 M804,187 L818,187 M804,205 L818,205 M826,187 L840,187 M826,205 L840,205 M848,187 L862,187 M848,205 L862,205',
    brillo: 'M658,178 L870,180',
  },
  { id: 'anillo', material: 'aluminio', d: 'M642,170 L656,170 L656,222 L642,222 Z', brillo: 'M644,172 L644,220' },
  {
    id: 'base-punto',
    material: 'acero',
    d: 'M868,201 L874,160 L894,160 L900,201 Z',
    detalle: 'M884,164 L884,201',
  },
  { id: 'orejas', material: 'acero', d: 'M874,142 L894,142 L894,160 L874,160 Z' },
  { id: 'punto', material: 'acero', d: 'M882,112 L886,112 L886,142 L882,142 Z' },
  {
    id: 'boca',
    material: 'acero',
    d: 'M1040,185 L1106,185 L1114,190 L1114,201 L1106,206 L1040,206 Z',
    detalle: 'M1054,185 L1054,206 M1068,185 L1068,206 M1082,185 L1082,206',
    brillo: 'M1042,187 L1104,187',
  },
  {
    id: 'carril',
    material: 'aluminio',
    d: 'M346,151 L648,151 L648,161 L346,161 Z',
    detalle: dientes(346, 648, 151, 10),
  },
  {
    id: 'palanca',
    material: 'acero',
    d: 'M330,144 L362,144 L362,161 L330,161 Z',
    detalle: 'M338,144 L338,161',
  },
];

const AR_ANCLAS: Readonly<Record<string, Caja>> = {
  stock: { x: 112, y: 173, w: 140, h: 65 },
  buffer_tube: { x: 246, y: 190, w: 106, h: 20 },
  grip: { x: 428, y: 236, w: 62, h: 108 },
  magazine: { x: 540, y: 262, w: 78, h: 154 },
  trigger_guard: { x: 490, y: 244, w: 46, h: 36 },
  charging_handle: { x: 330, y: 144, w: 32, h: 17 },
  handguard: { x: 654, y: 176, w: 230, h: 40 },
  battery: { x: 668, y: 180, w: 120, h: 32 },
  muzzle: { x: 1040, y: 184, w: 76, h: 24 },
  optic: { x: 430, y: 88, w: 150, h: 64 },
  magnifier: { x: 330, y: 90, w: 120, h: 62 },
  'rail.top': { x: 560, y: 120, w: 64, h: 32 },
  'rail.bottom': { x: 700, y: 211, w: 70, h: 30 },
  'rail.side.l': { x: 700, y: 182, w: 84, h: 26 },
  'rail.side.r': { x: 730, y: 178, w: 84, h: 26 },
  foregrip: { x: 770, y: 211, w: 40, h: 84 },
  bipod: { x: 810, y: 211, w: 70, h: 80 },
  light: { x: 790, y: 176, w: 92, h: 36 },
  laser: { x: 700, y: 184, w: 70, h: 28 },
  'backup_sight.front': { x: 860, y: 100, w: 30, h: 52 },
  'backup_sight.rear': { x: 340, y: 100, w: 30, h: 52 },
  'sling.front': { x: 892, y: 196, w: 20, h: 20 },
  'sling.rear': { x: 256, y: 206, w: 20, h: 20 },
  selector: { x: 420, y: 218, w: 22, h: 22 },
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
  caja: { x: 112, y: 112, w: 1006, h: 302 },
  carril: { x0: 346, x1: 648, y: 151 },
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
  const lee = (k: string) => (Object.hasOwn(AR_ANCLAS, k) ? AR_ANCLAS[k] : undefined);
  const a = lee(clave);
  if (a) return { w: a.w, h: a.h };
  const b = lee(clave.split('.')[0] ?? clave);
  return b ? { w: b.w, h: b.h } : { w: 72, h: 34 };
}
