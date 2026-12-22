// Demo de integración para tiendas (B6): `/demo/socio` es una tienda FICTICIA que incrusta el configurador con el cargador
// del socio. Lógica pura y comprobable; la página y el panel solo la llaman.
// Principios:
//   - solo fuera de producción (como los socios de `socios/demo/`): en producción la ruta no existe (404);
//   - la página de la tienda y el iframe salen del MISMO origen, así que el socio de demostración se enmarca a sí mismo:
//     a su lista fija (solo locales) se añade UN origen exacto, el de la propia petición, y solo si es válido. Nunca un comodín;
//   - el panel de desarrollador solo pinta con `textContent` lo que llega por `postMessage` (datos no fiables).
import { type BuildVerdict, MAX_PARTNER_ORIGINS, OriginSchema, type PartnerTheme } from '@taller6mm/compat';
import type { Socio } from './embed-banco';

/** Id del socio de demostración (`socios/demo/tienda-demo.json`). */
export const SOCIO_DEMO = 'tienda-demo';
/** Plataforma que enseña la demo. */
export const PLATAFORMA_DEMO = 'm4a1';

/**
 * Qué funciona HOY en la demo y qué no, para decírselo a la tienda antes de que lo descubra sola. Se escribe a mano: al
 * conectar el motor, las ranuras o el botón de compra hay que mover la línea de lista (el e2e de la demo falla si el
 * configurador ya deja montar piezas y esto sigue diciendo que no).
 */
export const ESTADO_DEMO = {
  hoy: [
    'El configurador se abre dentro de tu página, con tus colores.',
    'El cliente monta accesorios sobre una réplica: hoy, la Tokyo Marui SOPMOD M4 (Next Generation).',
    'De cada pieza dice si encaja, si pide adaptador, si no encaja o si no lo sabemos, con el motivo y la fuente.',
    'Tu web recibe un aviso cada vez que cambia el montaje.',
  ],
  todaviaNo: [
    'Montar piezas en las demás réplicas: se pueden elegir, pero aún no tenemos los datos de sus ranuras.',
    'El botón que lleva cada pieza a su ficha en tu tienda.',
    'Precios y stock: no los mostramos ni los pedimos en esta versión.',
  ],
  pedimos: [
    'La dirección exacta de tu web (con https).',
    'Pegar dos líneas de código en la página donde lo quieras.',
    'Para el futuro botón de compra: qué referencia tuya corresponde a cada pieza.',
  ],
} as const;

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

/** Los mismos nombres que usa el configurador: el panel no enseña identificadores internos. */
const NOMBRE_VEREDICTO: Readonly<Record<BuildVerdict, string>> = {
  sin_piezas: 'sin piezas, nada que comprobar',
  compatible: 'compatible',
  compatible_con_adaptador: 'compatible con adaptador',
  requiere_modificacion: 'requiere modificación',
  incompatible: 'incompatible',
  desconocido: 'no lo sabemos',
};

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
      return {
        tipo,
        resumen: `El configurador está listo · plataforma ${limpiar(d['platformSlug'], 80) || 'sin indicar'}`,
      };
    case 'build-changed': {
      const recibido = d['verdict'];
      const v =
        typeof recibido === 'string' && Object.hasOwn(NOMBRE_VEREDICTO, recibido) ? (recibido as BuildVerdict) : null;
      const nodos = Array.isArray(d['nodeVerdicts']) ? d['nodeVerdicts'].length : 0;
      if (!v) return null;
      // Sin piezas no hay nada que encajar: nunca se enseña como un acierto, diga lo que diga el mensaje.
      if (v === 'sin_piezas' || nodos === 0)
        return { tipo, resumen: 'El cliente ha elegido su réplica · sin piezas, nada que comprobar' };
      return {
        tipo,
        resumen: `El montaje ha cambiado · ${nodos} ${nodos === 1 ? 'pieza' : 'piezas'} · resultado: ${NOMBRE_VEREDICTO[v]}`,
      };
    }
    case 'go-to-shop':
    case 'add-to-cart':
      return {
        tipo,
        resumen: `El cliente quiere esta pieza: ${limpiar(d['partSlug'], 80)} · tu referencia ${limpiar(d['sku'], 64)}`,
      };
    default:
      return null;
  }
}
