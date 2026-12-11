# Crítica de diseño · C3 fichas y búsqueda (Fase 2)

- **Revisor**: `critico-diseno` (Opus). Solo escritorio, 1440 px (móvil aparcado).
- **Rama**: `feat/fichas-y-busqueda` (47089c2), worktree `agent-aa951b8d9e9981cd6`.
- **Material**: las 8 capturas de `docs/informes/capturas/fase-2-c3/` y la build actual servida en local (puerto 4799), con capturas propias en `docs/informes/capturas/fase-2-c3/critica/`.
- **Contrastado con**: docs/02 §4 (Plano de cotas), ADR-0010, ADR-0011 (nivel visible), docs/03 y los principios de datos honestos de CLAUDE.md.

## Veredicto
**Nota: 5/10.** Lo técnico está bien resuelto: tokens respetados, foco visible (señal 2 px con desfase de 2 px), objetivos de 44 px en la cabecera, `aria-current`, JSON-LD con lista blanca y la regla de que una cota sin fuente no enseña su número. Pero el producto no transmite lo que promete. La ficha parece un formulario de auditoría y no un plano de taller: no tiene imagen ni acción principal y repite cinco secciones con el mismo peso. Lo grave es otra cosa. En dos sitios la interfaz **sugiere una verdad que no tiene** (las interfaces marcadas «Con fuente» y las cotas de Picatinny en el bípode), y la búsqueda de «m4» devuelve primero una pistola S&W. Para un producto cuyo lema es «Todo se mide, nada se inventa», eso pesa más que cualquier detalle visual.

Sobre las capturas: `ficha-plataforma-m4a1-v1` y `ficha-accesorio-bipode-v1` están desfasadas respecto al código. En la v1 de M4 los datos salen desalineados (ya corregido: la columna de valores está ahora en x = 907 en todas las filas) y el texto del visor del bípode ha cambiado. Además, tres capturas llevan dentro la barra de desarrollo de Astro, encima del contenido. Antes de enseñárselas a Javi hay que repetirlas sobre la build (`serve-web`), no sobre `astro dev`.

---

## Bloqueantes

### B1. El chip «Con fuente» de Interfaces miente por proximidad
- **Dónde**: ficha de plataforma, sección Interfaces (M4A1: «Expone KeyMod · Con fuente», «Expone M-LOK · Con fuente»; AK-74: «Expone Picatinny (MIL-STD-1913) · Con fuente»).
- **Qué falla**: el chip muestra `interfaces.status`, que dice si la **norma** de la interfaz tiene fuente. Junto a «Expone», el usuario lee que **la afirmación de que esta plataforma lo expone** tiene fuente. `platform_interfaces` no tiene columna de fuente (`packages/db/src/core.ts:109`), así que esa afirmación no la respalda nada. Y en algunos casos es dudosa: un M4A1 de serie lleva RIS (Picatinny), no KeyMod ni M-LOK, y un AK-74 base lleva cola de milano lateral, no Picatinny.
- **Por qué importa**: rompe el principio 3 (motivo, fuente y confianza por veredicto) en la pantalla que más se va a enlazar. El usuario creerá que su M4 acepta un guardamanos KeyMod «con fuente».
- **Arreglo**:
  1. Mientras la relación no tenga fuente, quita el chip de estado de la fila y pon uno solo, `tono="desconocido"`, con el texto «Relación sin fuente».
  2. Mueve el estado de la norma a un enlace del nombre: «Picatinny (MIL-STD-1913)» enlaza a la fuente de la interfaz, con `title`/tooltip «Norma con fuente».
  3. Más adelante, migración aditiva con `source_url`, `confidence` y `checked_on` en `platform_interfaces`, y aplicar ahí las mismas reglas que `DimensionSchema`.
  4. Pasa la lista M4A1/AK-74 a `revisor-fidelidad`. «Gearbox Ver. 7» en la M4A1 («variante de Ver. 2 con cableado distinto», `catalogo/interfaces.json:641`) me parece un error: Ver. 7 suele referirse a la caja de la M14. No lo tengo verificado, así que trátalo como sospecha.

