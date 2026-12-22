// Propuesta B: lista guiada por pasos, con una vista previa grande fija a la izquierda.
export function varianteB(u) {
  const { ic, ESCENARIOS, P, RANURAS, CANDIDATAS_OPTICA, shell, banda, hoja, tarjetaCand, accionesCand, barraDatos, vistas, deshacerRehacer, compartir, boton, esc, replica, VEREDICTOS, compat, coma, estadoRanura, marcadorT0, cabeceraReplica } = u;

  const ESTADO_TXT = { vacia: 'Vacía', ocupada: 'Montada', serie: 'De serie', aviso: 'Con adaptador', duda: 'Sin datos', bloqueada: 'Bloqueada' };
  const ICO = { vacia: '', ocupada: ic.check, serie: '', aviso: ic.adaptador, duda: ic.desconocido, bloqueada: ic.candado };

  const pasos = `<ol class="pasos" aria-label="Pasos del montaje">
    <li class="paso paso--hecho"><span class="paso__n">${ic.check}</span><span class="paso__t"><b>Plataforma</b><small>M4 / AR</small></span></li>
    <li class="paso paso--hecho"><span class="paso__n">${ic.check}</span><span class="paso__t"><b>Réplica</b><small>${esc(replica.marca)} ${esc(replica.modelo.replace(' Black', ''))}</small></span></li>
    <li class="paso paso--actual" aria-current="step"><span class="paso__n">3</span><span class="paso__t"><b>Piezas</b><small>Elige cada ranura</small></span></li>
    <li class="paso"><span class="paso__n">4</span><span class="paso__t"><b>Revisar</b><small>Qué encaja y por qué</small></span></li>
    <li class="paso"><span class="paso__n">5</span><span class="paso__t"><b>Compartir</b><small>Enlace o código</small></span></li>
  </ol>`;

  const fila = (id) => {
    const p = P[id];
    const l = p.largo ? `Largo ${coma(p.largo.mm)} mm` : 'Largo sin dato';
    return `<li class="opc"><span class="opc__radio" aria-hidden="true"></span><span class="opc__t"><b>${esc(p.marca)} ${esc(p.corto)}</b><small>${l}</small></span>${compat(id, { compacta: true })}<button type="button" class="t6-boton t6-boton--acero t6-boton--pequeno">Probar</button></li>`;
  };

  const acordeon = (e) => {
    const sel = e.cand;
    const montada = Object.values(e.montadas).includes(sel);
    const acc = accionesCand(sel, { montada });
    const otras = CANDIDATAS_OPTICA.filter((id) => id !== sel);
    return RANURAS.map((r, i) => {
      const est = estadoRanura(e, r.k);
      const id = e.montadas[r.k] ?? (e.vista && e.vista.ranura === r.k ? e.vista.pieza : null);
      const detalle = id ? `${esc(P[id].marca)} ${esc(P[id].corto)}` : esc(r.det);
      const cab = `<span class="acc__n">${i + 1}</span><span class="acc__t"><b>${r.n}</b><small>${detalle}</small></span><span class="acc__e acc__e--${est}">${ICO[est]}${ESTADO_TXT[est]}</span>`;
      if (r.k !== e.sel) return `<li class="acc"><button type="button" class="acc__cab" aria-expanded="false">${cab}</button></li>`;
      return `<li class="acc acc--abierta"><button type="button" class="acc__cab" aria-expanded="true">${cab}</button>
      <div class="acc__cuerpo">
        <p class="acc__ayuda">7 ópticas para un raíl Picatinny. Ordenadas: primero las que encajan.</p>
        <div class="elegida">
          <div class="cand__cab">${marcadorT0(P[sel])}<div><p class="cand__marca">${esc(P[sel].marca)}</p><h3 class="cand__nombre">${esc(P[sel].corto)}</h3><p class="cand__datos">${P[sel].largo ? `Largo ${coma(P[sel].largo.mm)} mm` : 'Largo sin dato'} · ficha ${esc(P[sel].marca)}</p></div></div>
          ${compat(sel)}
          ${acc.cuerpo}
          <div class="elegida__acc">${acc.pie}</div>
        </div>
        <p class="rotulo">Otras opciones (${otras.length})</p>
        <ul class="opcs">${otras.map(fila).join('')}</ul>
      </div></li>`;
    }).join('');
  };

  const resumen = (e) => {
    const filas = Object.entries(e.montadas).map(([k, id]) => `<li><span class="res__r">${RANURAS.find((r) => r.k === k).n}</span><span class="res__p">${esc(P[id].marca)} ${esc(P[id].corto)}</span>${compat(id, { compacta: true })}</li>`);
    if (e.vista) filas.push(`<li class="res--prueba"><span class="res__r">Óptica</span><span class="res__p">${esc(P[e.vista.pieza].marca)} ${esc(P[e.vista.pieza].corto)} · en prueba</span>${compat(e.vista.pieza, { compacta: true })}</li>`);
    return `<div class="resumen"><p class="rotulo">Tu montaje ahora</p><ul>${filas.join('')}</ul></div>`;
  };

  const pagina = (e, titulo) => {
    const nM = Object.keys(e.montadas).length;
    const pendiente = e !== ESCENARIOS.principal;
    const cuerpo = `${banda}
<div class="banco b">
  <header class="barra">${cabeceraReplica()}<div class="fila">${deshacerRehacer}${compartir}</div></header>
  ${pasos}
  <div class="cuerpo">
    <main class="vista">
      <h1 class="t6-sr">${esc(titulo)}</h1>
      <div class="vista__cab">${vistas(e)}<p class="rotulo">Vista previa · se actualiza al probar una pieza</p></div>
      ${hoja(e, 'numeros')}
      ${resumen(e)}
      ${barraDatos(e, { nota: false })}
    </main>
    <section class="panel" aria-labelledby="t-paso">
      <div class="panel__cab"><p class="rotulo">Paso 3 de 5</p><h2 id="t-paso">Monta las piezas</h2><p>Elige una ranura, prueba piezas y te decimos si encajan y por qué. Los números son los del plano.</p></div>
      <ol class="accs">${acordeon(e)}</ol>
    </section>
  </div>
  <footer class="nav">
    ${boton('Atrás: réplica', 'acero', ic.atras)}
    <span class="nav__estado">${nM} ${nM === 1 ? 'pieza montada' : 'piezas montadas'}${pendiente ? ' · 1 decisión pendiente' : ' · todo encaja'}</span>
    ${boton('Siguiente: revisar tu montaje', pendiente ? 'acero' : 'laton', ic.flecha)}
  </footer>
</div>`;
    return shell({ titulo, css: 'b.css', cuerpo });
  };

  const embed = () => {
    const e = ESCENARIOS['no-encaja'];
    const cuerpo = `<div class="banco b banco--embed">
  <header class="barra"><div class="migas"><strong>${esc(replica.marca)} ${esc(replica.modelo)}</strong><span class="t6-chip">${replica.mecanismo}</span></div><div class="fila">${deshacerRehacer}${compartir}</div></header>
  ${pasos}
  <div class="cuerpo">
    <main class="vista"><h1 class="t6-sr">Banco</h1><div class="vista__cab">${vistas(e)}</div>${hoja(e, 'numeros')}</main>
    <section class="panel"><div class="panel__cab"><p class="rotulo">Paso 3 de 5</p><h2>Monta las piezas</h2></div><ol class="accs">${acordeon(e)}</ol></section>
  </div>
  <footer class="nav">${boton('Atrás', 'acero', ic.atras)}<span class="nav__estado">1 pieza montada · 1 decisión pendiente</span>${boton('Siguiente: revisar', 'acero', ic.flecha)}</footer>
</div>`;
    return shell({ titulo: 'Banco incrustado (B)', css: 'b.css', cuerpo, tema: '<link rel="stylesheet" href="../_comun/tema-socio.css">', bodyClass: 'embed' });
  };

  return {
    index: pagina(ESCENARIOS.principal, 'El Banco · propuesta B · montaje a medias'),
    'no-encaja': pagina(ESCENARIOS['no-encaja'], 'El Banco · propuesta B · veredicto con adaptador'),
    'no-se': pagina(ESCENARIOS['no-se'], 'El Banco · propuesta B · veredicto «no sé»'),
    embed: embed(),
  };
}
