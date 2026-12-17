# Informe de intuición · Trastienda tras T1-T3a · 17-12-2026

> Autor: `arquitecto-ux` (subagente, Opus). Solo evaluación: no se ha tocado código.
> Recorrido real en local: objetivo Node (`scripts/web-node.mjs build` + `servir`), carpeta de datos temporal con la semilla `is_demo` de la Fase 2 y una cuenta admin **de prueba** creada con `trastienda:crear-admin` (valores aleatorios, ya borrados). MCP de Playwright a 1440 px. Capturas en [`capturas/ux-trastienda/`](capturas/ux-trastienda/).
> No recorrido: sin JavaScript, lector de pantalla real, móvil (aparcado), edición de cotas de plataforma (se asume el mismo formulario), cierre de sesión.

## Resumen

La Trastienda **ya edita**, pero **no lo cuenta**: la portada dice que no se puede hacer nada y no hay ningún punto de partida. Los formularios están bien hechos: resumen de errores con enlaces, el foco va al resumen y los valores se conservan. Lo que falla es lo de alrededor:

- **Orientación:** inicio vacío, migas que pierden el contexto, volver que pierde filtros.
- **Lenguaje:** se cuela la base de datos (`interface:…`, `cota.editar`, `is_demo`, «Clave», «Sujeto», «Baja lógica»).
- **Qué ha pasado tras guardar:** el aviso no dice qué cambió y el historial no enseña el antes y el después.

Hay 4 bloqueantes: uno impide terminar una tarea y tres hacen que el usuario se equivoque.

## Tareas: pasos hoy frente a lo deseable

| # | Tarea (en una frase) | Hoy | Deseable | Notas |
|---|---|---|---|---|
| 1 | Entrar y llegar a una réplica concreta | 2 campos + Enter → «Quién soy» (sin orientación) → 1 clic «Réplicas» → escribir + Enter → 1 clic. **3 clics, 3 escrituras, 1 decisión a ciegas** | 2 clics (buscador en el inicio) | Con teclado: 5 Tab desde el inicio hasta «Réplicas» (pasa antes por «Cerrar sesión»). |
| 2 | Corregir una cota de la rosca de boca 14 mm con su fuente | 1 clic «Interfaces» → buscar «rosca 14» → **0 resultados** → buscar «14» → 1 clic interfaz → 1 clic cota «Paso» → 1 clic «Editar» → cambiar fuente, confianza y **fecha (obligatoria por regla oculta)** → «Guardar». **5 clics, 2 búsquedas, 3 campos** | 3 clics: interfaz → «Editar» en la fila de la cota → Guardar | Una segunda corrección el mismo día es **imposible** (B2). |
| 3 | Marcar una cota «sin dato» con motivo | Ficha de cota → «Marcar sin dato» → motivo → confirmar. **2 clics, 1 campo** | Igual | Con teclado: saltar al contenido, 3 Tab y Enter; luego el foco cae en `body` y no en «Motivo» (hace falta otro Tab). |
| 4 | Crear una interfaz | «Nueva interfaz» → identificador, nombre y tipo → «Crear». **2 clics, 3 campos** | Igual, pero sin escribir el identificador (se deriva del nombre) | Probé un identificador repetido y un estado «Verificada» sin fuente: **2 vueltas de error** antes de crearla. |
| 5a | Dar de baja una interfaz en uso | «Dar de baja» → pantalla de bloqueo → «Volver». **2 clics para descubrir que no se puede** | 0: el motivo ya visible en la ficha | Callejón sin salida: pide «quita primero esas relaciones», pero Relaciones es de solo lectura. |
| 5b | Dar de baja una interfaz sin uso y restaurarla | Baja: 2 clics (con confirmación). Restaurar: 2 clics (con otra confirmación) | 1 clic cada una + «Deshacer» en el aviso | Las dos acciones son reversibles y aun así piden confirmación (va contra §7.6). |
| 6a | Entender un error de validación | Resumen con enlaces a cada campo, error junto al campo, valores conservados y foco en el resumen | — | **Bien resuelto.** Es el patrón que hay que copiar. |
| 6b | Entender un conflicto de edición | Aviso claro («Otra persona ha cambiado este registro»). Sin embargo, «Guardar» sigue activo y **vuelve a fallar** (409 en bucle), y «Recargar» descarta lo escrito | Ver qué cambió la otra persona junto a mi cambio y reaplicarlo con 1 clic | |
| 7 | Saber qué cambió y dónde está el historial | Aviso «Cota guardada.» (sin detalle). Historial al final de la ficha con `cota.editar`, hora UTC y **sin antes ni después** | Aviso con el resumen del cambio; historial legible con antes → después | En una interfaz larga, el historial queda a ~4.800 px. |
| 8 | Volver al listado con filtros y página | La miga y «Interfaces» llevan a la página 1 sin filtros. Solo funciona «Atrás» del navegador, y tras editar hacen falta 3 o más | 1 clic: «← Volver a la lista (filtros conservados)» | |