### B2. Cotas de la interfaz presentadas como cotas del bípode
- **Dónde**: `/accesorios/acc-bipode-desplegado`, tabla «Cotas con fuente».
- **Qué falla**: las tres filas (ancho de ranura 5,2324 mm, paso 10,0076 mm y profundidad 2,9972 mm) son cotas de la norma MIL-STD-1913, no del bípode. Además, la fuente es `en.wikipedia.org` con confianza «Media» para una norma que tiene documento propio. Las cuatro decimales son la conversión de pulgadas (0,206″, 0,394″, 0,118″): precisión aparente que nadie ha medido.
- **Por qué importa**: un usuario lee «el bípode mide 5,23 mm de ancho de ranura». La tabla de la pieza tiene que hablar de la pieza.
- **Arreglo**: muestra las cotas de la interfaz dentro de su fila de Interfaces (desplegable «Cotas de la norma») y deja la tabla de la pieza para longitud, altura, peso, etc., en «Desconocida» si no hay dato. Muestra el valor con la precisión de la fuente original y con la unidad original al lado: «5,23 mm (0,206″)», con la columna Fuente citando «MIL-STD-1913» y Wikipedia como fuente secundaria. ADR-0012 §3 pide conservar la precisión publicada, y la publicada es la de pulgadas, no la conversión a 4 decimales.

### B3. La búsqueda no encuentra lo que se busca
- **Dónde**: `/buscar?q=m4&tipo=platform` (captura `critica/buscar-m4-ranking.png`).
- **Qué falla**: orden actual: 1) S&W M&P / Springfield XD(M), 2) Remington M24/M40, 3) Colt M4A1… La Mosin-Nagant también sale. `ORDER BY rank` usa bm25 con el mismo peso en todas las columnas, y el prefijo `m4*` acierta en alias o descripciones lejanas.
- **Por qué importa**: «m4» es la búsqueda número uno de un jugador de airsoft. Si falla, el usuario pierde la confianza en tres segundos.
- **Arreglo** (`packages/db/src/consultas.ts:220`):
  1. `ORDER BY bm25(search_catalog, w_name, w_alias, …)` con peso 10 para `name`, 5 para alias y 1 para familia, descripción y marca.
  2. Un refuerzo por coincidencia exacta de token en el nombre: primero `name MATCH '"m4"'` y después el prefijo.
  3. Un test de relevancia con las cuatro familias prioritarias: `m4 → Colt M4A1`, `ak74 → AK-74`, `glock → Glock`, `hicapa → Hi-Capa`, cada una en el top 1.

### B4. Nombres de pieza ilegibles y con errores de español
- **Dónde**: H1, `<title>`, JSON-LD, sitemap y todos los resultados de búsqueda de accesorios.
- **Qué falla** (lista real de las 140 piezas):
  - **«Canon»** por «Cañón» (otra palabra).
  - Prefijos que se cuelan: «Gm guardamanos…», «Inf receptor…».
  - Palabras dobles: «Culata culata…», «Canon canon…», «Tubo tubo…».
  - Sin tildes ni eñes: «Empunadura», «telescopica», «estandar», «polimero», «rapido», «eyeccion».
  - Decimales rotos: «13 5 pulgadas», «Lpvo 1 4x 1 6x».
  - Restos del generador: «Boca compensador 3», «Gm mlok 15», «Riel lateral 6».
  - Mayúsculas perdidas: «glock», «hicapa», «eotech», «a2», «buis».
  - Duplicados exactos: «Culata plegable plegada» ×2, «Red dot estilo aimpoint compm4 t1 con anillos» ×2.
  - Poses publicadas como productos distintos: «Bipode plegado», «Bipode de patas abatibles» (`desplegado`), «Tapa objetivo abierta/cerrada».
