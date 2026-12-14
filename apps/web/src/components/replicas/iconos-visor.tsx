// Iconos del visor: trazados de Lucide (https://lucide.dev, licencia ISC), copiados aquí en vez de añadir el paquete: solo se
// usan diez y así no entra una dependencia de cliente nueva (docs/02 §4.6: «Lucide como base»). Decorativos: el nombre lo da
// el aria-label del botón que los lleva.
import type { ReactNode } from 'react';

function Lucide({ children }: { children: ReactNode }) {
  return (
    <svg
      className="t6-icono"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const FlechaIzquierda = () => (
  <Lucide>
    <path d="m12 19-7-7 7-7" />
    <path d="M19 12H5" />
  </Lucide>
);
export const FlechaDerecha = () => (
  <Lucide>
    <path d="M5 12h14" />
    <path d="m12 5 7 7-7 7" />
  </Lucide>
);
export const FlechaArriba = () => (
  <Lucide>
    <path d="m5 12 7-7 7 7" />
    <path d="M12 19V5" />
  </Lucide>
);
export const FlechaAbajo = () => (
  <Lucide>
    <path d="M12 5v14" />
    <path d="m19 12-7 7-7-7" />
  </Lucide>
);
export const Ampliar = () => (
  <Lucide>
    <circle cx="11" cy="11" r="8" />
    <line x1="21" x2="16.65" y1="21" y2="16.65" />
    <line x1="11" x2="11" y1="8" y2="14" />
    <line x1="8" x2="14" y1="11" y2="11" />
  </Lucide>
);
export const Reducir = () => (
  <Lucide>
    <circle cx="11" cy="11" r="8" />
    <line x1="21" x2="16.65" y1="21" y2="16.65" />
    <line x1="8" x2="14" y1="11" y2="11" />
  </Lucide>
);
export const Restablecer = () => (
  <Lucide>
    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
    <path d="M3 3v5h5" />
  </Lucide>
);
export const Cubo = () => (
  <Lucide>
    <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
    <path d="m3.3 7 8.7 5 8.7-5" />
    <path d="M12 22V12" />
  </Lucide>
);
export const Imagen = () => (
  <Lucide>
    <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
    <circle cx="9" cy="9" r="2" />
    <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
  </Lucide>
);
