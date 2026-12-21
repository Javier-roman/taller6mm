// Demo de integración para tiendas (B6): `/demo/socio` es una tienda FICTICIA que incrusta el configurador con el cargador
// del socio. Lógica pura y comprobable; la página y el panel solo la llaman.
// Principios:
//   - solo fuera de producción (como los socios de `socios/demo/`): en producción la ruta no existe (404);
//   - la página de la tienda y el iframe salen del MISMO origen, así que el socio de demostración se enmarca a sí mismo:
//     a su lista fija (solo locales) se añade UN origen exacto, el de la propia petición, y solo si es válido. Nunca un comodín;
//   - el panel de desarrollador solo pinta con `textContent` lo que llega por `postMessage` (datos no fiables).
import { MAX_PARTNER_ORIGINS, OriginSchema, type PartnerTheme } from '@taller6mm/compat';
import type { Socio } from './embed-banco';

/** Id del socio de demostración (`socios/demo/tienda-demo.json`). */
export const SOCIO_DEMO = 'tienda-demo';
/** Plataforma que enseña la demo. */
export const PLATAFORMA_DEMO = 'm4a1';

/** La demo existe en local y en preview; cualquier otro valor cuenta como producción (falla cerrado, como el resto de la web). */
export const demoDisponible = (entorno: string | undefined): boolean => entorno === 'local' || entorno === 'preview';

/**
 * El socio de demostración con el origen de la propia página añadido a los permitidos (si es válido y no está ya).
 * Un socio que no es de demostración se devuelve tal cual.
 */
export function conOrigenPropio(socio: Socio, origenPropio: string): Socio {
  if (
    !socio.demo ||
    !OriginSchema.safeParse(origenPropio).success ||
    socio.origenes.includes(origenPropio) ||
    socio.origenes.length >= MAX_PARTNER_ORIGINS
  )
    return socio;
  return { ...socio, origenes: [...socio.origenes, origenPropio] };
}

/** Temas que el botón «claro/oscuro» envía al configurador. Todos pasan el contraste AA del contrato (lo comprueba un test). */
export const TEMAS_SOCIO = {
  claro: {
    surface: '#ffffff',
    text: '#1a1f24',
    textMuted: '#4a535b',
    accent: '#0b5cad',
    accentText: '#ffffff',
    border: '#c9ced3',
  },
  oscuro: {
    surface: '#161a1f',
    text: '#f1f3f5',
    textMuted: '#b4bcc4',
    accent: '#8ec1ff',
    accentText: '#0a1a2e',
    border: '#39424b',
  },
} as const satisfies Record<string, PartnerTheme>;

const VEREDICTOS = [
  'compatible',
  'compatible_con_adaptador',
  'requiere_modificacion',
  'incompatible',
  'desconocido',
] as const;
export type VeredictoPanel = (typeof VEREDICTOS)[number];

export interface LineaEvento {
  tipo: string;
  resumen: string;
}

const limpiar = (s: unknown, max: number): string => {
  const texto = typeof s === 'string' ? s : '';
  // Sin caracteres de control; el panel además solo escribe con textContent.
  return [...texto]
    .filter((c) => (c.codePointAt(0) ?? 0) >= 0x20 && c !== '\u007f')
    .slice(0, max)
    .join('');
};

/**
 * Resume un mensaje del configurador para el panel. Lo que llega NO está validado por el cargador (no lleva Zod), así que aquí
 * solo se leen campos con tipo comprobado y se acota todo; lo desconocido se ignora (devuelve `null`).
 */
export function resumirEvento(tipo: string, detalle: unknown): LineaEvento | null {
  const d: Record<string, unknown> =
    typeof detalle === 'object' && detalle !== null ? (detalle as Record<string, unknown>) : {};
  switch (tipo) {
    case 'ready':
      return { tipo, resumen: `Listo · plataforma ${limpiar(d['platformSlug'], 80) || 'sin indicar'}` };
    case 'build-changed': {
      const v = VEREDICTOS.find((x) => x === d['verdict']);
      const nodos = Array.isArray(d['nodeVerdicts']) ? d['nodeVerdicts'].length : 0;
      if (!v) return null;
      return {
        tipo,
        resumen: `Veredicto global: ${v} · ${nodos} ${nodos === 1 ? 'pieza evaluada' : 'piezas evaluadas'}${nodos === 0 ? ' (réplica base sin accesorios)' : ''}`,
      };
    }
    case 'go-to-shop':
    case 'add-to-cart':
      return { tipo, resumen: `${limpiar(d['partSlug'], 80)} · SKU ${limpiar(d['sku'], 64)}` };
    default:
      return null;
  }
}
