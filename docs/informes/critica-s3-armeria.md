# Crítica de diseño · Fase 1 S3 «Interacción» de La Armería (02-12-2026)

Revisión de `critico-diseno` sobre la rama `feat/armeria-s3-interaccion` (commit `caf3a16`), solo escritorio a 1440 px.

**Material revisado**
- Las 40 capturas de `docs/informes/capturas/fase-1-s3/`.
- Documentación: docs/02 §3 y §4, ADR-0002, ADR-0010, `s3-estado.md` y la referencia `ref-08`.
- Código: `intro.ts`, `linterna.ts`, `director.ts`, `useArmeria.ts`, `armeria.css` (bloque S3) y `nivel-b/compositor.ts`.
- La build servida en local (puerto 4388) e inspeccionada con el MCP de Playwright para medir tiempos, el degradado de la cabecera, los estados de los botones y la resolución del póster.

**Nota: 6,5 / 10.** El autor se pone 7,5.

**Lo que sostiene la nota:**
- La sala en reposo del nivel B tiene atmósfera de verdad: luz cenital fría, flexo cálido, penumbra legible y ladrillo.
- La ingeniería es seria: CSP con hash, telón antes de hidratar, la intro nunca bloquea el teclado, movimiento reducido bien resuelto, 60 FPS, axe limpio y lógica pura con tests.

**Lo que la baja:** los tres momentos que esta rebanada tenía que convertir en «wow» no llegan.
- **Intro**: dura más de 3 s y, en una primera visita real, saldrá casi siempre en su versión pobre.
- **Linterna**: casi no se ve, salvo sobre superficies claras.
- **Apertura**: es un zoom, con texto encima de texto en la cabecera y rótulos cortados.

---

## Bloqueante

### B1 · La intro pasa de 3 s y, en la primera visita real, la hará el póster con un barrido
**Dónde:** `useArmeria.ts` (fases `esperando` → `escena` | `poster`), `intro.ts` (`ESPERA_ESCENA_MS = 1200`) y `armeria.css` (`.armeria[data-intro="poster"] .armeria__telon`).

**Qué falla:**
1. **Duración percibida.** El telón negro aparece en el primer pintado. Después hay que esperar a que hidrate la isla, luego hasta 1,2 s a que el nivel B esté listo y, por último, 2,9 s de intro. En local medí `esperando → escena` a los **1.171 ms** de navegar, así que la sala no termina de aparecer hasta **unos 4,1 s**. docs/02 §3.2 pide «3 s como máximo».
2. **Qué variante se ve.** B llegó a 29 ms del corte en localhost y con caché. En una primera visita real (caché fría, 1,13 MB de pases) **casi nunca llegará a tiempo**, así que la intro de primera visita (la única) será la del póster.
3. **Qué se ve en el póster.** No es un encendido de tubos sino un **barrido lateral** de un degradado negro de borde blando (capturas `poster-intro-0900ms` y `-1700ms`). Parece la transición de una presentación, no luz. A 250 ms (`poster-intro-0250ms`) el escenario es una losa plana de `--negro-pavonado`, entre la cabecera y la barra de zonas encendidas. Parece contenido roto, no una sala a oscuras.

**Por qué importa:** es el único momento que justifica la escena. Docs/02 lo define como «entras a oscuras… las luces se encienden» y el criterio de aceptación es el «wow» en la primera visita. Ahora mismo el visitante más valioso (el nuevo) recibe la peor versión y espera más de lo prometido.

