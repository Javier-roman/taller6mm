// Propuesta A: banco de trabajo central, lista de ranuras a la izquierda y cajón de piezas a la derecha.
export function varianteA(u) {
  const { ic, ESCENARIOS, P, RANURAS, CANDIDATAS_OPTICA, shell, banda, hoja, listaRanuras, tarjetaCand, accionesCand, barraDatos, vistas, cabeceraReplica, deshacerRehacer, compartir, insigniaT0, boton, esc, replica, VEREDICTOS } = u;

  const cajon = (e, { compacto = false } = {}) => {
    const sel = e.cand;
    const montada = Object.values(e.montadas).includes(sel);
    const acc = accionesCand(sel, { montada });
    const otras = CANDIDATAS_OPTICA.filter((id) => id !== sel);
    const n = (v) => CANDIDATAS_OPTICA.filter((id) => VEREDICTOS[id].v === v).length;
    return `<aside class="cajon" aria-label="Cajón de piezas: óptica">
  <div class="cajon__cab">
    <p class="rotulo">Cajón · ranura</p>
    <h2>Óptica <span class="mono cajon__n">${CANDIDATAS_OPTICA.length} opciones</span></h2>
    <div class="filtros" role="group" aria-label="Filtrar por veredicto">
      <button type="button" aria-pressed="false">${ic.check} Encajan <span class="n">${n('compatible')}</span></button>
      <button type="button" aria-pressed="false">${ic.adaptador} Con adaptador <span class="n">${n('adaptador')}</span></button>
      <button type="button" aria-pressed="false">${ic.desconocido} Sin datos <span class="n">${n('desconocido')}</span></button>
    </div>
  </div>
  <div class="cajon__cuerpo">
    <p class="rotulo">${montada ? 'Montada ahora' : 'Vista previa en tu plano'}</p>
    <ul class="cands">${tarjetaCand(sel, { abierta: true, acciones: acc.cuerpo })}</ul>
    <p class="rotulo">Otras opciones (${otras.length})</p>
    <ul class="cands">${otras.map((id) => tarjetaCand(id)).join('')}</ul>
  </div>
  <div class="cajon__pie">${e === ESCENARIOS.principal ? boton('Siguiente ranura: Aumento', 'laton', ic.flecha) : ''}${acc.pie}</div>
</aside>`;
  };

  const pagina = (e, titulo) => {
    const cuerpo = `${banda}
<div class="banco a">
  <header class="barra">
    ${cabeceraReplica()}
    <div class="fila barra__acc">${deshacerRehacer}${compartir}</div>
  </header>
  <div class="cuerpo">
    <nav class="col-ranuras" aria-label="Ranuras de la réplica">
      <p class="rotulo">Ranuras · ${Object.keys(e.montadas).length} de ${RANURAS.length} con pieza</p>
      ${listaRanuras(e)}
      <p class="atajos"><span><span class="kbd">↑</span> <span class="kbd">↓</span> cambiar de ranura</span><span><span class="kbd">Intro</span> abrir el cajón</span><span><span class="kbd">L</span> ver como lista</span></p>
    </nav>
    <main class="mesa">
      <div class="mesa__cab"><h1 class="t6-sr">${esc(titulo)}</h1><div class="fila">${vistas(e)}</div></div>
      <div class="mesa__lamina">${hoja(e, 'etiquetas')}</div>
    </main>
    ${cajon(e)}
  </div>
  <footer class="pie-datos">${barraDatos(e)}<span class="rotulo">Sin precios ni stock en esta versión</span></footer>
</div>`;
    return shell({ titulo, css: 'a.css', cuerpo });
  };

  const embed = () => {
    const e = ESCENARIOS['no-encaja'];
    const cuerpo = `<div class="banco a banco--embed">
  <header class="barra">
    <div class="migas"><strong>${esc(replica.marca)} ${esc(replica.modelo)}</strong><span class="t6-chip">${replica.mecanismo}</span></div>
    <div class="fila barra__acc">${deshacerRehacer}${compartir}</div>
  </header>
  <div class="cuerpo">
    <nav class="col-ranuras" aria-label="Ranuras de la réplica">${listaRanuras(e, { corta: true })}</nav>
    <main class="mesa"><div class="mesa__cab"><h1 class="t6-sr">Banco</h1><div class="fila">${vistas(e)}</div></div><div class="mesa__lamina">${hoja(e, 'etiquetas')}</div></main>
    ${cajon(e)}
  </div>
  <footer class="pie-datos">${barraDatos(e, { nota: false })}</footer>
</div>`;
    return shell({ titulo: 'Banco incrustado (A)', css: 'a.css', cuerpo, tema: '<link rel="stylesheet" href="../_comun/tema-socio.css">', bodyClass: 'embed' });
  };

  return {
    index: pagina(ESCENARIOS.principal, 'El Banco · propuesta A · montaje a medias'),
    'no-encaja': pagina(ESCENARIOS['no-encaja'], 'El Banco · propuesta A · veredicto con adaptador'),
    'no-se': pagina(ESCENARIOS['no-se'], 'El Banco · propuesta A · veredicto «no sé»'),
    embed: embed(),
  };
}