- **Por qué importa**: es lo primero que se lee, y a un jugador le dice «prototipo descuidado». Además, va a Google.
- **Arreglo**: no se resuelve con más heurística en `nombrePieza`. Pasada editorial con un campo `display_name` es-ES (migración aditiva, o en `catalogo/*.json` del que salen las semillas) para las 140 piezas: «Cañón exterior M4A1, perfil estándar, con punto de mira», «Guardamanos M-LOK de 13,5″», «Mira telescópica 3-9×, tubo de 25,4 mm», «Empuñadura vertical», «Hi-Capa», «Glock», «BUIS». Las poses (plegado/desplegado, abierta/cerrada) son **estados de una misma pieza**: una sola ficha con un conmutador de estado en el visor, no dos fichas. Mientras no exista `display_name`, `nombrePieza` debe quitar también `gm`/`inf`, colapsar palabras repetidas consecutivas y admitir `pulgadas`.

### B5. «Réplicas» en el menú principal lleva a una lista vacía garantizada
- **Dónde**: la cabecera, en todas las páginas del catálogo: `Réplicas → /buscar?tipo=replica` (0 resultados siempre, según docs/catalogo/fichas-y-busqueda.md). Encima, `/replicas` redirige a plataformas, así que el mismo nombre lleva a dos sitios distintos.
- **Por qué importa**: una de las cuatro entradas del menú principal acaba en un callejón sin salida. Es el primer clic de muchos usuarios.
- **Arreglo**: mientras `replicas` esté vacía, quita «Réplicas» del menú o haz que apunte al mismo sitio que `/replicas` con el rótulo «Plataformas y réplicas». Si se queda, el estado vacío de `tipo=replica` debe explicar por qué no hay nada y enlazar a las plataformas («Aún no hay modelos de fabricante con fuente. Mira las 101 plataformas →»).

---

## Importantes

### I1. Visor vacío: la parte más valiosa de la pantalla pide disculpas
- **Dónde**: placa «Visor VIS-01» de todas las fichas.
- **Qué falla**: ocupa la mitad del primer pantallazo y su único elemento con color (latón) es «Modelo 3D próximamente». ADR-0010 lo prohíbe: «Cuando una pieza no tiene render se muestra un plano T0 en SVG con las cotas reales (`PlanoPieza`) […] Se acabó el "Sin imagen"». «Próximamente» es un «Sin imagen» con más palabras.
- **Arreglo**, en orden de preferencia:
  1. Si la pieza tiene cotas de envolvente con fuente, el `PlanoPieza` T0 con sus cotas.
  2. Si no, el **plano de sus interfaces**, que son exactas por principio 1: perfil MIL-STD-1913 acotado para el bípode, rosca 14 mm CCW para la plataforma M4A1 o AK-74. Dibujo en `--tinta-papel` sobre `--papel`, cotas en `--cota`.
  3. Si no hay nada, una lámina de papel con cajetín y la leyenda «Sin medidas verificadas», sin icono de caja ni texto en latón.

  En los tres casos el estado del visor va como **una línea** al pie («Modelo 3D: interno, sin publicar»), en `text-s text-niebla`, no como titular. El latón se reserva para la acción.

### I2. El visor se contradice a sí mismo sobre el nivel T0
- **Dónde**: bípode y réplica de prueba.
- **Qué falla**: la insignia dice «T0 · Plano técnico», y su descripción en `InsigniaFidelidad.tsx:8` es «Silueta vectorial a escala con las cotas del fabricante». Justo debajo: «Representación ilustrativa: forma generada con parámetros propios, no es la pieza real ni lleva cotas del fabricante». Son tres nombres para el mismo nivel y dos de ellos se contradicen. En la réplica de prueba, sin activo, sale además «Todavía no hay un modelo» junto a «forma generada con parámetros propios» (`Ficha.tsx:164`: la frase de T0 no comprueba `activo`).
- **Arreglo**: un único vocabulario de ADR-0011 en la insignia: «T0 · Ilustrativa» (código + etiqueta de `fidelityLabel`). «Plano técnico» puede ir como subtítulo solo cuando de verdad se muestra un plano con cotas de fuente. La frase explicativa solo se muestra si `activo` existe. La insignia, además, se estira a 540 px porque vive en un `flex-col`: dale `self-start` para que sea una insignia y no una barra.