**Arreglo:**
- **Un solo reloj desde el primer pintado.** La intro empieza en t = 0 con el póster y, cuando B esté listo, entra **en el mismo instante del guion** con un fundido de `--duracion-micro`. Así deja de haber «esperando» y la duración total es de 2,9 s desde que se pinta la página. `Director` ya es determinista por `t`: basta con arrancarlo con el `t` que lleve el póster.
- **Intro del póster hecha con luz, no con un telón.** Dos capas: una «sala apagada» horneada (solo el residuo de rótulos y ambiente; al ser casi negra, pesa unos 20–40 KB en WebP) y el póster encendido. Encima, una máscara por cuerpo cuya opacidad sigue `curvaArranque()`, con su destello, su valle y su rampa. Las curvas ya existen en `director.ts`: hay que exportarlas como `@keyframes` (o aplicarlas por CSSOM, como el resto). Con ese destello cada cuerpo parpadea como un tubo; el borde blando del barrido desaparece.
- **Medirlo**: con `performance.mark('armeria:sala-visible')` al terminar la intro, presupuesto de 3 s o menos desde la navegación, comprobado en el e2e. El LCP de 1,8 s que da Lighthouse se mide sobre el póster tapado por el telón y no refleja lo que ve el usuario.

### B2 · Al abrir un módulo, los rótulos de la sala se meten debajo de la cabecera y chocan con su texto
**Dónde:** `armeria__cabecera`. Su fondo, medido en vivo, es `linear-gradient(rgb(8 12 15 / .94) 55%, transparent)` sobre 100,5 px de alto: opaco hasta 55 px y transparente a los 100 px.

**Qué falla:** con el acercamiento ×1,6, los rótulos y las cotas de los otros módulos suben a la franja de 55–100 px, que es transparente.
- En `b-apertura-accesorios-viaje.png`, «CATÁLOGO 2 700 mm» se pinta **encima** del lema «Todo el mercado del airsoft en tu banco de trabajo.».
- En `b-apertura-accesorios.png` y `poster-apertura-accesorios.png` asoman fantasmas «AR» y «VI» detrás de «RÉPLICAS REALES: PRÓXIMAMENTE» y del botón «Monta tu réplica».

**Por qué importa:** texto sobre texto en la franja más visible de la página y en el flujo principal (abrir un módulo). Ningún producto premium lo pasa.

**Arreglo (los dos juntos):**
- La cabecera opaca en toda su altura: `--negro-pavonado` al 94 % hasta el 100 %, con un desvanecido aparte de `--espacio-2` (8 px) por debajo del borde.
- Con `data-abierta="true"`, los rótulos y las cotas de la sala que **no** pertenecen al módulo abierto pasan a `opacity: 0` en `--duracion-panel` con la curva `--curva-mecanica` (véase I2).

---

## Importante

### I1 · La apertura es un zoom: el compactus no se abre
**Dónde:** `apertura.ts` y las capturas `b-apertura-*`.

**Qué falla:** la cámara avanza y se acerca. No se mueve ningún cuerpo, no hay pasillo que se abra y la fila de tubos que «sube» no se distingue en ninguna captura.

ADR-0002 acepta la apertura simulada en B, pero esta rebanada hace de B **el** nivel de escritorio, porque A no está vivo. Así, en escritorio, el gesto de identidad del producto (ref-08: los cuerpos que ruedan sobre los raíles) **no existe en ninguna parte**.

**Por qué importa:** sin raíles, la sala es una estantería bonita con un zoom de galería. El compactus es lo que la hace memorable.

**Arreglo dentro de B, en 2,5D y sin three.js:**
- **Horneado:** cada uno de los tres cuerpos como capa RGBA (luz y profundidad), más un fondo «sin cuerpos» (pared, suelo y raíles).
- **Compositor:** desplaza en horizontal los cuerpos que no se abren, unos 300–420 px a 1440 de ancho, con `--duracion-escena` y la curva `--curva-pesada`, y abre el pasillo del elegido. La cámara avanza a la vez, como mucho ×1,3.
- **Coste estimado:** de 3 a 4 pases WebP más, dentro del presupuesto de 4 MB (hoy son 1,13 MB).
- **Con movimiento reducido:** el pasillo aparece abierto con un fundido de 120 ms.

### I2 · Al acercarse, los rótulos crecen ×1,6 y quedan cortados en el borde de la hoja
**Dónde:** las capturas `b-apertura-tiendas`, `b-apertura-replicas`, `b-reducido-apertura` y `poster-apertura-tiendas`.

