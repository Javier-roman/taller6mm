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
  /** Fondo ampliado: cuánto sobresale de la lámina 16:10 (factor de ancho y de alto). */
  fondo: { ancho: number; alto: number };
}

export interface Rotulo {
  /** Esquina superior izquierda del texto. */
  en: Punto;
  /** Ancho máximo al desplegar el veredicto. */
  ancho: number;
  /** De qué lado del texto sale la línea guía. */
  sale: 'abajo' | 'arriba' | 'izquierda';
  /** Hacia dónde se queda apartada una pieza que se está probando. */
  aparta: Punto;
}

/** Sitio de cada rótulo: elegido a mano sobre los huecos libres del tapete, para que el veredicto se lea junto a su pieza. */
export const ROTULOS: Readonly<Record<string, Rotulo>> = {
  stock: { en: [0.045, 0.155], ancho: 0.2, sale: 'abajo', aparta: [-1, 0] },
  magnifier: { en: [0.262, 0.135], ancho: 0.19, sale: 'abajo', aparta: [0, -1] },
  optic: { en: [0.472, 0.135], ancho: 0.2, sale: 'abajo', aparta: [0, -1] },
  light: { en: [0.69, 0.135], ancho: 0.19, sale: 'abajo', aparta: [0, -1] },
  muzzle: { en: [0.805, 0.45], ancho: 0.175, sale: 'arriba', aparta: [1, 0] },
  foregrip: { en: [0.635, 0.45], ancho: 0.155, sale: 'izquierda', aparta: [0, 1] },
  magazine: { en: [0.515, 0.565], ancho: 0.27, sale: 'izquierda', aparta: [0, 1] },
};

/** Orden de lectura y de tabulación: de la culata a la boca, primero lo de arriba. */
export const ORDEN = ['stock', 'magnifier', 'optic', 'light', 'muzzle', 'foregrip', 'magazine'] as const;

/** Franja del tapete donde se dejan las piezas candidatas. */
export const BANDEJA = { x0: 0.19, x1: 0.975, y: 0.785 } as const;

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
export function sitioDePrueba(cuerpo: Caja, ancla: Punto, aparta: Punto): Punto {
  return [ancla[0] + aparta[0] * (cuerpo[2] / 2 + HUECO), ancla[1] + aparta[1] * (cuerpo[3] / 2 + HUECO)];
}

/** Extremos de la línea guía de un rótulo hasta su ancla (en fracciones). */
export function guia(r: Rotulo, caja: { w: number; h: number }, ancla: Punto): readonly [Punto, Punto] {
  const [x, y] = r.en;
  if (r.sale === 'abajo') return [[x, y + caja.h], ancla];
  if (r.sale === 'arriba') return [[x, y], ancla];
  return [[x - 0.006, y + 0.014], ancla];
}
