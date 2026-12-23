// Geometría del entorno del Banco: dónde cae cada capa y cada rótulo sobre la escena (fracciones 0-1 de una lámina 16:10,
// la misma cámara con la que se horneó). Lógica pura, sin DOM: aquí se decide que la pieza vuele hasta SU ranura y que una
// pieza que no encaja se quede a un palmo de ella.

export type Luz = 'penumbra' | 'plena';
export type Caja = readonly [x: number, y: number, ancho: number, alto: number];
export type Punto = readonly [x: number, y: number];

export interface Capa {
  archivo: string;
  /** Recorte completo de la imagen (pieza + sombra). */
  caja: Caja;
  /** Solo el cuerpo de la pieza, sin su sombra. */
  cuerpo: Caja;
}
export interface Lamina {
  montada?: Partial<Record<Luz, Capa>>;
  suelta?: Partial<Record<Luz, Capa>>;
}
export interface Manifiesto {
  base: Partial<Record<Luz, Capa>>;
  piezas: Record<string, Lamina & { ranura: string }>;
  anclas: Record<string, readonly number[]>;
}

export interface Rotulo {
  /** Esquina superior izquierda del texto con la escena en reposo. */
  en: Punto;
  /** Sitio y ancho del veredicto al abrir la ranura: un hueco libre del tapete, junto a la pieza y sin pisarla. */
  abierto: { en: Punto; ancho: number };
  /** Hacia dónde se queda apartada una pieza que se está probando, y a qué distancia (por defecto, un palmo). */
  aparta: Punto;
  hueco?: number;
  /** Dónde se señala la ranura vacía (raíl, rosca, brocal) si el ancla cae en el aire cuando falta la pieza. */
  libre?: Punto;
  /** Punto del modelo (`manifiesto.anclas`) que hace de ancla cuando la clave de la ranura no es la de las láminas. */
  zona?: string;
  /** La ranura queda en el lado de la réplica que no se ve: su punto se pinta hueco. */
  detras?: boolean;
  /** Parte de la plantilla que se entinta al ocupar la ranura (x0, y0, x1, y1). */
  trazo?: readonly [number, number, number, number];
  /** Hacia dónde se aparta el nombre de su anillo (px) cuando no hay rótulos en el tapete: fuera de la réplica. */
  marca: Punto;
}

const OPTICA = { aparta: [0, -1], hueco: 0.052, marca: [24, -64] } as const;

/** Sitio de cada rótulo: elegido a mano sobre los huecos libres del tapete, para que el veredicto se lea junto a su pieza. */
export const ROTULOS: Readonly<Record<string, Rotulo>> = {
  stock: {
    // Debajo de la culata: arriba, en una tienda estrecha, chocaría con el nombre de la réplica.
    en: [0.13, 0.545],
    abierto: { en: [0.045, 0.54], ancho: 0.24 },
    aparta: [-1, 0],
    libre: [0.17, 0.359],
    trazo: [0.09, 0.3, 0.248, 0.53],
    marca: [-24, -60],
  },
  magnifier: {
    en: [0.262, 0.135],
    abierto: { en: [0.045, 0.115], ancho: 0.24 },
    aparta: [0, -1],
    libre: [0.367, 0.317],
    marca: [-40, -56],
  },
  optic: {
    en: [0.472, 0.135],
    abierto: { en: [0.545, 0.115], ancho: 0.3 },
    libre: [0.4437, 0.317],
    ...OPTICA,
  },
  light: { en: [0.69, 0.135], abierto: { en: [0.63, 0.1], ancho: 0.25 }, aparta: [0, -1], marca: [128, -34] },
  muzzle: {
    en: [0.805, 0.45],
    abierto: { en: [0.68, 0.46], ancho: 0.28 },
    aparta: [1, 0],
    libre: [0.77, 0.354],
    trazo: [0.758, 0.33, 0.812, 0.385],
    marca: [40, 52],
  },
  foregrip: { en: [0.635, 0.45], abierto: { en: [0.68, 0.46], ancho: 0.28 }, aparta: [0, 1], marca: [48, 40] },
  magazine: {
    en: [0.515, 0.565],
    abierto: { en: [0.545, 0.46], ancho: 0.3 },
    aparta: [0, 1],
    libre: [0.448, 0.468],
    trazo: [0.412, 0.462, 0.505, 0.71],
    marca: [52, 36],
  },
  // Claves del catálogo real (docs/03 §3.1): un raíl no dice qué se le pone, así que se nombran por su sitio.
  'rail.top': {
    en: [0.335, 0.135],
    abierto: { en: [0.5, 0.128], ancho: 0.38 },
    libre: [0.4146, 0.314],
    zona: 'optic',
    trazo: [0.3, 0.29, 0.702, 0.322],
    ...OPTICA,
  },
  'rail.side.l': {
    en: [0.54, 0.135],
    abierto: { en: [0.63, 0.1], ancho: 0.25 },
    aparta: [0, -1],
    libre: [0.566, 0.314],
    zona: 'light',
    detras: true,
    marca: [8, -32],
  },
  'rail.side.r': {
    en: [0.735, 0.135],
    abierto: { en: [0.63, 0.1], ancho: 0.25 },
    aparta: [0, -1],
    libre: [0.644, 0.345],
    zona: 'light',
    trazo: [0.49, 0.326, 0.702, 0.378],
    marca: [128, -28],
  },
  'rail.bottom': {
    en: [0.635, 0.45],
    abierto: { en: [0.68, 0.46], ancho: 0.28 },
    aparta: [0, 1],
    libre: [0.587, 0.4],
    zona: 'foregrip',
    trazo: [0.49, 0.38, 0.702, 0.41],
    marca: [48, 40],
  },
};

