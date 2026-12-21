# UX del Banco v1 (configurador)

Estado: **propuesta de diseño, a la espera de que Javi elija una de las tres** (24-12-2026). No hay interfaz de producción todavía. Prototipos estáticos y capturas en `docs/informes/banco-propuestas/`. Enlaza con [docs/03](../03-el-banco-configurador.md), [docs/02 §7](../02-experiencia-y-diseno.md), [ADR-0015](../adr/0015-configurador-embebible-iframe-con-cargador.md), [ADR-0016](../adr/0016-banco-v1-vistas-2d-3d-por-disponibilidad.md) y el [plan del MVP](../informes/plan-mvp-banco.md).

## 1. La tarea, en una frase
> «Monto mi réplica pieza a pieza, entiendo qué encaja y por qué, y comparto el resultado con un enlace.»

Sirve a dos personas: el **jugador** que llega desde La Armería (o desde la web de una tienda) y quiere saber si lo que ha pensado comprar encaja; y la **tienda socia** que lo incrusta en su web y necesita que se entienda sin explicación y con sus colores.

## 2. Flujo principal (pasos y clics)
| # | Paso | Qué hace el usuario | Clics |
|---|---|---|---|
| 1 | **Elegir plataforma** | M4/AR o AK (v1). Si viene de la ficha de una réplica, este paso y el siguiente ya están hechos | 1 |
| 2 | **Ver la réplica base** | Elige modelo; ve el plano de su réplica con las ranuras marcadas y la insignia de fidelidad | 1 |
| 3 | **Montar en ranuras** | Elige una ranura (en la lista o en el plano), mira las piezas y pulsa «Probar»: se previsualiza en el plano | 2 |
| 4 | **Entender «qué encaja y por qué»** | El veredicto sale junto a la pieza, con motivo, fuente y confianza. No hay que abrir nada | 0 |
| 5 | **Aceptar un adaptador** | Si el veredicto es «Con adaptador», un botón añade pieza **y** montura a la vez | 1 |
| 6 | **Montar** | «Montar en la óptica» (o «Montar óptica y montura») | 1 |
| 7 | **Compartir** | «Compartir enlace» copia la URL del montaje (`#b=…`) y avisa «Enlace copiado» | 1 |

Primera pieza montada desde la ficha de una réplica: **4 clics** (ranura, probar, montar y, si hace falta, el adaptador va incluido en el mismo). Desde cero con plataforma y modelo: 6. Meta medible: ≤ 4 y ≤ 6, y que nadie tenga que leer un manual para llegar.

**Una acción principal por pantalla** (docs/02 §7.1): «Montar…» cuando hay una pieza en prueba; «Siguiente ranura» cuando no; «Elegir la óptica» cuando está vacío. Las demás son secundarias (estilo acero).

## 3. Qué se ve en cada momento (y qué no)
| Momento | Se ve | No se ve |
|---|---|---|
| Entrar | Réplica base sobre la lámina, ranuras con su estado, insignia T0/T1/T2/T3 | Piezas sin que alguien las elija; recomendaciones; estadísticas de juego (daño, precisión) |
| Ranura elegida | Lista de piezas ordenada: primero las que encajan, luego las que necesitan algo, luego las que no se sabe. Contadores por veredicto | Piezas de otras plataformas; filtros avanzados (a un clic, revelación progresiva) |
| Pieza en prueba | Vista previa en el plano (discontinua), veredicto completo, qué se añade, qué se puede deshacer | Precio, stock, tienda (v1 no los lleva; ver §10) |
| Montada | Nodo ✓ en el plano, fila «Montada», resumen «Todo encaja (3 piezas)» | Avisos que ya no aplican |
| Barra de datos | Longitud y peso **solo con fuente**; «Sin dato» si no la hay; peor nivel de fidelidad | Totales inventados: si falta el peso de una pieza, no se suma y se dice |
| Compartir | Enlace con el montaje; si hay piezas «sin verificar», el enlace las marca | Datos personales |