## Hallazgos

### Bloqueantes (el usuario se pierde o se equivoca)

**B1. El inicio dice que la Trastienda no sirve para nada** ([02-inicio](capturas/ux-trastienda/02-inicio.png))
- **Dónde:** `/trastienda`, «Quién soy».
- **Qué pasa:** el único texto de orientación dice «Aquí llegarán las listas y la edición del catálogo. Por ahora la Trastienda solo comprueba quién entra y deja constancia de cada acceso.» Desde T2-T3a ya es falso. La pantalla no tiene acción principal y está dedicada a la sesión, no a la tarea.
- **Por qué confunde:** quien llega por primera vez cree que no puede editar y no sabe por dónde empezar (§7.1, §7.4).
- **Arreglo:**
  - Título «Trastienda». Debajo, un buscador global: «Busca una réplica, pieza, interfaz o cota».
  - Tres accesos con su frase:
    - «Corregir una medida» → Cotas, con un filtro previo «Sin dato» que muestra el número de pendientes;
    - «Revisar interfaces pendientes de fuente» → Interfaces con «Estado de la fuente: Pendiente»;
    - «Últimos cambios» → los 5 últimos del historial.
  - Pasar «Quién soy» a un menú bajo el correo de la cabecera.
  - Quitar la frase falsa.

**B2. No se puede corregir dos veces una misma cota el mismo día** ([14-regla-fecha-mismo-dia](capturas/ux-trastienda/14-regla-fecha-mismo-dia.png))
- **Dónde:** editar cota, regla de `packages/db/src/trastienda-edicion.ts:508-509`.
- **Qué pasa:** si cambia el valor o la fuente, la fecha de comprobación tiene que cambiar. Si ya se comprobó hoy, la única fecha distinta sería futura, y las fechas futuras están prohibidas. Resultado: «No se ha guardado. Has cambiado la medida o la fuente: actualiza también la fecha de comprobación.» No hay forma de salir.
- **Agravantes:** el aviso no está ligado al campo «Comprobada el» (se emite como error de `estado`), no marca el campo y responde **409 como si fuera un conflicto**.
- **Arreglo:**
  - Exigir la fecha nueva solo si `checked_on` es anterior a hoy. Si ya es hoy, aceptar.
  - Mejor aún: al cambiar valor o fuente, poner sola la fecha de hoy y avisar junto al campo: «Hemos puesto la fecha de hoy porque has cambiado la medida. Cámbiala si la comprobaste otro día.» (valor por defecto razonable, §7.8).
  - Devolver 422 con el error en `checked_on`.