**Qué falla:**
- «MERCADO», «TIENDAS» y «TAQUILLA» pasan a medir unos 32 px en negrita y **superan al título de la hoja**, «Mostrador de tiendas». La jerarquía se invierte justo cuando el foco debería ser la hoja.
- Quedan trozos cortados por la hoja: «ABLÓN», «UALES», «M», «T», «IA», «TALL», «VITR» y «BANCO DE ▯».

**Arreglo:**
- Los rótulos de los demás módulos, a `opacity: 0` (igual que en B2).
- El del módulo abierto, contraescalado: `scale(min(1.15, 1 / zoom))`, de modo que nunca supere el tamaño del título de la hoja (`--texto-xl`).
- Las cotas «2 700 mm» se desvanecen con los rótulos.

### I3 · La hoja no espera a la cámara
**Qué falla:** en los fotogramas «viaje» la hoja ya está entera mientras la cámara aún se mueve. Las dos animaciones compiten y el viaje pierde sentido. Docs/02 §3.2 describe primero el avance y después el paso a la sección.

**Arreglo:**
- La hoja entra a los 420 ms del viaje (60 % de `--duracion-escena`), con `--duracion-panel` y `--curva-mecanica`, y una traslación de 16 px (`--espacio-4`) desde su lado.
- El foco se mueve a la hoja al terminar su entrada, no antes.
- Con movimiento reducido, la hoja aparece con un fundido de 120 ms, como hasta ahora.

### I4 · La linterna casi no se ve (B y póster) y en el póster es prácticamente nula
**Dónde:** `compositor.ts` (solo luz difusa: `albedo * lambert * cono * …`) y `armeria.css` (`.armeria-poster__linterna`, degradado de `--hueso` en modo de fusión `overlay`).

**Qué falla:**
- **En B**, la luz solo multiplica el albedo. Sobre maletines negros, de albedo ≈ 0,03, no puede verse por mucha fuerza que tenga. En `b-linterna-teclado-accesorios` frente a `b-linterna-teclado-apagada`, la diferencia es casi imperceptible. Solo «funciona» sobre el panel perforado (`b-linterna-banco`), y ahí aparece como un disco frío de borde duro.
- **En el póster**, el modo `overlay` sobre tonos casi negros no hace nada: `poster-linterna-banco` es indistinguible de `poster-reposo-penumbra`.
- **El comentario de cabecera de `linterna.ts` describe otra implementación** («descubre el póster horneado con «Más luz» en un círculo suave»), que es justo la buena.

**Por qué importa:** la linterna es la segunda promesa de docs/02 §3.2 («revela detalle»). Si no se ve, el botón «Linterna» encendido por defecto promete algo que no ocurre.

**Arreglo:**
- **B: añadir un término especular.** El plástico negro se lee por sus brillos, no por su difuso. Por ejemplo, Blinn-Phong con F0 = 0,04, exponente de 24 a 48 según el material (una constante por material o un pase de rugosidad de 8 bits) y Fresnel de Schlick. Además, `LINTERNA.borde` de 0,09 a 0,14 rad, para quitar el disco duro.
- **Póster:** sustituir el `overlay` por la variante «Más luz» del póster ya horneada, mostrada con `mask-image: radial-gradient(circle 16cqmin at var(--linterna-x) var(--linterna-y), #000 0 30%, transparent 100%)`. Se carga de forma diferida con el primer `pointermove` (unos 180 KB). Así es luz horneada de verdad, coherente con B, y se corrige de paso la discrepancia con el comentario.
- **Teclado:** con zona enfocada, el cono se ajusta al rectángulo de la zona (radio igual a la mitad de su diagonal) y la fuerza se multiplica por 1,5. Que se note sin ratón.

### I5 · En la intro de B, los rótulos se encienden antes que la sala y el logo no se estampa
**Dónde:** `director.ts`. Los rótulos suben al 85 % con el primer tubo; `marca` sube a 1,8 a los 2,5 s, pero en `EscenaB.tsx:232` se suma a **todos** los rótulos.