## 4. Estados
Hoja de estados (común a las tres propuestas): `docs/informes/banco-propuestas/capturas/estados.png`.

| Estado | Qué dice y qué ofrece |
|---|---|
| **Vacío** | «Tu réplica está lista. Elige una ranura para empezar: la óptica es lo más habitual.» + botón «Elegir la óptica». Los nodos «+» discontinuos marcan las ranuras vacías |
| **Cargando** | Cargador del sistema (5 bolas de 6 mm) con «Cargando el catálogo de piezas…», anunciado con `role="status"`. Plano y lista salen primero; las piezas, cuando llegan. Movimiento reducido: lleno y quieto |
| **Error** | «No hemos podido cargar las piezas. Tu montaje está a salvo en este navegador.» + «Reintentar» (principal) y «Seguir con lo que hay». Nada se pierde |
| **«No sé»** | Veredicto «Sin datos suficientes» con borde discontinuo, motivo concreto («la ficha del fabricante no dice cómo se monta (interfaz de montaje)»), fuente con fecha, confianza baja, lo que sí sabemos y lo que falta. Acciones: «Ver las 3 que sí encajan» (principal) y «Montar sin verificar» (queda marcada así en el montaje y en el enlace). **Nunca se pinta de verde** |
| **Sin vistas disponibles (3D)** | El botón 3D se ve, está desactivado (`aria-disabled`) y dice por qué: «3D no disponible: 0 de 4 piezas (réplica incluida) tienen modelo 3D». No se oculta: así se entiende lo que viene |
| **Ranura** | Vacía (+), montada (✓), con adaptador (⇄), sin datos (?), bloqueada (candado, con la regla: «antes monta una óptica») y de serie (·). Icono, forma del borde y texto distintos: el color nunca es el único portador |
| **Pieza sin ilustración** | Marcador T0 (ver §6) |

## 5. Veredictos y lenguaje
Se usan los del sistema (`InsigniaCompatibilidad`): **Compatible**, **Con adaptador**, **Incompatible**, **Sin datos suficientes** (y «Requiere ajuste», cuando el motor lo emita). Cada veredicto lleva **motivo, fuente con fecha y confianza**. El motivo está escrito para una persona: «No encaja directo: tiene la huella de montaje «RMR» y tu ranura es Picatinny. Con una montura de huella RMR a Picatinny sí encaja», no «interfaz `huella-rmr` ≠ `picatinny-mil-std-1913`».

Reglas de redacción: frases cortas; vocabulario de airsoft correcto (réplica, ranura, raíl, montura, óptica); sin ids ni nombres de columna; el «no sé» empieza por «No sé si encaja:» y dice **qué falta**; los errores dicen qué hacer. Los nombres de ranura salen de docs/03 §3.1 en lenguaje de usuario (Óptica, Aumento, Linterna, Empuñadura delantera, Bocacha, Cargador, Pistolete, Culata).

## 6. Profundidad en 2D y 3D con lo que hay, y cómo se añade material

### 6.1 Receta de profundidad 2D (requisito de Javi)
Funciona hoy, con CSS y SVG sobre un plano T0, y se conserva cuando lleguen los renders:
1. **Capas reales, de atrás adelante**: suelo, fondo (cargador y culata, la cara más lejana), cuerpo, guardamanos y receptor, raíles, piezas montadas, vista previa y nodos. Cada capa solapa a la anterior.
2. **Una sola luz**, la del flexo (`--luz-flexo`, arriba a la derecha). Todas las sombras caen hacia **abajo a la izquierda**, con más desplazamiento y desenfoque cuanto más cerca del usuario (`drop-shadow` de 2 a 5 px según la capa; las piezas montadas, 5 px).
3. **Sombra de contacto** bajo cada capa y **sombra del plano en el suelo** (elipse desenfocada).
4. **Grosor de línea** mayor en lo cercano (1,9 frente a 1,2) y **rayado** sutil como volumen.
5. **Lámina de papel elevada** sobre la mesa (`--sombra-elevada`), con marcas de registro.
6. Las piezas montadas llevan **cara lateral** (un volumen extruido a la izquierda y abajo), no un rectángulo plano.
7. Movimiento: la pieza «aparece» desde arriba 6 px en 320 ms; con `prefers-reduced-motion`, fundido de ≤ 120 ms.

