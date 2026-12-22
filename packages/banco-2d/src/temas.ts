// Temas de la lámina 2D: oscuro (por defecto, penumbra de la Armería, docs/02) y claro (para tiendas). Solo tokens.
import { colors as C } from '@taller6mm/ui/tokens';
import type { Material } from './perfiles.ts';

type Parada = readonly (readonly [number, string])[];

export interface Tema {
  readonly id: 'oscuro' | 'claro';
  readonly fondo: string;
  readonly luz: string;
  readonly luzOp: number;
  readonly mesa: string;
  readonly mesaOp: number;
  readonly texto: string;
  readonly textoSec: string;
  readonly chipFondo: string;
  readonly chipBorde: string;
  readonly chipTexto: string;
  readonly insigniaFondo: string;
  readonly insigniaBorde: string;
  readonly insigniaTexto: string;
  readonly sombra: string;
  /** Multiplicador de la opacidad de las sombras (sobre oscuro hacen falta más densas para verse). */
  readonly sombraK: number;
  readonly rimLuz: string;
  readonly rimLuzOp: number;
  readonly brilloOp: number;
  readonly trazo: string;
  readonly detalleOp: number;
  readonly marcas: string;
  readonly marcaRelleno: string;
  readonly marcaRellenoOp: number;
  readonly marcaHalo: string;
  readonly marcaTrazo: string;
  readonly rayado: string;
  readonly rayadoOp: number;
  readonly rotuloFondo: string;
  readonly rotuloTexto: string;
  readonly materiales: Readonly<Record<Material, Parada>>;
}

export const TEMAS: Readonly<Record<'oscuro' | 'claro', Tema>> = {
  oscuro: {
    id: 'oscuro',
    fondo: C.carbon,
    luz: C['trazo-fuerte'],
    luzOp: 0.34,
    mesa: C['negro-pavonado'],
    mesaOp: 0.55,
    texto: C.hueso,
    textoSec: C.niebla,
    chipFondo: C.grafito,
    chipBorde: C['trazo-fuerte'],
    chipTexto: C.hueso,
    insigniaFondo: C.hueso,
    insigniaBorde: C['negro-pavonado'],
    insigniaTexto: C['negro-pavonado'],
    sombra: C['negro-pavonado'],
    sombraK: 1.7,
    rimLuz: C.hueso,
    rimLuzOp: 0.75,
    brilloOp: 0.5,
    trazo: C['negro-pavonado'],
    detalleOp: 0.7,
    marcas: C['trazo-fuerte'],
    marcaRelleno: C.hueso,
    marcaRellenoOp: 0.14,
    marcaHalo: C['negro-pavonado'],
    marcaTrazo: C.hueso,
    rayado: C.hueso,
    rayadoOp: 0.3,
    rotuloFondo: C.hueso,
    rotuloTexto: C['tinta-papel'],
    materiales: {
      // Negro sobre penumbra: el cuerpo queda oscuro y lo dibuja el filo de luz, no un relleno gris claro (parecía juguete).
      polimero: [
        [0, C.acero],
        [0.22, C.grafito],
        [1, C['negro-pavonado']],
      ],
      aluminio: [
        [0, C['trazo-fuerte']],
        [0.16, C.acero],
        [0.6, C.grafito],
        [1, C.carbon],
      ],
      acero: [
        [0, C.niebla],
        [0.24, C['trazo-fuerte']],
        [0.62, C.acero],
        [1, C.grafito],
      ],
      madera: [
        [0, C.laton],
        [0.4, C['verde-ranger']],
        [1, C['tinta-papel']],
      ],
    },
  },
  claro: {
    id: 'claro',
    fondo: C.papel,
    luz: C.hueso,
    luzOp: 0.75,
    mesa: C['tinta-papel'],
    mesaOp: 0.1,
    texto: C['tinta-papel'],
    textoSec: C.acero,
    chipFondo: C.hueso,
    chipBorde: C.acero,
    chipTexto: C['tinta-papel'],
    insigniaFondo: C['negro-pavonado'],
    insigniaBorde: C.hueso,
    insigniaTexto: C.hueso,
    sombra: C['negro-pavonado'],
    sombraK: 1,
    rimLuz: C.hueso,
    rimLuzOp: 0.5,
    brilloOp: 0.32,
    trazo: C['negro-pavonado'],
    detalleOp: 0.55,
    marcas: C.acero,
    marcaRelleno: C.hueso,
    marcaRellenoOp: 0.38,
    marcaHalo: C.hueso,
    marcaTrazo: C['tinta-papel'],
    rayado: C['tinta-papel'],
    rayadoOp: 0.35,
    rotuloFondo: C.hueso,
    rotuloTexto: C['tinta-papel'],
    materiales: {
      polimero: [
        [0, C.acero],
        [0.35, C.grafito],
        [1, C['negro-pavonado']],
      ],
      aluminio: [
        [0, C['trazo-fuerte']],
        [0.3, C.acero],
        [1, C.carbon],
      ],
      acero: [
        [0, C.niebla],
        [0.28, C['trazo-fuerte']],
        [0.7, C.acero],
        [1, C.carbon],
      ],
      madera: [
        [0, C.kraft],
        [0.5, C.fde],
        [1, C['tinta-papel']],
      ],
    },
  },
};