**B3. «Nueva cota» desde la lista pide el lenguaje de la base de datos** ([24-nueva-cota](capturas/ux-trastienda/24-nueva-cota.png))
- **Dónde:** `/trastienda/cotas/nueva` sin `?sujeto`.
- **Qué pasa:**
  - «Sujeto» es un campo de texto que pide «Tipo y identificador: interface:picatinny o platform:m4a1».
  - «Clave de la medida» es texto libre con el ejemplo «picatinny.slot_width», cuando las claves reales del catálogo están en español y con espacios («diámetro nominal», «paso», «alto del cuerpo»).
  - La clave no se puede cambiar después.
- **Por qué confunde:** el administrador tiene que saber ids, prefijos en inglés y una convención de claves que el propio ejemplo contradice. Una errata («diametro nominal» sin tilde) crea una cota duplicada para siempre (§7.5, §7.8).
- **Arreglo:**
  - Sujeto: un selector con búsqueda por nombre («Rosca de boca 14 mm antihoraria (CCW) · Interfaz»).
  - Clave: lista de las claves que ya existen para ese tipo de sujeto, más «Otra…» con aviso.
  - Ejemplo coherente: «por ejemplo, diámetro nominal».
  - Aun mejor: quitar «Nueva cota» de la lista y dejar solo «Añadir cota» en la ficha del sujeto (el propio texto de ayuda ya lo recomienda: «Mejor, crea la cota desde la ficha del sujeto»).

**B4. Al editar una cota de réplica, el formulario dice que su sujeto es una plataforma** ([06-cota-replica-editar](capturas/ux-trastienda/06-cota-replica-editar.png))
- **Dónde:** `apps/web/src/pages/trastienda/[entidad]/[id]/[accion].astro:119`, que pinta `subject_type === 'interface' ? 'Interfaz' : 'Plataforma'` y el slug.
- **Qué pasa:** «Sujeto: Plataforma tokyo-marui-sopmod-m4-next-gen» y debajo `replica:tokyo-marui-sopmod-m4-next-gen`. En la ficha de la misma cota sí pone «Réplica».
- **Por qué confunde:** dato falso en el momento de decidir. Hace dudar de qué se está editando.
- **Arreglo:** usar la misma etiqueta y el mismo nombre que la ficha (el mapa de tipos de `trastienda-lectura.ts`): «Sujeto: SOPMOD M4 (Next Generation) · Réplica», con enlace, y sin el id técnico.

### Importantes (se entiende, pero cuesta)

**I1. Volver al listado pierde filtros y página (tarea 8)**
- **Dónde:** miga «Interfaces/Réplicas/Cotas» y enlaces de cada fila.
- **Qué pasa:** se pierden `q`, los filtros y `pagina`. Lo comprobé con «Estado de la fuente: Pendiente», página 2 → ficha → miga: vuelve a página 1 de 5 con 111 resultados.
- **Arreglo:**
  - Pasar el estado de la lista a la ficha (`?desde=<query codificada>`) y a sus formularios.
  - La miga y un enlace «← Volver a la lista» en la ficha usan ese estado.
  - Tras guardar, la ficha lo conserva.

**I2. Tras guardar se cambia de sección y se pierde el sujeto** ([12-cota-guardada](capturas/ux-trastienda/12-cota-guardada.png))
- **Qué pasa:** empiezo en la interfaz «Rosca de boca 14 mm CCW», edito su cota «Paso» y acabo en «Cotas / Cota «paso»», con la pestaña «Cotas» marcada. El título no dice de qué es ese «paso».
- **Arreglo:**
  - Título «Paso · Rosca de boca 14 mm antihoraria (CCW)».
  - Miga «Interfaces / Rosca de boca 14 mm… / Paso» cuando se llega desde el sujeto.
  - Tras guardar, volver a la ficha del sujeto con el aviso y la fila resaltada.