### I3. Tabla de cotas vacía en las 101 plataformas, y contradicción con Interfaces
- **Dónde**: M4A1 y AK-74.
- **Qué falla**: la tabla tiene cabecera de cinco columnas y una sola fila con «todas sus medidas son desconocidas». Ocupa 130 px y no informa de nada. Encima contradice a la propia página: Interfaces muestra «Rosca de boca 14 mm antihoraria (CCW) · Con fuente», que es una cota con fuente.
- **Arreglo**: plantilla de cotas esperadas por familia (M4/AR-15: longitud total plegada y extendida, longitud de cañón exterior, rosca de bocacha, longitud del raíl superior, peso). Cada una sale como fila «Desconocida» (el `CeldaValor` actual ya lo hace bien). Así el usuario ve **qué** falta y la tabla deja de estar vacía. Las cotas que vienen de interfaces exactas (rosca 14 mm CCW) aparecen como filas con su fuente. Cambia el título de la tabla a «Cotas»: «Cotas con fuente» es falso en cuanto hay una fila «Desconocida» (réplica de prueba, fila Peso).

### I4. «Expone» ×13 y una lista plana mezclando categorías
- **Dónde**: Interfaces de la M4A1.
- **Qué falla**: «Expone» se repite 13 veces delante de cosas de naturaleza distinta (raíles, gearbox, tubo de culata, «Munición BB de 6 mm»). «Expone munición BB» no significa nada para un jugador.
- **Arreglo**: agrupa por `interfaces.tipo` (ya existe: `interno`, `consumible`…) en grupos con rótulo de plantilla: **Montaje** (Picatinny, M-LOK, KeyMod, anclajes de correa), **Boca** (rosca 14 mm CCW), **Culata** (tubos), **Internos** (gearbox), **Consumible** (BB 6 mm). El verbo va una sola vez en la cabecera del grupo («Ofrece» o «Requiere»), y solo cuando el rol es conocido. Con `unspecified`, sin verbo. Cada grupo en una placa con rejilla de 2 columnas a 1440 px, de modo que 13 filas ocupen unos 280 px en vez de 640.

### I5. No hay acción principal en la ficha
- **Dónde**: todas las fichas.
- **Qué falla**: no hay botón de latón. El latón está repartido entre el rótulo de tipo, las migas y «Modelo 3D próximamente». La jerarquía no le dice al usuario qué hacer después.
- **Arreglo**: una acción por tipo de ficha, con un botón de latón bajo el H1 que solo prometa lo que existe hoy:
  - **Plataforma**: «Ver plataformas de la familia M4 / AR-15», que lleva a `/buscar?tipo=platform&plataforma=<familia>` y ya funciona.
  - **Accesorio**: «Buscar piezas con Picatinny», que lleva a `/buscar?q=Picatinny&tipo=part`.
  - **Más adelante**: «Montar en el Banco», deshabilitado con su motivo.

  El rótulo de tipo («PLATAFORMA») pasa a `--fde` o `--cota`: es una marca de referencia, no una acción.

### I6. Página larga sin estructura de plano: cinco secciones con el mismo peso
- **Dónde**: debajo de Visor y Datos.
- **Qué falla**: Cotas, Réplicas de fabricante, Interfaces, Compatibilidad y Nota son H2 de 31 px sueltos sobre la retícula, sin placa ni cajetín. ADR-0010 pide «cajetín de plano y círculos de detalle en cabeceras de sección». Visor y Datos sí van en placas, así que la página cambia de lenguaje a mitad de recorrido.
- **Arreglo**: dos columnas por debajo del visor, 8/4 a 1440 px.
  - **Columna principal**: Cotas e Interfaces, en placas con código (`COT-01`, `INT-01`) como VIS-01 y DAT-01.
  - **Lateral fijo** (`position: sticky; top: 24px`): Datos, Fidelidad, Compatibilidad (en una línea) y Nota.
  - **Cabeceras de sección**: círculo de detalle numerado (①, ②…) en `--cota`.
  - **H2**: bájalo a 25 px (paso de la escala) dentro de las placas. El de 31 px queda para la cabecera de página si hace falta.

