// Escenario del visor de réplicas: el mismo fondo para el 3D y para las vistas 2D.
// Decisión de Javi (12-12-2026): se mantienen los dos en el código, pero al usuario solo se le muestra `penumbra`.
// El fondo claro (`plano`) deja ver los fallos del modelo y la textura; se reserva para depurar internamente.
//  - `penumbra` (el único visible, como La Armería): fondo oscuro con un foco suave detrás, luz de recorte y sombra de contacto.
//  - `plano`: plano de cotas sobre papel con retícula, sin valores (ADR-0011: nada de medidas sin fuente).
// Se cambia en este único sitio (sin selector para el usuario); los estilos de los dos están en `escenario.css`.
export type Escenario = 'plano' | 'penumbra';

export const ESCENARIO: Escenario = 'penumbra';
