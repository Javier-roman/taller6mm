// Tipos de `Astro.locals`: los rellena el middleware de la Trastienda (src/lib/trastienda-glue.ts).
import type { UsuarioSesion } from '@taller6mm/auth';

declare global {
  namespace App {
    interface Locals {
      /** Sesión del personal (solo dentro de /trastienda y solo si hay sesión válida). */
      usuario?: UsuarioSesion;
      /** Caducidad absoluta de la sesión (ISO 8601 UTC). */
      sesionExpiraEn?: string;
      /** Token CSRF para los formularios de la página (ligado a la sesión o a la cookie del formulario de entrada). */
      csrf?: string;
      /** Formulario `urlencoded` de una mutación, ya leído por el middleware con tope de tamaño (las páginas no releen el cuerpo). */
      formulario?: URLSearchParams;
      /** Identificador de la petición en la auditoría. */
      requestId?: string;
    }
  }
}