### I7. Exceso de DEMO: la marca deja de verse
- **Dónde**: en la ficha, DEMO sale en chip, en un aviso a todo el ancho de 80 px y en el pie. En la búsqueda, en cada una de las 20 filas. En el panel del Armero, cuatro veces en 200 px.
- **Qué falla**: repetida tantas veces, la marca se vuelve ruido de fondo y el ojo deja de verla. El aviso además ocupa el primer pantallazo, justo encima del visor.
- **Arreglo**:
  - Una banda fina de página (32 px, `--estado-aviso` al 12 % sobre `--carbon`, una línea) en lugar del aviso de 80 px.
  - Se mantiene el chip DEMO del H1 (principio 2).
  - En los listados, el chip en cada fila pero en versión compacta (`t6-chip` con borde discontinuo, sin relleno ámbar).
  - En el panel del Armero, una sola vez, junto al contador.
  - El color de DEMO no debe ser el mismo ámbar que «Pendiente de fuente» y «Pocas unidades / con adaptador» (`--estado-aviso`): son tres significados con un solo color.

### I8. Resultados de búsqueda pobres para escanear
- **Dónde**: `/buscar`.
- **Qué falla**:
  - Los accesorios no tienen subtítulo (`subtitulo: null`) ni miniatura.
  - Solo el título es clicable: el enlace mide 30 px dentro de una fila de 81 px.
  - La insignia «T0» va sin nombre, pese a que el texto de cabecera promete «nivel de fidelidad a la vista».
  - Las plataformas no llevan insignia de nivel.
  - Sin una ordenación con `Intl.Collator('es')`, la lista sin consulta queda «CZ BREN 2» antes que «Clones VSR-10» y «AS VAL» antes que «Arctic Warfare».
- **Arreglo**:
  - **Fila clicable entera**: `a::after { content:''; position:absolute; inset:0 }` con `li { position:relative }`, foco en el `a`.
  - **Subtítulo de pieza**: familia o «Interfaz: Picatinny».
  - **Miniatura**: de 64×48 px, con el plano T0 o un hueco discontinuo «Sin plano».
  - **Insignia de fidelidad**: «T0 · Ilustrativa» en todas las filas. En plataformas, «Sin verificar».
  - **Orden**: alfabético con `COLLATE NOCASE` (o el colador `es` en el servidor) en `ORDER BY name`.
  - **Término buscado**: resaltado con `<mark>` en `--laton-claro` sobre transparente.

### I9. Filtros que no filtran, explicados con lenguaje de sistema
- **Dónde**: formulario de búsqueda.
- **Qué falla**: «Las piezas aún no declaran plataforma: con este filtro solo salen plataformas y réplicas» aparece siempre, también con Tipo = Accesorios, donde el filtro de plataforma deja la búsqueda vacía. El filtro de marca tampoco funciona con piezas y no lo dice. La lista de marcas tiene duplicados: «Wolverine» y «Wolverine Airsoft», «KJ Works» y «KJW», «JG» y «Jing Gong».
- **Arreglo**: con Tipo = Accesorios, desactiva Marca y Plataforma (`disabled` + `aria-describedby` con el motivo, en una línea: «Las piezas aún no tienen marca ni plataforma en el catálogo»). Fusiona las marcas duplicadas en la semilla (alias). El campo de texto ocupa hoy 544 px y los selectores toda la fila: alinea los cuatro controles en una rejilla de 12 columnas (consulta 6, tipo/marca/plataforma 2 cada uno) con el botón en línea.