/** Orden de lectura y de tabulación: de la culata a la boca, primero lo de arriba. */
export const ORDEN = [
  'stock',
  'magnifier',
  'optic',
  'rail.top',
  'light',
  'rail.side.l',
  'rail.side.r',
  'muzzle',
  'foregrip',
  'rail.bottom',
  'magazine',
] as const;

/** Franja del tapete donde se dejan las piezas candidatas. */
export const BANDEJA = { x0: 0.19, x1: 0.975, y: 0.785 } as const;

/** Piezas que caben a la vez en la bandeja sin que se pisen sus nombres. */
export const POR_TANDA = 6;

export const centro = (c: Caja): Punto => [c[0] + c[2] / 2, c[1] + c[3] / 2];

/** Centro de cada candidata en la bandeja: se reparte el hueco según lo que ocupa cada una, con un mínimo para su texto. */
export function repartir(anchos: readonly number[], minimo = 0.135): Punto[] {
  const total = BANDEJA.x1 - BANDEJA.x0;
  const huecos = anchos.map((a) => Math.max(a + 0.02, minimo));
  const suma = huecos.reduce((s, h) => s + h, 0);
  // Si sobra sitio, se reparte (hasta un tope, para que dos piezas no queden en puntas opuestas del banco).
  const aire = suma < total ? Math.min((total - suma) / Math.max(1, anchos.length), 0.05) : 0;
  const escala = suma > total ? total / suma : 1;
  let x = BANDEJA.x0;
  return huecos.map((h) => {
    const w = h * escala + aire;
    const p: Punto = [x + w / 2, BANDEJA.y];
    x += w;
    return p;
  });
}

/** Desplazamiento (fracciones de la lámina) que lleva una capa para que su cuerpo quede centrado en `destino`. */
export function desplaza(capa: Capa, destino: Punto): Punto {
  const [cx, cy] = centro(capa.cuerpo);
  return [destino[0] - cx, destino[1] - cy];
}

const HUECO = 0.022;
/** Centro de una pieza que se prueba y no está montada: su borde queda a un palmo del ancla, sin tocar la réplica. */
export function sitioDePrueba(cuerpo: Caja, ancla: Punto, ranura: string): Punto {
  const { aparta = [0, -1], hueco = HUECO } = ROTULOS[ranura] ?? {};
  return [ancla[0] + aparta[0] * (cuerpo[2] / 2 + hueco), ancla[1] + aparta[1] * (cuerpo[3] / 2 + hueco)];
}

/** Punto del borde de una pieza (centrada en `en`) que mira al rótulo: ahí llega la línea guía mientras se prueba. */
export function bordeHacia(cuerpo: Caja, en: Punto, rotulo: Punto): Punto {
  const cabe = (v: number, c: number, medio: number) => Math.min(Math.max(v, c - medio), c + medio);
  return [cabe(rotulo[0], en[0], cuerpo[2] * 0.46), cabe(rotulo[1], en[1], cuerpo[3] * 0.2)];
}

/** Línea guía: del borde del texto (caja en fracciones) más cercano al ancla, hasta el ancla. */
export function guia([x, y, w, h]: Caja, ancla: Punto): readonly [Punto, Punto] {
  const aire = 0.006;
  const px = Math.min(Math.max(ancla[0], x), x + w);
  const py = ancla[1] > y + h ? y + h + aire : ancla[1] < y ? y - aire : Math.min(Math.max(ancla[1], y), y + h);
  // Si el ancla queda a un lado, la línea sale del costado y no cruza el texto.
  if (ancla[0] < x - aire) return [[x - aire, Math.min(Math.max(ancla[1], y + 0.012), y + h - 0.012)], ancla];
  if (ancla[0] > x + w + aire && ancla[1] <= y + h) return [[x + w + aire, py], ancla];
  return [[px, py], ancla];
}
