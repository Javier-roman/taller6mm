// Iconos de línea propios (24 × 24, trazo actual). Se crean con `createElementNS`: nunca se inyecta HTML.
const NS = 'http://www.w3.org/2000/svg';
const TRAZOS: Readonly<Record<string, string>> = {
  ok: 'M5 12.5l4.5 4.5L19 7.5',
  aviso: 'M12 4v10M12 18.6v.6',
  error: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  desconocido: 'M8.6 9a3.5 3.5 0 1 1 5 3.2c-1.1.6-1.6 1.2-1.6 2.6M12 18.6v.6',
  deshacer: 'M9 6L4.5 10.5 9 15M5 10.5h9a5 5 0 0 1 0 10h-3',
  rehacer: 'M15 6l4.5 4.5L15 15M19 10.5h-9a5 5 0 0 0 0 10h3',
  luz: 'M6 20h9M10 20v-5l5.5-7.5M12.5 5.5l6 4.5M19.5 12.5v2M22 9.5h.8M16.5 13v1.5',
  volumen: 'M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7zM12 12l7.5-4.3M12 12v8.5M12 12L4.5 7.7',
  replica: 'M4 8.500h13M13.500 5l3.500 3.500-3.500 3.500M20 15.500H7M10.500 12L7 15.500l3.500 3.500',
  lista: 'M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.8M4.5 12h.8M4.5 17.5h.8',
  enlace: 'M10 14l4-4M8.5 11l-3 3a3.5 3.5 0 0 0 5 5l3-3M15.500 13l3-3a3.500 3.500 0 0 0-5-5l-3 3',
};

export function icono(nombre: string): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `bt-icono bt-icono-${nombre}`);
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', TRAZOS[nombre] ?? '');
  svg.appendChild(p);
  return svg;
}
