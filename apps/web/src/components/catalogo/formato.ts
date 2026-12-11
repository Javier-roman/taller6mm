// Formato de las fichas (es-ES). Las fechas del catálogo son días ISO en UTC.
import type { Confidence } from '@taller6mm/domain';

export const CONFIANZA: Readonly<Record<Confidence, string>> = { high: 'Alta', medium: 'Media', low: 'Baja' };

const dia = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** «15 nov 2026» desde `2026-11-15`; `null` si no es una fecha válida. */
export function fechaCorta(iso: string): string | null {
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(t) ? null : dia.format(new Date(t));
}

/** Nombre corto de una fuente: su dominio sin «www.». Solo URLs https. */
export function nombreDeFuente(url: string): string {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' ? u.hostname.replace(/^www\./, '') : 'fuente';
  } catch {
    return 'fuente';
  }
}
