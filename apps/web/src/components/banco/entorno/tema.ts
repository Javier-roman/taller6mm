// Tema del socio dentro del entorno: la escena es la misma para todos (es un sitio, no un panel), pero el acento de la tienda
// sí entra en ella (ranura elegida, acción principal y foco). Un acento pensado para fondo blanco puede no verse sobre el
// tapete: se aclara lo justo hasta cumplir el contraste, en vez de confiar en que el socio lo haya comprobado.
import { contrastRatio, type PartnerTheme } from '@taller6mm/compat';
import { colors } from '@taller6mm/ui/tokens';

const mezcla = (hex: string, t: number) =>
  `#${[1, 3, 5]
    .map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16);
      return Math.round(c + (255 - c) * t)
        .toString(16)
        .padStart(2, '0');
    })
    .join('')}`;

/** El acento, aclarado hacia el blanco hasta llegar a `minimo` de contraste sobre `fondo` (ambos `#rrggbb`). */
export function acentoLegible(acento: string, fondo: string, minimo = 4.5): string {
  for (let t = 0; t < 1; t += 0.05) {
    const c = mezcla(acento, t);
    if (contrastRatio(c, fondo) >= minimo) return c;
  }
  return '#ffffff';
}

/** Negro o blanco: el que más contraste da encima de `fondo`. */
export const textoSobre = (fondo: string, oscuro: string, claro: string): string =>
  contrastRatio(oscuro, fondo) >= contrastRatio(claro, fondo) ? oscuro : claro;

/** Aplica el tema del socio al entorno: acento (legible sobre el tapete) y botón principal con sus propios colores. */
export function aplicarTema(raiz: HTMLElement, tema: PartnerTheme): void {
  const pon = (k: string, v: string | undefined) => {
    if (v) raiz.style.setProperty(k, v);
    else raiz.style.removeProperty(k);
  };
  const { accent } = tema;
  pon('--bt-acento', accent && acentoLegible(accent, colors.grafito));
  pon('--bt-accion', accent);
  // El texto del botón que manda el socio solo se usa si se lee sobre su acento.
  const suyo = tema.accentText;
  const propio = accent && textoSobre(accent, colors['negro-pavonado'], colors.hueso);
  pon('--bt-sobre-accion', accent && suyo && contrastRatio(suyo, accent) >= 4.5 ? suyo : propio);
}
