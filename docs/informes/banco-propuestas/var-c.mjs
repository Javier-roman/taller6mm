// Propuesta C: lienzo a pantalla completa con paneles flotantes (ranuras, veredicto anclado al nodo, estantería de piezas).
export function varianteC(u) {
  const { ic, ESCENARIOS, P, RANURAS, CANDIDATAS_OPTICA, shell, banda, hoja, listaRanuras, accionesCand, barraDatos, vistas, deshacerRehacer, compartir, boton, esc, replica, VEREDICTOS, compat, coma, marcadorT0, insigniaT0, ultimo } = u;

  const estanteria = (e) => {
    const fichas = CANDIDATAS_OPTICA.map((id) => {
      const p = P[id];
      const v = VEREDICTOS[id].v;
      const cur = id === e.cand ? ' aria-current="true"' : '';
      const l = p.largo ? `${coma(p.largo.mm)} mm` : 'sin medida';
      return `<li><button type="button" class="est__ficha"${cur}>${marcadorT0(p)}<span class="est__n"><small>${esc(p.marca)}</small>${esc(p.corto)}</span>${compat(id, { compacta: true })}<span class="est__l mono">${l}</span></button></li>`;
    });
    return `<div class="est__cab"><p class="rotulo">Estantería · Óptica · ${CANDIDATAS_OPTICA.length} opciones</p><div class="filtros" role="group" aria-label="Filtrar por veredicto"><button type="button" aria-pressed="false">${ic.check} Encajan 3</button><button type="button" aria-pressed="false">${ic.adaptador} Con adaptador 1</button><button type="button" aria-pressed="false">${ic.desconocido} Sin datos 3</button></div></div><ul class="est__lista">${fichas.join('')}</ul>`;
  };

  const veredicto = (e) => {
    const sel = e.cand;
    const montada = Object.values(e.montadas).includes(sel);
    const acc = accionesCand(sel, { montada });
    const p = P[sel];
    return `<aside class="flota veredicto" aria-label="Veredicto de la pieza elegida">
    <p class="rotulo">${montada ? 'Montada en la óptica' : 'Vista previa en la óptica'}</p>
    <div class="veredicto__cab"><div><p class="cand__marca">${esc(p.marca)}</p><h2 class="cand__nombre">${esc(p.corto)}</h2><p class="cand__datos">${p.largo ? `Largo ${coma(p.largo.mm)} mm` : 'Largo sin dato'} · ficha ${esc(p.marca)}</p></div></div>
    ${compat(sel)}
    ${acc.cuerpo}
    <div class="veredicto__pie">${e === ESCENARIOS.principal ? boton('Siguiente ranura: Aumento', 'laton', ic.flecha) : ''}${acc.pie}</div>
  </aside>`;
  };

  const GEO = { x: 268, y: 140, w: 760 }; // posición de la lámina en el lienzo (1440 px)
  const lider = (e) => {
    const n = ultimo.nodos[e.sel];
    const k = (GEO.w - 32) / 820;
    const px = GEO.x + 16 + (n.x - 10) * k;
    const py = GEO.y + 16 + (n.y - 4) * k;
    return `<svg class="lider" aria-hidden="true"><path d="M${px + 16} ${py}H1040" /><circle cx="${px}" cy="${py}" r="0" /></svg>`;
  };

  const pagina = (e, titulo) => {
    const lamina = hoja(e, 'pines');
    const cuerpo = `${banda}
<div class="banco c">
  <div class="lienzo">
    <h1 class="t6-sr">${esc(titulo)}</h1>
    <div class="lamina">${lamina}</div>
    ${lider(e)}
    <header class="flota cab"><div class="migas"><a href="#armeria">${ic.atras} La Armería</a><span aria-hidden="true">/</span><strong>${esc(replica.marca)} ${esc(replica.modelo)}</strong><span class="t6-chip">${replica.mecanismo}</span></div></header>
    <div class="flota herr">${vistas(e)}${deshacerRehacer}${compartir}</div>
    <nav class="flota dock" aria-label="Ranuras de la réplica"><p class="rotulo">Ranuras</p>${listaRanuras(e, { corta: true })}</nav>
    ${veredicto(e)}
    <section class="flota estanteria" aria-label="Estantería de piezas">${estanteria(e)}</section>
    <div class="flota datos-flota">${barraDatos(e, { nota: false })}</div>
    <button type="button" class="t6-boton t6-boton--acero ver-lista">${ic.lista} Ver como lista <span class="kbd">L</span></button>
  </div>
</div>`;
    return shell({ titulo, css: 'c.css', cuerpo });
  };

  const embed = () => {
    const e = ESCENARIOS['no-encaja'];
    const cuerpo = `<div class="banco c banco--embed"><div class="lienzo">
    <h1 class="t6-sr">Banco</h1>
    <header class="flota cab"><div class="migas"><strong>${esc(replica.marca)} ${esc(replica.modelo)}</strong><span class="t6-chip">${replica.mecanismo}</span></div><div class="fila">${vistas(e)}${deshacerRehacer}${compartir}</div></header>
    <div class="lamina">${hoja(e, 'pines')}</div>
    <nav class="flota dock" aria-label="Ranuras de la réplica">${listaRanuras(e, { corta: true })}</nav>
    ${veredicto(e)}
    <section class="flota estanteria" aria-label="Estantería de piezas">${estanteria(e)}</section>
  </div></div>`;
    return shell({ titulo: 'Banco incrustado (C)', css: 'c.css', cuerpo, tema: '<link rel="stylesheet" href="../_comun/tema-socio.css">', bodyClass: 'embed' });
  };

  return {
    index: pagina(ESCENARIOS.principal, 'El Banco · propuesta C · montaje a medias'),
    'no-encaja': pagina(ESCENARIOS['no-encaja'], 'El Banco · propuesta C · veredicto con adaptador'),
    'no-se': pagina(ESCENARIOS['no-se'], 'El Banco · propuesta C · veredicto «no sé»'),
    embed: embed(),
  };
}