**I3. El aviso no dice qué cambió y el historial no enseña el cambio** ([12](capturas/ux-trastienda/12-cota-guardada.png), [17](capturas/ux-trastienda/17-sin-dato-hecho.png))
- **Qué pasa:**
  - Aviso «Cota guardada.».
  - Historial con tres columnas: «Cuándo (UTC)», «Acción» en código (`cota.editar`, `cota.pendiente`, `interfaz.crear`) y «Quién». La auditoría guarda el antes y el después, pero no se muestran.
  - «Marcar sin dato» promete que «la medida actual queda guardada en el historial», y en el historial no aparece.
- **Arreglo:**
  - Aviso: «Guardado. Confianza: Media → Alta · Comprobada el: 11-11-2026 → 17-12-2026 · Fuentes: +1».
  - Historial con acciones en lenguaje natural («Editó», «Marcó sin dato», «Creó», «Dio de baja», «Restauró») y una fila desplegable con los campos que cambiaron (antes → después).
  - Hora en la zona de Madrid con «(hora peninsular)», o UTC solo en el `title`.

**I4. El historial de una interfaz dice «nadie ha modificado este registro» aunque se hayan cambiado sus cotas**
- **Arreglo:** incluir en el historial del sujeto los cambios de sus cotas («Paso: editó la cota») o cambiar el texto a «Sin cambios en los datos de la interfaz. Los cambios de sus cotas están en cada cota.»

**I5. Conflicto de edición: «Guardar» lleva a un bucle y «Recargar» descarta lo escrito** ([15-conflicto](capturas/ux-trastienda/15-conflicto.png))
- **Arreglo:**
  - En el aviso, una tabla «Campo · Ahora guardado · Tu cambio», solo con los campos que difieren.
  - Botón primario «Aplicar mi cambio sobre la versión actual»: recarga la versión y rellena el formulario con lo mío, todavía sin guardar.
  - Mientras tanto, desactivar «Guardar cambios» o cambiar su texto.
  - Si quien guardó es el mismo usuario (otra pestaña), decirlo: «Guardaste otro cambio en otra pestaña a las 9:56».

**I6. «Dar de baja» se ofrece cuando no se puede y el bloqueo no tiene salida** ([20-baja-bloqueada](capturas/ux-trastienda/20-baja-bloqueada.png))
- **Qué pasa:** el botón aparece en la ficha. Al pulsarlo sale «No se puede dar de baja: está en uso. La usan 95relaciones (…). Quita primero esas relaciones.», pero Relaciones es de solo lectura y el aviso no enlaza a ellas.
- **Arreglo:**
  - En la ficha, botón desactivado con su motivo al lado: «No se puede dar de baja: la usan 72 plataformas, 9 familias y 14 piezas».
  - Enlace «Ver sus 95 relaciones» a `/trastienda/relaciones?interfaz=<id>`.
  - Hasta T3b, no pedir «quítalas» sin decir cómo.

**I7. Confirmación en acciones reversibles** ([21](capturas/ux-trastienda/21-baja-confirmar.png))
- **Qué pasa:** la baja y la restauración (ambas reversibles y auditadas) piden pantalla de confirmación. Contradice §7.6 («deshacer antes que confirmar»). «Marcar sin dato» borra el valor sin forma de recuperarlo desde la interfaz.
- **Arreglo:**
  - Baja y restaurar en 1 clic, con un aviso «Interfaz dada de baja. [Deshacer]».
  - «Marcar sin dato» puede conservar su pantalla porque pide un motivo, pero debe mostrar lo que se va a vaciar («Se vaciará: 14 mm · en.wikipedia.org · Media · 11-11-2026») y ofrecer «Deshacer» después.
  - Ocultar «Marcar sin dato» en una cota que ya está sin dato.

**I8. La búsqueda exige una subcadena exacta** ([08](capturas/ux-trastienda/08-interfaces-busqueda-vacia.png))
- **Qué pasa:** «rosca 14» da 0 resultados aunque existe «Rosca de boca 14 mm…».
- **Arreglo:**
  - Buscar por palabras en cualquier orden, sin tildes ni mayúsculas (AND de tokens sobre nombre e id).
  - En el estado vacío, proponer: «No hay interfaces con «rosca 14». Prueba con «14» o quita filtros. [Quitar filtros]».