### I10. Estados vacíos y 404 sin terminar
- **Dónde**: `critica/buscar-vacia.png` y `404-v1.png`.
- **Qué falla**: el pie flota a media pantalla y debajo vuelve a aparecer la retícula: el `body` no ocupa todo el alto. El estado vacío de búsqueda es una línea gris de 14 px. La 404 va centrada y rompe la alineación a 112 px del resto de páginas.
- **Arreglo**:
  - **Alto del layout**: `body { min-height: 100dvh; display: flex; flex-direction: column } main { flex: 1 }` en `Base.astro`.
  - **Estado vacío**: una placa con cajetín «Sin resultados para "<q>"», tres búsquedas sugeridas de las familias prioritarias (M4, AK-74, Glock, Hi-Capa) como botones fantasma de 44 px, y «Quitar filtros».
  - **404**: alineada a la izquierda en la misma rejilla que las fichas, con un pequeño plano decorativo «Cota no encontrada», sin inventar datos.

### I11. Dos marcas visuales distintas
- **Dónde**: La Armería usa «TALLER6MM» en versalitas de latón; el catálogo usa «Taller6mm» en Plex Sans normal a ~24 px, en `--hueso`.
- **Arreglo**: un solo componente de marca desde `brand.ts`, con la tipografía de rótulo de La Armería, en las dos cabeceras. En la cabecera del catálogo, quita el subrayado permanente de los enlaces del menú: subrayado solo en hover y en foco, y la sección activa (`aria-current="page"`, que ya existe) con un trazo inferior de 2 px en `--naranja-senal`. Hoy la sección activa no se distingue a la vista.

### I12. Panel del Armero (La Armería)
- **Dónde**: `armeria-panel-armero-v1.png`.
- **Qué falla**:
  - El panel promete «Ranuras numeradas con cada réplica del catálogo, en vertical y a escala» con 0 réplicas.
  - El código de cabecera dice `/replicas` y el botón «Ver las plataformas».
  - Los tres enlaces de plataforma miden 21 px de alto.
  - El texto de «Volver a la sala» empieza 17 px a la derecha del botón de latón porque el fantasma conserva su relleno.
  - Con el póster caído (404 de `poster-1920.webp` en este worktree), el `alt` del póster se pinta detrás del logotipo.
- **Arreglo**:
  - **Textos**: «Las plataformas del catálogo, cada una con su ficha. Los modelos de fabricante llegarán con su fuente». Código de cabecera alineado con el destino (`/plataformas`).
  - **Enlaces de plataforma**: en filas de 44 px (`py-3`), con la insignia de nivel.
  - **Botón fantasma**: `padding-inline: 0` para que se alinee con el borde izquierdo, o bien un botón de acero con borde.
  - **Póster que no carga**: `color: transparent` en `<img>`, más `onerror` que oculte la imagen, para que el texto alternativo no se vea. Este punto es anterior a C3, pero se ve en sus capturas.

---

## Pulido
- **P1. Radios**: las filas de resultados y la caja discontinua del visor usan `rounded-m` (2 px, reservado a controles). Son paneles: `rounded-l` (0).
- **P2. Confianza**: en la tabla de cotas es texto («Media») y en Compatibilidad es un medidor de 3 segmentos en latón. Usa el mismo componente en ambos sitios, con el medidor en `--cota`, no en latón (el latón es acción y precio).
- **P3. Compatibilidad con veredicto «desconocido»**: el panel añade «Fuente: Taller6mm, motor pendiente · Confianza: Baja». Ponerle confianza a un «no sabemos» es ceremonia. Basta una línea en el lateral: «Compatibilidad: sin datos (motor pendiente)».
- **P4. Texto interno a la vista**: «Nota del catálogo: Parámetros de barrido (es_demo), sin vistas licenciadas: candidata, nunca por encima de T1» no está escrito para un usuario. Cámbialo por «Pieza de ejemplo generada a partir de parámetros; no hay fotos con licencia, así que su nivel no pasará de T1» o, mejor, sácalo de la ficha pública.
- **P5. Género de «desconocido»**: conviven «Desconocido», «Desconocida» y «Desconocidas». Usa «Desconocida» (la marca, la familia, la cota) o reformula la etiqueta para que concuerde.
- **P6. Familia de piezas**: «Desconocido» en un bípode es absurdo: la familia es «Bípodes». Si `part_family_id` falta en la semilla, pon la familia en la semilla. No es inventar: el nombre de la pieza ya lo dice.
- **P7. Fabricantes**: la lista de 20 marcas con «·» se lee como un párrafo. Ponla como chips enlazados a `/buscar?marca=<id>&tipo=platform`, máximo 8 visibles y «+12 más». El aviso «sin fuente por modelo» se queda, pero va en el rótulo de la fila («Fabricantes · sin fuente»), no como letra pequeña.
- **P8. Migas de pan**: miden 19 px de alto. Pasa por el mínimo de 24 px de WCAG 2.5.8 gracias al espaciado, pero no llega a los 44 px del proyecto. Dales `py-3` o al menos 24 px de caja.
- **P9. Placeholder del buscador de cabecera**: en la captura v1 sale cortado («silencia…»). Ya está corregido, pero repite la captura. Además, el buscador de cabecera no muestra la consulta en curso en `/buscar` y hay dos buscadores en la misma vista: en `/buscar`, oculta el de la cabecera o rellénalo con `q`.
- **P10. Placas sin relleno**: Datos tiene más de 100 px vacíos al pie en las fichas de pieza y de réplica, porque iguala la altura del visor. Con el diseño de I6 desaparece. Si no, `align-items: start`.
- **P11. Movimiento**: no hay ninguno. No hace falta un efecto llamativo, pero una ficha de plano gana mucho con el trazado de las cotas del plano T0 (`stroke-dashoffset`, 320 ms, curva «mecánica», sin animación con `prefers-reduced-motion`) y con el hover de las filas de resultados (fondo a `--grafito`, 120 ms).

