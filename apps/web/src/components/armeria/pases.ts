// Contrato entre el horno (horno/Horno.tsx y Blender) y el compositor del nivel B (nivel-b/compositor.ts, WebGL2
// sin three.js): qué pases hay, con qué exposición se guardan y cómo va codificada la profundidad.

/** Los pases de luz se guardan con esta exposición: el B los divide para recuperar hasta 2,0 lineal. */
export const EXPOSICION_HORNO = 0.5;
/**
 * El pase «base» (relleno ambiente) se hornea con el ambiente de Blender a 0,22 (subido desde el 0,2 de las
 * pruebas para que se lea el ladrillo y el fondo de los módulos) y entra al compositor tal cual. Si se hornea con
 * otro valor, esta ganancia lo iguala (la luz es lineal): ganancia = ambiente deseado / ambiente horneado.
 */
export const GANANCIA_BASE = 1;
/** Profundidad codificada en 8 bits entre estas distancias (m) a la cámara. */
export const PROFUNDIDAD = { cerca: 1.5, lejos: 12 } as const;
/** Resolución de los pases (16:9): 2560 × 1440, la que se hornea con Cycles; el póster sale a 1920 y 960. */
export const TAMANO_PASE = { ancho: 2560, alto: 1440 } as const;

export const PASES_LUZ = ['base', 'tubo-izquierda', 'tubo-centro', 'tubo-derecha', 'calidas', 'rotulos'] as const;
export const PASES_DATOS = ['albedo', 'normal', 'profundidad'] as const;
export type Pase = (typeof PASES_LUZ)[number] | (typeof PASES_DATOS)[number];

/** Nombre del archivo de cada pase en el conjunto de vistas (assets-src/vistas/armeria, scripts/armeria/vistas.mjs). */
export const archivoPase = (pase: Pase) => `${pase}.webp`;

/**
 * Pases que apenas tienen detalle (relleno ambiente, rótulos y profundidad): se suben a la GPU a media resolución.
 * Auditoría de rendimiento S3: ocupaban lo mismo que el albedo (≈ 19 MB cada uno con mipmaps) para 13–25 KB de WebP.
 */
export const PASES_LIGEROS: readonly Pase[] = ['base', 'rotulos', 'profundidad'];

/**
 * Tamaño al que se suben los pases a la GPU según los píxeles físicos del lienzo: 1920 × 1080 basta hasta ~2200 px de
 * ancho físico (portátil a 1440 en DPR 1, incluso con el acercamiento de la apertura); por encima (DPR 2), 2560 × 1440.
 * Los ligeros, a la mitad. Se reescala al decodificar (`createImageBitmap`), sin cambiar los archivos.
 */
export function tamanoSubida(pase: Pase, anchoFisico: number): { ancho: number; alto: number } {
  const completo = anchoFisico > 2200 ? TAMANO_PASE : { ancho: 1920, alto: 1080 };
  const f = PASES_LIGEROS.includes(pase) ? 0.5 : 1;
  return { ancho: Math.round(completo.ancho * f), alto: Math.round(completo.alto * f) };
}
