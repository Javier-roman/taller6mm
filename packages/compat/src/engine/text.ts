// Texto de los motivos: lenguaje claro, sin ids ni jerga (docs/02 §7.5), y siempre texto plano. Los nombres salen del
// catálogo; aquí se limpian para que el motivo cumpla el mismo contrato que `build-changed` (sin `<`, `>` ni controles).

const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

/** Quita `<`, `>` y caracteres de control y colapsa espacios. No interpreta nada: solo filtra caracteres. */
export function clean(text: string): string {
  let out = '';
  let lastSpace = false;
  for (const ch of text) {
    if (ch === '<' || ch === '>') continue;
    if (/\s/u.test(ch)) {
      if (!lastSpace && out !== '') out += ' ';
      lastSpace = true;
    } else if (INVISIBLE.test(ch)) {
    } else {
      out += ch;
      lastSpace = false;
    }
  }
  return out.trim();
}

/** Tope del motivo (el mismo que admite `build-changed`). */
export const MAX_REASON = 300;
export function limit(text: string, max = MAX_REASON): string {
  const chars = [...clean(text)];
  if (chars.length === 0) return 'Sin explicación disponible.';
  if (chars.length <= max) return chars.join('');
  // Se corta entre palabras, salvo que la última no quepa ni de lejos.
  const corte = chars.slice(0, max - 1).join('');
  const espacio = corte.lastIndexOf(' ');
  return `${espacio > max / 2 ? corte.slice(0, espacio) : corte}…`;
}

/** Nombre de una ranura para una frase («el raíl superior»). Las claves de docs/03 §3.1; el resto, genérico. */
const SLOT_LABELS: Readonly<Record<string, string>> = {
  muzzle: 'la boca del cañón',
  handguard: 'el guardamanos',
  'rail.top': 'el raíl superior',
  'rail.side.l': 'el raíl lateral izquierdo',
  'rail.side.r': 'el raíl lateral derecho',
  'rail.bottom': 'el raíl inferior',
  optic: 'la óptica',
  magnifier: 'el magnificador',
  'backup_sight.front': 'la mira mecánica delantera',
  'backup_sight.rear': 'la mira mecánica trasera',
  light: 'la linterna',
  laser: 'el láser',
  foregrip: 'la empuñadura delantera',
  bipod: 'el bípode',
  grip: 'el pistolete',
  stock: 'la culata',
  buffer_tube: 'el tubo de culata',
  magazine: 'el cargador',
  battery: 'la batería',
  'sling.front': 'la anilla delantera de correa',
  'sling.rear': 'la anilla trasera de correa',
  charging_handle: 'la palanca de montar',
  trigger_guard: 'el guardamanos del gatillo',
  selector: 'el selector',
};

export function slotLabel(slotKey: string): string {
  // `hasOwn`: la clave puede venir de un enlace ajeno y `constructor` cumple el contrato de ranura.
  if (Object.hasOwn(SLOT_LABELS, slotKey)) return SLOT_LABELS[slotKey] as string;
  if (slotKey === 'rail' || slotKey.startsWith('rail.')) return 'un raíl';
  return 'esa posición';
}

/** `slotClass` de un montaje (`rail`) frente a la clave de la ranura (`rail.top`): igualdad o prefijo con punto. */
export function classMatches(slotClass: string, slotKey: string): boolean {
  return slotKey === slotClass || slotKey.startsWith(`${slotClass}.`);
}
export const isRailKey = (slotKey: string): boolean => classMatches('rail', slotKey);