Cuando haya renders por pieza y ángulo (ADR-0009), cada capa cambia de contenido y la receta se queda. Cuando una vista 3D esté disponible, usa los mismos presets de luz (docs/03 §8) con la misma dirección.

### 6.2 Escala honesta
Un plano T0 no tiene medidas de la réplica (ADR-0011). La escala sale de lo único que **sí tiene fuente**: la ranura Picatinny mide 10,01 mm (`catalogo/interfaces.json`, confianza media). La lámina dice «Escala: ranura Picatinny = 10,01 mm» y las piezas con cota publicada se dibujan a esa escala. El cuerpo de la réplica se rotula «Plano ilustrativo, sin cotas de la réplica».

### 6.3 Pieza sin ilustración todavía
- **Marcador T0**: rectángulo discontinuo y rayado, **a la escala de la cota publicada** (por ejemplo 69,9 mm de largo para la Holosun HS515GM, ficha del fabricante) o, si no la hay, tamaño genérico con la leyenda «sin medida publicada». Si no hay altura, el volumen lo dice (borde inferior discontinuo).
- En el plano es un **volumen con el nombre de la pieza**; en las listas, una miniatura con «Sin ilustración» y la cota.
- **Nunca** una foto, un dibujo inventado ni un icono que simule la pieza real.
- Se sustituye pieza a pieza al llegar material (foto con licencia T1, modelo T2/T3), subiendo el nivel visible sin cambiar la interfaz.

### 6.4 Reglas de vista (ADR-0009 y 0016)
- **2D** siempre disponible. **3D** solo si **todas** las piezas montadas (réplica incluida) tienen modelo. Nunca se mezclan en la misma vista (Javi, 19-11-2026).
- Si el 3D no está disponible, el botón 3D sigue visible y desactivado con el motivo. Si pasa a estarlo (por quitar la pieza que lo impedía), un aviso lo dice: «Ya puedes ver tu montaje en 3D».
- Cada pieza lleva su insignia de fidelidad; el resumen muestra el **peor** nivel de las piezas visibles.

## 7. Teclado, deshacer y rehacer, foco y accesibilidad (WCAG 2.2 AA)
- **La lista de ranuras y de piezas es la fuente de verdad**; el plano es un complemento. Todo lo que se puede hacer en el plano se puede hacer con la lista, sin arrastrar (2.5.7).
- **Atajos**: `↑` `↓` cambian de ranura; `Intro` abre la ranura; `Tab` recorre piezas y botones; `Esc` cierra la vista previa; `Ctrl+Z` deshacer; `Ctrl+Mayús+Z` rehacer; `L` alterna plano y lista; `?` muestra los atajos. Los atajos de una letra se pueden desactivar (2.1.4).
- **Deshacer antes que confirmar**: montar, quitar y aceptar un adaptador se deshacen; no hay diálogos de confirmación. Los botones «Deshacer» y «Rehacer» están siempre visibles y tras cada acción un aviso `aria-live` dice qué cambió («Añadida la Holosun HS407C-X2 y la montura. Deshacer»).
- **Foco**: anillo naranja de 2 px siempre visible; al montar, el foco pasa a la ranura siguiente; al cerrar la vista previa, vuelve al botón que la abrió.
- **Objetivos ≥ 44 × 44 px**; contraste AA en todos los pares (los de los tokens ya lo comprueban `contrast.ts`); estado nunca solo por color.
- **Lector de pantalla**: el plano tiene descripción textual del montaje («Montado: Óptica: Holosun HS515GM; Linterna: Streamlight TLR-1 HL») y los veredictos compactos llevan motivo, fuente y confianza ocultos visualmente.
- **Movimiento reducido** y zoom al 200 % sin pérdida de función. Móvil aparcado: cuando Javi lo reabra, la réplica va arriba, las ranuras en lista y el cajón como hoja inferior (docs/02 §6).

