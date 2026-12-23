// Textos de la interfaz del Banco (es-ES). Los motivos de cada veredicto NO están aquí: los escribe el motor.
import type { Verdict } from '@taller6mm/compat';

export const RANURAS: Readonly<Record<string, string>> = {
  stock: 'Culata',
  magnifier: 'Magnificador',
  optic: 'Óptica',
  light: 'Linterna',
  muzzle: 'Boca del cañón',
  foregrip: 'Empuñadura delantera',
  magazine: 'Cargador',
  'rail.top': 'Raíl superior',
  'rail.side.l': 'Raíl izquierdo',
  'rail.side.r': 'Raíl derecho',
  'rail.bottom': 'Raíl inferior',
  'rail.side': 'Raíl lateral',
  rail: 'Raíl',
  switch: 'Interruptor',
  handguard: 'Guardamanos',
  grip: 'Pistolete',
  bipod: 'Bípode',
  laser: 'Láser',
};
export const nombreRanura = (clave: string): string => RANURAS[clave] ?? clave.replaceAll(/[.-]/g, ' ');

/** `corto`, bajo cada pieza; `titular`, junto a la pieza que se está mirando. */
export const VEREDICTOS: Readonly<Record<Verdict, { corto: string; titular: string; icono: string }>> = {
  compatible: { corto: 'Encaja', titular: 'Encaja', icono: 'ok' },
  compatible_con_adaptador: { corto: 'Con adaptador', titular: 'Encaja con adaptador', icono: 'aviso' },
  requiere_modificacion: { corto: 'Hay que modificarla', titular: 'Hay que modificarla', icono: 'aviso' },
  incompatible: { corto: 'No encaja', titular: 'No encaja', icono: 'error' },
  desconocido: { corto: 'No lo sé', titular: 'No sé si encaja', icono: 'desconocido' },
};

/** Quién respalda un dato. */
export const FUENTES: Readonly<Record<string, string>> = {
  estandar: 'norma técnica',
  fabricante: 'ficha del fabricante',
  manual: 'manual',
};
export const SIN_ILUSTRAR = 'Sin ilustrar todavía';
/** Bajo una réplica real sin lámina se ve la plantilla de su familia: se dice que no es su dibujo. */
export const ESQUEMA = 'Esquema de una AR genérica (T0), no de esta réplica';
export const EJEMPLO = 'Datos de ejemplo: réplica y piezas ficticias';
export const EN_PRUEBAS = 'Catálogo en pruebas, con datos de las fichas oficiales';

/** Lo que dice el botón de montar: nunca promete más de lo que sabe el motor. */
export const MONTAR: Readonly<Record<Verdict, string>> = {
  compatible: 'Montar',
  compatible_con_adaptador: 'Montar con el adaptador',
  requiere_modificacion: 'Montar modificada',
  incompatible: '',
  desconocido: 'Montar sin confirmar',
};
export const CONFIANZA = { high: 'alta', medium: 'media', low: 'baja' } as const;
export const FIDELIDAD = { ilustrativa: 'Ilustrativa', aproximada: 'Aproximada', verificada: 'Verificada' } as const;

export const fecha = (iso: string): string => {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
};
