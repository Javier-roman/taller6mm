// Escenario del visor de réplicas (decisión de arte de Javi pendiente): el mismo fondo para el 3D y para las vistas 2D.
//  - `penumbra` (por defecto, como La Armería): fondo oscuro con un foco suave detrás, luz de recorte y sombra de contacto.
//  - `plano`: plano de cotas sobre papel con retícula, sin valores (ADR-0011: nada de medidas sin fuente).
// Se cambia en este único sitio; los estilos de los dos están en `escenario.css`.
export type Escenario = 'plano' | 'penumbra';

export const ESCENARIO: Escenario = 'penumbra';