**I9. Vocabulario de base de datos a la vista**
- **Dónde y qué pasa:**
  - `is_demo` en la franja de cada lista y en las fichas.
  - «T0» sin texto en las listas (en pantalla solo se ve «T0»; «Ilustrativa» solo llega al lector de pantalla).
  - «Baja lógica».
  - «Clave» y «Sujeto», con `interface:rosca-m14x1-ccw`.
  - El identificador debajo de cada nombre en todas las filas.
  - «Matiz» y «Rol: Sin especificar» en Relaciones.
  - «Solo preview» e «Interna».
  - El estado «Pendiente» frente a la acción «sin dato».
- **Arreglo:**
  - «Datos de ejemplo» sin el código (el código, como mucho, en un `title`).
  - «T0 · Ilustrativa» visible en las listas.
  - «Baja lógica» → «Dadas de baja».
  - «Clave» → «Medida».
  - «Sujeto» → «De» («Medida de»).
  - Identificador solo en la ficha (sección «Datos técnicos», plegada).
  - «Solo preview» → «Visible en pruebas».
  - «Interna» → «Sin publicar».
  - Un solo nombre para lo desconocido: «Sin dato», tanto en el estado como en la acción.

**I10. Estados distintos para lo mismo**
- **Qué pasa:**
  - La interfaz usa «Pendiente / Propuesta / Verificada».
  - La cota usa «Verificada / Citada» al editar y «Verificada / Citada / Pendiente (sin dato)» al filtrar.
  - «Confianza» tiene una opción «Sin dato» que se solapa con el estado.
- **Arreglo:**
  - Una sola escala para «Estado de la fuente» en las dos entidades: «Sin fuente / Citada / Verificada», con «Propuesta» como marca aparte («La usan piezas, falta su ficha»).
  - «Confianza» solo existe cuando hay fuente: sin opción «Sin dato» y oculta mientras el estado sea «Sin fuente».

**I11. Valores por defecto y orden en «Nueva interfaz» / «Nueva cota»** ([18](capturas/ux-trastienda/18-nueva-interfaz.png))
- **Identificador antes que Nombre:** el identificador va primero y se escribe a mano. Debería ir después y rellenarse solo desde el nombre («rosca-de-boca-11-mm-horaria-cw»), editable antes de crear.
- **Tipo en texto libre:** ya ha creado un duplicado en el filtro («Rosca» y «rosca»). Arreglo: selector con los tipos existentes y «Otro…».
- **Estado por defecto en «Nueva cota»:** es «Verificada», la afirmación más fuerte. Arreglo: «Citada», o ninguno con «Elige…».
- **Identificador repetido:** el error «Ya existe una interfaz con ese identificador.» debería enlazar a la que ya existe.

**I12. El mismo patrón se comporta distinto entre secciones**
- **Qué pasa:**
  - Réplica dice «solo lectura» y no ofrece «Añadir cota», pero sus cotas tienen «Editar» y sí se guardan (lo comprobé). El runbook de T3a dice que solo se editan las de interfaces y plataformas.
  - Plataforma dice «solo lectura» y sí ofrece «Añadir cota».
  - Interfaces y Cotas no dicen nada.
  - Las listas con alta tienen dos botones primarios iguales («Nueva …» y «Aplicar»).
- **Arreglo:**
  - Un rótulo uniforme por sección, debajo del título: «Puedes editar: interfaces y cotas» o «Solo lectura (llega en T4)».
  - «Añadir cota» en todas las fichas cuyas cotas se puedan editar.
  - «Aplicar» como botón secundario.
  - Alinear el runbook con lo que hace el código, o al revés.