**Qué falla:**
- En `b-intro-0250ms` todos los rótulos están encendidos sobre una sala negra: parecen etiquetas de interfaz flotando en el vacío, y se pierde el «entras a oscuras».
- El clímax que pide docs/02 («el logo se estampa en el rótulo») no existe. No hay marca en la sala: la cabecera central dice «TALLER». El «estampado» es un destello global de todos los rótulos que no se distingue en `b-intro-2500ms`.

**Arreglo:**
- Rótulos **por cuerpo**: cada uno sigue la `curvaArranque` de su propio tubo. Hacen falta tres canales en el pase `rotulos` o tres máscaras.
- Un estampado real del logo a los 2,5 s, con un solo golpe (WCAG 2.3.1). Dos opciones:
  - Dentro de la sala: la cabecera central lleva la marca (texto de `brand.ts` a plantilla).
  - Más barata: el logotipo HTML de la cabecera entra con `clip-path: inset(0 100% 0 0)` → `inset(0)` en 120 ms y un pulso de `GLOWS.rotulo` de 250 ms.
- Ninguna de las dos lleva logos de terceros.

### I6 · El botón «Saltar intro» está mal situado y pesa más que la acción principal
**Dónde:** `.armeria__saltar-intro` (centrado en la cabecera).

**Qué falla:**
- Medido en vivo: la nota termina en x = 606 y el botón empieza en x = 620, con **14 px de separación**. Se lee como parte del grupo de la nota.
- Es una placa con borde y dos líneas, que durante la intro compite con «Monta tu réplica».

**Arreglo:** sacarlo de la cabecera y ponerlo en la esquina inferior derecha del escenario, donde la gente busca «Saltar intro»:
- `right: var(--espacio-6)`, con su borde inferior a `--espacio-6` (24 px) por encima de la barra de zonas;
- en una sola línea: «Saltar intro · cualquier tecla», con `--texto-xs` y `min-height: var(--objetivo-tactil)`;
- borde `--trazo-fuerte`, fondo `--carbon` al 85 % y entrada con fundido de `--duracion-componente` 300 ms después de empezar la intro, para que no aparezca antes que la sala.

### I7 · El botón «Linterna» pulsado usa latón y un color fuera del sistema
**Medido:**
- Linterna pulsada (`aria-pressed=true`): fondo `rgb(67 71 66)`, sacado de un `color-mix`, no de un token; borde `--laton` y texto `--laton-claro`.
- «Monta tu réplica»: fondo `--laton`.

**Qué falla:** con la linterna encendida por defecto, la cabecera muestra siempre dos controles de latón juntos. ADR-0010 reserva el latón para la acción y el precio, y un interruptor no es la acción principal.

**Arreglo:**
- Estado pulsado: fondo `--grafito`, borde `--trazo-fuerte` y texto `--hueso`, más un cambio de icono (linterna con haz o sin él) para no depender solo del color.
- El estado no pulsado se queda como «Más luz».

### I8 · La respuesta al pasar el puntero cambia entre póster y B
**Qué falla:**
- **El póster** dibuja un recuadro discontinuo en `--cota` y baja con fuerza los rótulos del resto. Ese recuadro **se queda durante la apertura** (`poster-apertura-accesorios`, `poster-apertura-tiendas`) y parece una selección de un programa de edición.
- **B** no dibuja recuadro y oscurece muy poco (tubos de 0,34 a 0,18). Docs/02 pide que «el resto de la sala baje un poco».

**Arreglo:**
- Un solo lenguaje para los dos niveles. Al pasar el puntero, luz: el tubo y el rótulo del módulo, y el resto un poco más oscuro. En B, `resto` a 0,12 y `ambiente` al 85 % mientras haya una zona activa.
- El recuadro en `--cota`, solo para el foco de teclado (`:focus-visible`) y en los dos niveles.
- Con `data-abierta="true"` no se dibuja ningún recuadro.

### I9 · El acercamiento se verá blando en pantallas de alta densidad
**Medido:**
- Póster: `poster-1920.webp`, a 1.591 px CSS de ancho a 1440. Con ×1,6 son unos 2.546 px CSS: se amplía 1,33× en DPR 1 y 2,65× en DPR 2.
- Pases de B: 2.560 px de ancho, ampliados unas 2× en DPR 2.

