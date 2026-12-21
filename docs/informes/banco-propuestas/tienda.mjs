// Tienda simulada (neutra, sin logos ni marca real) que incrusta el Banco en un iframe.
const ACENTO = { laton: '#5FC4B8', claro: '#86D6CC' };

export const TEMA_SOCIO = `<style id="tema-socio">
/* Tema del socio: lista blanca de variables (ADR-0015). Estos dos acentos están aprobados por contraste:
   texto oscuro sobre acento 9,0:1 y acento sobre lámina 7,9:1 (6,5:1 sobre panel elevado) (mínimo AA 4,5:1). */
:root {
  --laton: ${ACENTO.laton};
  --laton-claro: ${ACENTO.claro};
}
</style>`;

const ALTO = { a: 800, b: 860, c: 780 };
export function tiendaHtml(u, id) {
  const { esc } = u;
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Tienda de ejemplo · Configura tu réplica</title>
<link rel="stylesheet" href="../_comun/tienda.css">
</head>
<body>
<div class="aviso-demo">Página de tienda ficticia y neutra, solo para ver cómo se incrusta el Banco. Datos de ejemplo.</div>
<header class="t-cab">
  <span class="t-logo" aria-label="Logo de la tienda (marcador)">Logo de la tienda</span>
  <nav aria-label="Principal de la tienda"><a href="#">Réplicas</a><a href="#">Accesorios</a><a href="#" aria-current="page">Configurador</a><a href="#">Ofertas</a><a href="#">Contacto</a></nav>
  <span class="t-cesta">Cesta (0)</span>
</header>
<main class="t-main">
  <nav class="t-migas" aria-label="Migas"><a href="#">Inicio</a> › <a href="#">Réplicas</a> › Configura tu réplica</nav>
  <div class="t-grid">
    <aside class="t-lateral">
      <h2>Configura tu réplica</h2>
      <p>Elige tu réplica, monta las piezas y comprueba qué encaja antes de comprar.</p>
      <ul><li>Dentro de la web de la tienda</li><li>Hereda los colores de la tienda</li><li>Sin cookies ni rastreadores</li></ul>
      <p class="t-nota">Tema del socio: acento <code>${ACENTO.laton}</code>. Texto oscuro sobre acento: <strong>9,0:1</strong>; acento sobre la lámina del Banco: <strong>7,9:1</strong> (AA ≥ 4,5:1).</p>
    </aside>
    <section aria-label="Configurador incrustado">
      <iframe class="t-iframe" title="Configurador del Banco (Taller6mm)" src="embed.html" style="height:${ALTO[id]}px" loading="lazy" sandbox="allow-scripts allow-same-origin allow-popups"></iframe>
      <p class="t-pie-iframe">${esc('iframe de 940 px de ancho; su altura la ajusta el mensaje «resize» del Banco. Los botones de compra los pone la tienda con su SKU: aquí aún no hay ninguno.')}</p>
    </section>
  </div>
</main>
</body>
</html>
`;
}
