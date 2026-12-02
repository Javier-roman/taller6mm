// Estilos de la hoja de módulo (su CSS y el resto del sistema de diseño), cargados a demanda con <link>. Como import de CSS
// normal, Astro los subiría al <head> de la portada aunque la hoja sea perezosa; con `?url` solo son una ruta y se piden
// al abrir o precargar la hoja (auditoría de rendimiento S3). `style-src 'self'` los admite: son archivos del sitio.
import estilosUrl from './estilos-hoja.css?url';

let pendiente: Promise<void> | null = null;

function enlace(href: string): Promise<void> {
  const existente = document.querySelector<HTMLLinkElement>(`link[rel="stylesheet"][href="${href}"]`);
  if (existente) return Promise.resolve();
  return new Promise<void>((resolver) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    // Si falla, la hoja se abre igual (sin estilos es fea, no inaccesible): nunca se bloquea.
    link.onload = () => resolver();
    link.onerror = () => resolver();
    document.head.appendChild(link);
  });
}

/** Pide (una vez) las hojas de estilo; resuelve cuando están aplicadas. */
export function cargarEstilosHoja(): Promise<void> {
  pendiente ??= enlace(estilosUrl);
  return pendiente;
}