**I13. Fichas kilométricas**
- **Qué pasa:** la ficha de una interfaz mide unos 4.880 px, con 72 plataformas en lista suelta antes del historial.
- **Arreglo:**
  - Pestañas o anclas en la cabecera de la ficha: «Datos · Cotas (2) · Usos (95) · Historial (3)».
  - Cada lista de usos plegada tras los 10 primeros, con «Ver las 72».

**I14. Entrar: un error borra el correo y deja el foco perdido** ([01](capturas/ux-trastienda/01-entrar.png))
- **Arreglo:** conservar el correo y llevar el foco al campo «Contraseña», con el aviso enlazado (`aria-describedby`).

### Pulido

- **Erratas de espacio:** «95relaciones»; «con fuente.Cada cambio» (Nueva interfaz); «Nada se inventa.Cada cambio» (Nueva cota); «usa«Marcar sin dato»» (editar cota).
- **Error de decimales:** para «1,0005», «El valor: escribe un número positivo con hasta 3 decimales» no dice qué falla. Mejor: «Tiene 4 decimales; el máximo es 3».
- **Foco:** en «Marcar sin dato», el foco debería ir directo a «Motivo».
- **Avisos:** van en la URL (`?aviso=cota-guardada`) y reaparecen al recargar o al compartir el enlace. Quitarlos de la URL tras mostrarlos (`history.replaceState`) o usar un mensaje de un solo uso.
- **Filtros:** ocupan hasta ~600 px antes del primer resultado. Dejar visible solo «Buscar» y plegar el resto en «Filtros (n activos)».
- **Marcas:** el filtro «Marca» de Réplicas lista las 127 marcas, también de accesorios (Aimpoint, Magpul…). Limitarlo a las marcas con réplicas.
- **Campos de texto vacíos:** «Sin dato · Sin descripción» repite la idea, y una descripción no es un dato. Basta con «Sin descripción».
- **Sesión:** «Sesión válida hasta … (UTC)» debería ir en hora local.
- **Orden de tabulación:** «Cerrar sesión» es lo primero tras el enlace de salto. Moverlo detrás de la navegación o dentro del menú del correo.
- **Acción peligrosa:** «Dar de baja» está lejos de «Editar» (bien), pero en el mismo dorado que los enlaces normales. Usar el tono de peligro que ya tiene su botón de confirmación.

### Fuera de mi área (para quien corresponda)

- `revisor-fidelidad`: «Rosca de boca 14 mm antihoraria (CCW)» aparece expuesta por 72 plataformas, entre ellas revólveres, escopetas y Webley. Además, cotas sacadas de la web oficial de Tokyo Marui figuran como «Citada: fuente pública no oficial».
- Documentación: el runbook de T3a dice que solo se editan cotas de interfaces y plataformas, pero las de réplica también se editan (I12).

## Los 3 cambios de mayor impacto en claridad

1. **Un inicio con tareas y una navegación que no pierde el sitio** (B1, I1, I2, I13): buscador global y accesos («Corregir una medida», «Interfaces sin fuente», «Últimos cambios»); «Volver a la lista» con los filtros y la página conservados; tras guardar, regreso a la ficha del sujeto.
2. **Lenguaje del administrador, no de la base de datos** (B3, B4, I9, I10, I11):
   - sujeto por nombre (y correcto) con un selector;
   - medida elegida de una lista de claves existentes;
   - identificador generado solo;
   - una única escala de estados;
   - fuera `is_demo`, `interface:…`, `cota.editar` y «Baja lógica».
3. **Guardar sin trampas y ver lo que ha cambiado** (B2, I3, I5, I7):
   - fecha de comprobación puesta sola y sin bloqueo el mismo día;
   - aviso con el antes → después;
   - historial legible con el diff;
   - «Deshacer» en lugar de pantallas de confirmación para lo reversible;
   - un conflicto que enseña la diferencia y deja reaplicar mi cambio en 1 clic.
