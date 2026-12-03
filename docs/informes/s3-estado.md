# Fase 1 · S3 «Interacción»: estado tras la crítica y la auditoría (02-12-2026)

Rama `feat/armeria-s3-interaccion`, creada desde `origin/feat/armeria-s2-modulos`. Ya aplica todo lo bloqueante e importante
de `critica-s3-armeria.md` (nota de partida 6,5/10) y de `auditoria-rendimiento-s3.md`. Solo escritorio a 1440 px.

Está pendiente de una segunda revisión de `critico-diseno` y `auditor-rendimiento` y del OK visual de Javi.

**Sobre main (03-12-2026).** Rama `feat/armeria-s3-sobre-main`, creada desde `origin/main`, que ya tiene S1, S2 (#81) y C2 (#82). Lleva los commits de S3 (cherry-pick) y una reconciliación con main:
- **Hoja perezosa, foco y presupuesto**: se queda la versión de main (`lazy`, foco de la hoja al montarse y exclusión de `Hoja.*.css`). S3 añade la precarga en reposo y al apuntar o enfocar la barra de zonas.
- **Núcleo/sistema**: el resto del sistema de diseño (`componentes`, `controles`, `datos`) se pide con la hoja mediante `<link>` (`estilos-sistema.ts` y `hoja-sistema.css`). Si la hoja lo importara, Astro lo subiría al `<head>` de la portada.
  - CSS que enlaza la portada: Base 7,3 + La Armería 3,3 + `Hoja.css` 2,2 KB gz. Este último ya lo enlazaba main: la hoja perezosa de #81 no evita que su CSS vaya en el `<head>`.
- **Presupuestos por ruta**: los de la portada mantienen la exclusión `!Hoja.*.css`.
- **Vistas horneadas**: va el conjunto que aprobó Javi en las capturas de la S3, `67ce0c7c7df2`. Son los 16 archivos de `assets-src/vistas/armeria/`, con `poster-apagada-1920.webp`, y el manifiesto coincide archivo a archivo con sus SHA-256.
  - Con ese conjunto van también `luz.ts` («Más luz» y resto 0,12) y `glsl.ts` (resplandor de los tubos) de la S3, en lugar de los de main.
  - Main no depende de ningún archivo propio del conjunto `76cca67dafc6`: el de la S3 tiene los mismos 15 nombres más la sala apagada.
  - Javi sube el conjunto a R2 con `pnpm --filter @taller6mm/web vistas:r2`.
  - Si el manifiesto no trae la sala apagada, la intro usa como respaldo el póster oscurecido.
- **e2e**: las pruebas del nivel B se omiten si no hay vistas locales. En el CI no las hay; en este equipo sí, y pasan.
## Crítica de diseño: antes y después

| # | Antes | Ahora |
|---|---|---|
| B1 | La intro esperaba al nivel B: sala visible a ~4,1 s. En la primera visita real la hacía el póster con un barrido de un degradado negro. | **Un solo reloj** desde el primer pintado. El póster la hace en CSS antes de hidratar: la «sala apagada» horneada (16 KB) se retira cuerpo a cuerpo con la curva de arranque de un tubo. B se incorpora en el mismo instante del guion. Dura 2,45 s. La marca `armeria:sala-visible` cae a **2,53 s desde la navegación** (B) y **2,53 s** (póster); presupuesto 3 s. La intro se marca como vista solo al terminarla o saltarla. |
| B2 | Cabecera con degradado: los rótulos asomaban bajo su texto al acercarse. | Cabecera **opaca** (`--negro-pavonado`) con 8 px de desvanecido. Con una hoja abierta, en B el resto de la sala baja al 50 % y los rótulos ajenos al 35 %; en el póster, sombra del 35 %. |
| I1 | Apertura = zoom. | Coreografía más rica sin capas nuevas, porque los cuerpos en capas exigen rehornear con Cycles. La cámara avanza 700 ms, la fila de su tubo sube, el resto baja, los rótulos ajenos se apagan y la hoja entra después. **Los cuerpos rodando sobre sus raíles siguen sin hacerse** (rehorneado por cuerpo o nivel A). |
| I2 | Zoom ×1,6: rótulos más grandes que el título de la hoja y cortados. | **Zoom máximo ×1,3** y rótulos ajenos atenuados. |
| I3 | La hoja entraba a la vez que la cámara. | La hoja entra al **60 % del viaje** (420 ms); el foco llega al terminar de entrar y no se roba si ya se ha movido. Con movimiento reducido, fundido de 120 ms. |
| I4 | Linterna casi invisible: en B solo difuso, en el póster `overlay`. | En **B**, brillo especular (Blinn-Phong con Fresnel, F0 = 0,04), cono de 0,14 rad y tinte cálido; el plástico negro ya se lee. En el **póster**, el «Más luz» horneado enmascarado. Con **teclado**, el cono abarca la zona enfocada y alumbra ×1,5. |
| I5 | Los rótulos se encendían antes que la sala y el logotipo no se «estampaba». | Los rótulos de **cada cuerpo** siguen a su tubo (B y póster). El logotipo de la cabecera se **estampa** a los 2,05 s (aparece de izquierda a derecha en 120 ms y da un solo golpe de resplandor de rótulo). |
| I6 | «Saltar intro» en la cabecera, de dos líneas, a 14 px de la nota. | En la **esquina inferior derecha** del escenario, en una línea y con borde `--trazo-fuerte`; aparece a los 300 ms. |
| I7 | Linterna pulsada en latón, con un color sacado de `color-mix`. | Pulsada en `--grafito`, `--trazo-fuerte` y `--hueso`, y el icono cambia (con haz o sin él). |
| I8 | El póster ponía un recuadro discontinuo y B solo oscurecía un poco. | **Un mismo lenguaje**: al señalar, el resto baja de luz (B: resto 0,12 y relleno al 85 %; póster: sombra del 35 %). El recuadro de cota es **solo para el foco de teclado**, en los dos niveles (en B lo pinta la capa de zonas por encima del lienzo) y nunca con una hoja abierta. |
| I9 | Sin capturas en DPR 2. | Capturas de la apertura en DPR 2 (`*-dpr2.png`). Con ×1,3 y pases de 2560 en DPR 2 se ven nítidas. El póster en DPR 2 se ablanda algo al acercarse (sale de 2560 px). |
| P1 | La intro se marcaba como vista al hidratar. | Se marca al terminarla o saltarla. |
| P6 | Losa negra a los 250 ms. | Sala apagada con carcasas de los tubos y formas tenues. |
| P7 | Disco frío de borde duro. | Borde de 0,14 rad y tinte (1; 0,95; 0,88). |

## Auditoría de rendimiento: antes y después

| Causa | Antes | Ahora |
|---|---|---|
| CSS de la portada | 16,4 KB gz (todo el sistema de diseño en `Base`) | **10,58 KB gz** en el primer pintado: `Base` (núcleo) 7,31 + La Armería 3,27. `@taller6mm/ui/estilos/nucleo.css` va en la hoja global; `componentes`, `controles` y `datos` van en `styles/sistema.css`, que solo importan `/sistema` (12,8 KB) y la hoja de módulo a demanda. |
| Hoja de módulo | Estática en `Interfaz.tsx` | Con `lazy` y precarga en reposo, al apuntar o al enfocar. Sus estilos se cargan con `<link>` a demanda (`estilos-hoja.ts`). |
| `.size-limit.json` | Una suma global de CSS | Presupuestos **por ruta**: `Base` ≤ 12 KB, portada ≤ 15 KB y `/sistema` ≤ 15 KB. El JS va sin el chunk 3D (`!EscenaA*.js`). Todo en verde: JS 101,3 / 120 KB. |
| Texturas de B | 9 × 2560 × 1440 (~168 MB de GPU) | Se suben a **1920 × 1080** en DPR 1 (2560 en DPR 2) y los pases ligeros (`base`, `rotulos`, `profundidad`) a la mitad. Se reescalan al decodificar, sin tocar los archivos. Memoria estimada: ~75 MB en DPR 1. La transferencia no cambia (1,13 MB). |
| Sin GPU | B se descargaba y atascaba ~4 s | Se detecta el **renderizador por software** (SwiftShader, llvmpipe…) y se queda el póster sin pedir nada. Hay además un **vigía rápido**: menos de 15 FPS en 0,75 s, y al póster. |

## Comprobado
- **`pnpm verify`** en verde: 106 tests de web (más de 30 de la S3), 134 de `ui` y typecheck sin errores.
- **e2e completo**: 129 superados y 21 omitidos (S3 a 390 px).
- **axe** (WCAG 2.2 AA) sin infracciones:
  - durante la intro;
  - con la sala acercada (después de que la hoja termine de entrar);
  - con el nivel B y una hoja abierta;
  - en las ocho hojas de la S2.
- **`pnpm size`** en verde.
- **FPS** (build en workerd, Edge desde Node con la Intel Arc):

  | Nivel | Linterna (FPS, p95) | Apertura (FPS, p95) |
  |---|---|---|
  | B | 60 · 16,8 ms | 60 · 16,9 ms |
  | Póster | 59 · 16,9 ms | 60 · 16,9 ms |

  Sala visible a 2,53 s desde la navegación.
- **Capturas** (54) en `docs/informes/capturas/fase-1-s3/`:
  - `b-*` (nivel B) y `poster-*` (póster);
  - intro a 250, 900, 1.700 y 2.500 ms y al final;
  - linterna con puntero y con teclado;
  - apertura (viaje y final);
  - movimiento reducido;
  - apertura en DPR 2.

## Pendiente o abierto
- **Vistas en R2**: el conjunto de vistas cambia de hash (`67ce0c7c7df2`, con `poster-apagada-1920.webp`). Hay que subirlo al bucket de preview con los comandos de `pnpm --filter @taller6mm/web vistas:r2`. Lo ejecuta Javi.
- **Compactus que rueda**: hace falta rehornear cada cuerpo como capa RGBA, con profundidad y un fondo sin cuerpos (I1), o el nivel A.
- **Margen de la intro**: en el e2e, con muchas pruebas en paralelo, la intro se mide desde el primer pintado (≤ 2,5 s). Desde la navegación se mide en solitario (≈ 2,5 s); con el navegador muy cargado puede pasar de 3 s, por el CSS y las fuentes que bloquean.
- **Póster en DPR 2**: se ablanda algo con la sala acercada (póster de 2560 px). Pósters de 3840 px solo en DPR ≥ 2 entrarían en el presupuesto.
- **Revisión**: segunda pasada de `critico-diseno` y `auditor-rendimiento` (no las lanza este agente) y OK de Javi.
