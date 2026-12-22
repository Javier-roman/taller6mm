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
let ultimo = '';

for (const tipo of TIPOS) {
  host.addEventListener(`taller6mm:${tipo}`, (ev) => {
    const detalle = (ev as CustomEvent<unknown>).detail;
    const linea = resumirEvento(tipo, detalle);
    if (!linea) return;
    // El configurador puede avisar dos veces seguidas por el mismo cambio: se muestra una.
    if (linea.resumen === ultimo && tipo !== 'ready') return;
    ultimo = linea.resumen;
    // Si el configurador se recarga (p. ej. al cambiar de idioma), recupera el tema que tenía la tienda.
    if (tipo === 'ready' && pagina.dataset['tema'] === 'oscuro') apiDe(host)?.setTheme(TEMAS_SOCIO.oscuro);
    total += 1;
    const li = document.createElement('li');
    const hora = document.createElement('time');
    hora.textContent = new Date().toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const texto = document.createElement('span');
    texto.textContent = linea.resumen;
    const etiqueta = document.createElement('code');
    etiqueta.textContent = linea.tipo;
    for (const nodo of [hora, texto, etiqueta]) li.appendChild(nodo);
    lista.insertBefore(li, lista.firstChild);
    while (lista.children.length > MAX_LINEAS) lista.lastElementChild?.remove();
    estado.textContent = `${total} ${total === 1 ? 'aviso recibido' : 'avisos recibidos'}, el más reciente arriba.`;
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
  pagina.dataset['tema'] = oscuro ? 'oscuro' : 'claro';
  apiDe(host)?.setTheme(oscuro ? TEMAS_SOCIO.oscuro : TEMAS_SOCIO.claro);
});

const botonCopiar = $<HTMLButtonElement>('dev-copiar');
botonCopiar.addEventListener('click', () => {
  const texto = $('dev-fragmento').textContent ?? '';
  navigator.clipboard
    .writeText(texto)
    .then(() => {
      botonCopiar.textContent = 'Copiado';
    })
    .catch(() => {
      botonCopiar.textContent = 'No se pudo copiar';
    });
  setTimeout(() => {
    botonCopiar.textContent = 'Copiar el fragmento';
  }, 2000);
});

// La tienda es ficticia: el botón de la cesta lo dice en vez de parecer roto.
const botonCesta = $<HTMLButtonElement>('tienda-cesta');
botonCesta.addEventListener('click', () => {
  $('tienda-cesta-aviso').textContent = 'Demostración: esta tienda no tiene cesta ni vende nada.';
});