## 8. Versión incrustable (ADR-0015)
- **Tamaño variable** dentro del iframe: el Banco usa `container-type: inline-size` y se reorganiza según el ancho **de su contenedor**, no de la ventana. A ≤ 1000 px: se ocultan las etiquetas del plano (la lista las sustituye), el cajón o panel pasa a una columna de 21–22 rem y los filtros secundarios se recogen. La altura la comunica el mensaje `resize`.
- **Tema del socio**: solo se sobrescribe una **lista blanca** de variables (`--laton` y `--laton-claro`, el color de acción). Cada acento se **valida por contraste** antes de aceptarse: texto oscuro sobre acento ≥ 4,5:1 y acento sobre la lámina ≥ 4,5:1. El prototipo usa `#5FC4B8` (9,0:1 y 7,9:1).
- **Sin cabecera ni portada**; sin cookies ni rastreadores; sin precios ni botones de compra propios (los pone el socio con su SKU).
- El prototipo `tienda.html` de cada propuesta incrusta el Banco con un `<iframe>` real dentro de una tienda ficticia y neutra, sin logos ni marca.

## 9. Datos de ejemplo usados en los prototipos (y sus límites)
Todo sale de `catalogo/semilla-m4-tanda1.json` (datos de ejemplo, consulta del 15-12-2026), marcado con la banda «Datos de ejemplo» en cada página:
- **Réplica base**: APS M4 CQB Style Kompetitor Black (ficha de APS: guardamanos RIS con 4 raíles; peso 2,8 kg; longitud **sin dato** porque la ficha no lo aclara).
- **Compatible**: Holosun HS515GM, HS510C, Vector Optics Scrapper 1x22 (Picatinny), Holosun HM3X (aumento) y Streamlight TLR-1 HL (linterna).
- **Con adaptador**: Holosun HS407C-X2 (huella RMR, la ficha dice que va aparte).
- **Sin datos**: Vortex SPARC II y Crossfire (la ficha no indica interfaz) y Holosun HS407K-X2 (huella K sin montura conocida en el catálogo).
- **Honestidad**: la semilla **no tiene adaptadores ni montajes por ranura**. La montura se muestra como «tipo de pieza, sin ficha todavía» (sin marca ni modelo); la regla de «ranura bloqueada» es un ejemplo de interfaz, no un dato; las confianzas «media» reflejan que la norma Picatinny sigue pendiente de fuente primaria (ADR-0016 §6).

## 10. Qué NO lleva el Banco v1
Precios, stock, tiendas ni «dónde comprar» (B8, después y sin precio); estadísticas de videojuego; renders ni fotos de terceros; cuentas ni «Taquilla»; optimizador de compra; piezas de plataformas distintas de la elegida; ranuras dinámicas de segundo nivel más allá de lo necesario para la óptica y el aumento; móvil (aparcado).

## 11. Las tres propuestas
Ver capturas en `docs/informes/banco-propuestas/capturas/` (1440 px). Los prototipos se abren con `docs/informes/banco-propuestas/<a|b|c>/index.html`; se regeneran con `node docs/informes/banco-propuestas/generar.mjs`.

