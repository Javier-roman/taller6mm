// Panel del desarrollador de /demo/socio (B6). Escucha los eventos que el cargador del socio lanza sobre el elemento y los
// pinta. Todo lo que llega es dato NO fiable: solo `textContent`, nunca HTML, y los campos se acotan en `resumirEvento`.
import { resumirEvento, TEMAS_SOCIO } from '../../lib/demo-socio';

const $ = <T = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`falta #${id}`);
  return el as unknown as T;
};

interface ApiBanco {
  setTheme(theme: unknown): void;
  setLocale(lang: 'es' | 'en'): void;
}
// El cargador deja su API en el elemento; no hay tipos globales (es un script de socio sin build).
const apiDe = (el: HTMLElement): ApiBanco | undefined =>
  (el as unknown as { taller6mmBanco?: ApiBanco }).taller6mmBanco;

const MAX_LINEAS = 30;
const MAX_JSON = 4000;
const TIPOS = ['ready', 'build-changed', 'go-to-shop', 'add-to-cart'] as const;

const host = $('demo-banco');
const pagina = $('demo-pagina');
const lista = $('dev-eventos');
const estado = $('dev-estado');
const crudo = $('dev-json');
let total = 0;

for (const tipo of TIPOS) {
  host.addEventListener(`taller6mm:${tipo}`, (ev) => {
    const detalle = (ev as CustomEvent<unknown>).detail;
    const linea = resumirEvento(tipo, detalle);
    if (!linea) return;
    // Si el configurador se recarga (p. ej. al cambiar de idioma), recupera el tema que tenía la tienda.
    if (tipo === 'ready' && pagina.dataset['tema'] === 'oscuro') apiDe(host)?.setTheme(TEMAS_SOCIO.oscuro);
    total += 1;
    const li = document.createElement('li');
    const hora = document.createElement('time');
    hora.textContent = new Date().toLocaleTimeString('es-ES', { hour12: false });
    const etiqueta = document.createElement('code');
    etiqueta.textContent = linea.tipo;
    const texto = document.createElement('span');
    texto.textContent = linea.resumen;
    for (const nodo of [hora, etiqueta, texto]) li.appendChild(nodo);
    lista.insertBefore(li, lista.firstChild);
    while (lista.children.length > MAX_LINEAS) lista.lastElementChild?.remove();
    estado.textContent = `${total} ${total === 1 ? 'evento recibido' : 'eventos recibidos'}.`;
    // JSON acotado: solo el tipo y el resumen ya saneados, no el mensaje entero (no se vuelca nada sin validar).
    crudo.textContent = JSON.stringify(
      { origen: 'taller6mm-banco', v: 1, type: linea.tipo, resumen: linea.resumen },
      null,
      2,
    ).slice(0, MAX_JSON);
  });
}

const botonTema = $<HTMLButtonElement>('dev-tema');
botonTema.addEventListener('click', () => {
  const oscuro = botonTema.getAttribute('aria-pressed') !== 'true';
  botonTema.setAttribute('aria-pressed', String(oscuro));
  botonTema.textContent = oscuro ? 'Tema claro de la tienda' : 'Tema oscuro de la tienda';
  pagina.dataset['tema'] = oscuro ? 'oscuro' : 'claro';
  apiDe(host)?.setTheme(oscuro ? TEMAS_SOCIO.oscuro : TEMAS_SOCIO.claro);
});

const botonIdioma = $<HTMLButtonElement>('dev-idioma');
botonIdioma.addEventListener('click', () => {
  const aEn = botonIdioma.dataset['lang'] === 'es';
  botonIdioma.dataset['lang'] = aEn ? 'en' : 'es';
  botonIdioma.setAttribute('aria-pressed', String(aEn));
  botonIdioma.textContent = aEn ? 'Idioma: inglés' : 'Idioma: español';
  apiDe(host)?.setLocale(aEn ? 'en' : 'es');
  estado.textContent = 'Idioma cambiado: el configurador se recarga.';
});
