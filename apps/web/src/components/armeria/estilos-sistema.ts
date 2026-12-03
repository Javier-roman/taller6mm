// Resto del sistema de diseño (placas, controles y datos) para la hoja de módulo. La hoja global solo lleva el núcleo
// (auditoría de rendimiento S3) y la hoja lo necesita al abrirse. Como import de CSS normal, Astro lo subiría al <head>
// de la portada aunque la hoja sea perezosa; con `?url` es solo una ruta y se pide con un <link> al cargar la hoja.
// `style-src 'self'` lo admite: es un archivo del sitio.
import sistemaUrl from './hoja-sistema.css?url';

let pendiente: Promise<void> | null = null;

/** Pide (una vez) la hoja de estilos del sistema; resuelve cuando está aplicada o si falla (nunca bloquea la hoja). */
export function cargarEstilosSistema(): Promise<void> {
  pendiente ??= new Promise<void>((resolver) => {
    if (document.querySelector(`link[rel="stylesheet"][href="${sistemaUrl}"]`)) return resolver();
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = sistemaUrl;
    link.onload = () => resolver();
    link.onerror = () => resolver();
    document.head.appendChild(link);
  });
  return pendiente;
}