| | **A · Banco de trabajo** | **B · Pasos guiados** | **C · Lienzo flotante** |
|---|---|---|---|
| Idea | Réplica al centro, lista de ranuras a la izquierda, cajón de piezas a la derecha (docs/03 §2) | Cinco pasos; plano grande fijo a la izquierda y un solo paso a la derecha | Plano a pantalla completa; paneles flotantes; el veredicto sale del nodo con una línea guía |
| Capturas | `a-principal`, `a-no-encaja`, `a-no-se`, `a-embed` | `b-principal`, `b-no-encaja`, `b-no-se`, `b-embed` | `c-principal`, `c-no-encaja`, `c-no-se`, `c-embed` |
| **Gana** | Todo a la vista a la vez; el más fiel a lo diseñado y a las referencias de gunsmith (nodos, lista, cajón); eficiente para quien ya sabe | El más **intuitivo**: siempre se sabe dónde se está y qué sigue; el veredicto y la acción principal van juntos; escala bien al iframe estrecho y al móvil futuro; resumen «Tu montaje ahora» | El más **vistoso**: el plano es protagonista y el veredicto aparece pegado a la pieza; estantería de piezas como en La Armería |
| **Pierde** | Tres columnas apretadas: el plano queda pequeño y el cajón hay que desplazarlo para ver el resto; en el iframe hay que renunciar a etiquetas | Más pasos que ver; quien ya sabe tiene un recorrido más largo; ocupa dos zonas con scroll propio | Paneles que se tapan entre sí con ventanas pequeñas; la línea guía exige coordenadas fijas (frágil al incrustar); más difícil de hacer accesible por teclado; las piezas del final quedan fuera de la estantería sin desplazar |
| Clics a la primera pieza | 4 | 4 (más «Siguiente») | 4 |
| Móvil futuro | Hoja inferior para el cajón: natural | El más natural (ya es lineal) | El más costoso |
| Embebido en 940 px | Bueno (ranuras en fila, plano + cajón) | Muy bueno (pasos compactos, panel de 22 rem) | Bueno (veredicto a la derecha, estantería bajo el plano) |
| Riesgo | Se parece a un panel de administración | Parece un asistente de compra, no un banco de taller | Mucho «wow» a costa de claridad |

### Revisión de diseño (`critico-diseno`) y estado honesto
Aplicado tras la revisión: sombra de la lámina (cae abajo a la izquierda) y luz del flexo, fuera la sombra de suelo, volumen de las piezas en vista previa elevado, botón 3D claramente desactivado, medidor de confianza en `--cota`, fechas sin partir, cabecera menos pesada, chips compactos sin borde.

**Pendiente y reconocido** (no se esconde):
- **La silueta del M4 sigue siendo mejorable**: proporciones de receptor, guardamanos y cargador, y falta de detalle (guardamonte, palanca, ventana, culata telescópica). Hay que trazarla en línea fina sobre referencias internas (fotos que aporta Javi). La profundidad por sombras es más visible, pero con esta silueta el conjunto aún tiene aire de plano esquemático simple.
- Embed de A: las etiquetas se ocultan y el pie se recorta en alturas bajas. Embed de B: sobran «Plataforma» y «Réplica» cuando la tienda ya fija el SKU.
- C: la línea guía cruza la caja del aumento (debe ir en codo con halo) y la estantería debe dibujar una regla a escala común por pieza, con botones de desplazamiento.
- Las alturas de los marcadores T0 salen de las cotas publicadas en la ficha (donde existen); si se prefiere, alto fijo igual para todos.

### Recomendación
1. **C como dirección visual**: la más cercana a un banco de taller con gunsmith; el veredicto pegado al nodo explica sin cambiar de contexto y su embed es el que menos se corta. Condiciones: conservar la lista de ranuras con la pieza montada (de A), las filas «Probar» (de B) y el modo «Ver como lista» como equivalente accesible por teclado.
2. **B como plan de reserva y base del móvil** y del embed estrecho: el más intuitivo y el más fácil de hacer accesible; en tiendas, sin los pasos de plataforma y réplica.
3. **A**: la más segura y la más cercana a docs/03, pero comprime justo la elección de piezas.

Decide Javi. Antes de construir, rehacer la silueta con referencias y cerrar los pendientes de la opción elegida.