---

## Las 3 mejoras de mayor impacto
1. **Que la ficha no afirme lo que no sabe** (B1 + B2 + I2): chip de relación sin fuente, cotas de la norma dentro de su interfaz y un solo vocabulario T0 «Ilustrativa». Es la promesa de marca y hoy se rompe en las dos fichas más visitadas.
2. **Nombres editoriales y búsqueda con relevancia** (B3 + B4): `display_name` es-ES para las 140 piezas, poses fusionadas en una ficha y bm25 con pesos y test top-1 para M4, AK-74, Glock y Hi-Capa. Es lo que un jugador ve en sus tres primeros segundos.
3. **Un visor que enseña algo** (I1 + I6): el plano de interfaces exactas en papel cuando no hay envolvente, y la página reorganizada en placas con un lateral fijo. Pasa de «formulario de auditoría» a «plano de taller», y es el «wow» que permite el Plano de cotas sin inventar ni un milímetro.

## Qué haría falta para un 9
- B1–B5 cerrados y verificados por `revisor-fidelidad` (relaciones plataforma-interfaz con fuente o marcadas sin ella).
- Visor con plano real (envolvente o interfaces) en el 100 % de las fichas: ningún «Próximamente» a la vista.
- Ficha en dos columnas con placas codificadas, cabeceras con cajetín y una acción principal de latón que funcione hoy.
- Búsqueda: top-1 correcto para las cuatro familias, filas clicables enteras con miniatura, nivel con nombre y resaltado del término, filtros que se desactivan con su motivo y estado vacío con sugerencias.
- DEMO visible pero dosificado (banda + chip), y el ámbar reservado a un solo significado.
- Capturas repetidas sobre la build, sin barra de desarrollo, con el póster de La Armería cargado, y un segundo pase de `critico-diseno` sin bloqueantes.

## Notas de método
- `scripts/serve-web.mjs 4799` falló al sembrar (`SQLITE_IOERR_TRUNCATE` en la D1 local del worktree). Arranqué `wrangler dev` directamente sobre el estado ya sembrado, en el puerto 4799, y lo paré al acabar. No toqué procesos ajenos. Conviene mirar ese fallo de la semilla, porque los e2e dependen de ella.
- La ficha de réplica solo existe como fixture (las rutas `/replicas/*` dan 404 con la semilla actual), así que la evalué solo por su captura.
- Lo de «Gearbox Ver. 7» y las interfaces de AK-74/M4A1 es criterio de dominio, no verificado con fuente: para `revisor-fidelidad`.