**Por qué importa:** el público con portátiles de gama alta (DPR 2) es justo el que dice «wow». Las capturas en DPR 1 lo esconden.

**Arreglo:**
- Capturar la apertura con `deviceScaleFactor: 2`.
- Si se ve blanda, una de dos: acercamiento máximo ×1,3 (con I1 hace falta menos), o pases de 3.840 px solo en escritorio con DPR ≥ 2 (entra en el presupuesto de 4 MB).

---

## Pulido

- **P1 · La intro se marca como vista antes de verse.** `marcarIntroVista` se llama al hidratar (`useArmeria.ts:79`). Si el visitante cierra o cae a un nivel sin intro en el primer segundo, nunca la verá. Hay que marcarla al terminar o al saltarla.
- **P2 · El reloj de la intro de B es el de `requestAnimationFrame`.** En el navegador del MCP, sin pintar, la intro seguía en `escena` a los 12 s. Para un usuario real no es un fallo: en una pestaña de fondo la intro espera, y eso está bien. Pero el e2e de «final en 3 s o menos» debería medir desde la navegación (con la marca de B1), no desde el inicio de la fase.
- **P3 · Valores sueltos en la linterna del póster** (`16cqmin`, paradas 80/55/18 %). Pasarlos a una constante documentada junto a `LINTERNA`, o a un token de luz.
- **P4 · Fechas sin contexto en la barra de zonas.** Tablón y Tiendas muestran «26 nov» a secas. Mejor «Comprob. 26 nov», con `<time datetime>`, para que se lea como fecha de comprobación (principio 2).
- **P5 · Chips «Familias previstas, sin ficha»** (HI-CAPA, GLOCK, M4, AK) en la hoja del armero. Se ven muy apagados. Si son información y no controles deshabilitados, deben pasar AA (4,5:1); comprobar el contraste real con `contrast.ts`.
- **P6 · El fotograma de 250 ms del póster es una losa plana.** Al menos las carcasas de los tubos al 4–6 % y el grano del compositor, para que se lea como oscuridad y no como contenido sin cargar. Con B1 queda resuelto.
- **P7 · El cono de la linterna de B sobre el panel perforado** se ve frío y de borde duro. Con el borde a 0,14 rad (I4) y un tinte algo más cálido, (1,0; 0,95; 0,88), casa con la de flexo.

---

## Las 3 mejoras de mayor impacto
1. **Intro con un solo reloj, de 3 s o menos desde el primer pintado y hecha con luz en los dos niveles** (B1 + I5): póster apagado y póster encendido, enmascarados con `curvaArranque`, B entrando a mitad de guion y el logo estampado como clímax. Es el «wow» de los primeros 3 segundos y ahora mismo no ocurre.
2. **Compactus que se abre de verdad en B** (I1 + I2 + I3): cuerpos en capas desplazándose sobre los raíles, rótulos ajenos desvanecidos, la hoja después de la cámara y la cabecera opaca (B2). Convierte un zoom en el gesto de la marca.
3. **Una linterna que se vea** (I4): especular en B y póster «Más luz» enmascarado en la alternativa ligera, con el teclado ajustado a la zona.

## Qué haría falta para un 9
- Las tres mejoras anteriores, más B2, I6 e I7.
- Capturas en DPR 2 sin blandura (I9).
- Un mismo lenguaje al pasar el puntero en los dos niveles (I8).
- La marca `armeria:sala-visible` en 3 s o menos en el e2e.

Con eso, la base actual (sala en reposo, accesibilidad, rendimiento y honestidad de datos con fecha y DEMO) sostiene sin problema un 9.

---

### Notas de la revisión
- El servidor que arrancó esta revisión (puerto 4388) está parado. En el equipo siguen activos un `wrangler dev` y dos `workerd` del mismo worktree en el **puerto 4399**: no los arrancó esta revisión y no se han tocado.
- El navegador del MCP tenía abierta otra página (puerto 4411) al empezar. Se usó para esta revisión y se dejó en `about:blank`.
