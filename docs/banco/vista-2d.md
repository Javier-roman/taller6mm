# Vista 2D con profundidad del Banco (B7, parte 2D)

Paquete `@taller6mm/banco-2d` (`packages/banco-2d`). Concreta la vista 2D del [ADR-0016](../adr/0016-banco-v1-vistas-2d-3d-por-disponibilidad.md) §1 sobre el contrato de [B1](contrato.md). Es TS puro: cadenas dentro, cadena fuera; sin DOM, sin reloj, sin azar.

```ts
renderVista2D(snapshot, build, resolverActivo, opciones?) → { svg, pieces, avisos }
```

- `snapshot` y `build` son los tipos del contrato (`CatalogSnapshot`, `BuildTree`), ya validados por quien llama.
- `resolverActivo(slug) → string | null` devuelve la ilustración SVG de una pieza (o de la réplica) si la hay. Solo se le pregunta cuando el catálogo declara `view2d.kind === 'render'`. Lo pone la web con lo que haya publicado; el paquete no hace E/S.
- `pieces[]` va en **orden de lectura** (réplica y luego los nodos del build): `slug`, `nodoId`, `slotKey`, `titulo`, `nivel` (T0–T3), `etiqueta` («ilustrativa», …), `ilustrada`, `bbox` y `capa`. La UI usa `nivel`/`etiqueta` para su insignia y `bbox` para resaltar o enfocar.
- `avisos[]` son datos, no excepciones: plataforma o catálogo distintos, pieza fuera del catálogo, padre inexistente, ranura sin posición en el esquema, índice de raíl fuera del raíl (se acota), solape en la misma ranura, ilustración rechazada, resolutor que falla, perfil genérico.
- Opciones: `tema` (`oscuro` por defecto, penumbra de la Armería según docs/02; `claro` para tiendas; ambos con contraste AA), `idPrefix` (por defecto `b2d-`; evita colisiones entre dos SVG en la misma página), `perfil` (`ar`, `ak`, `generico`; por defecto sale del slug de la plataforma), `leyenda`, `fondo` (`papel` o `transparente`), `accesibilidad` (`imagen` o `grupo`) y `lang`.

## Honestidad (ADR-0011)
- El **nivel** de cada pieza sale de `view2d` en el snapshot, nunca del resolutor: `esquematica` → T0; `render` → su `level`. Y solo se muestra ese nivel si lo dibujado es una ilustración aceptada; si no, la pieza es un **marcador** y es T0.
- El **marcador** es un rectángulo discontinuo, con rayado y el rótulo «sin ilustración todavía» (si cabe sin taparse con otras piezas; la leyenda y el `<desc>` lo dicen siempre). No tiene forma de ninguna pieza: nunca se sustituye por una pieza de otra familia.
- La **silueta** de la plataforma (AR y AK) es un dibujo propio, simplificado y T0 («silueta propia», nunca la de un producto concreto). Una plataforma sin perfil usa zonas neutras con aviso.
- **Cero cotas**: no se dibuja ninguna medida. `railSlotIndex` y las posiciones esquemáticas se convierten a unidades de lámina con un paso nominal (`PASO_RAIL`), nunca a mm; el pie de la lámina dice «Esquema sin cotas».
- Si la build no encaja con el catálogo (otra plataforma, otro `catalogEpoch`, pieza retirada), se dibuja igualmente y se avisa; nunca se inventa.

## Capas y profundidad
Orden de pintado por plano (0 lado lejano, 1 carcasa, 2 guardamanos y piezas del cuerpo, 3 accesorios, 4 ópticas; los hijos van al menos un plano por encima de su padre, tope 6) y, a igualdad, por orden del build. Los cuerpos del tema oscuro son casi negros y los dibuja el filo de luz, no un relleno gris claro. Efectos, con la luz arriba-izquierda:
- **Sombra proyectada** sobre la lámina de la silueta entera (desplazada abajo-derecha) y por pieza en tres elevaciones.
- **Sombra de contacto** bajo las piezas de plano ≥ 3 (el visor «se apoya» en el raíl).
- **Luz de borde** por material (filtro SVG): filo claro en los cantos que miran a la luz y oscuro en los opuestos; degradado propio por material (polímero, aluminio, acero, madera) hecho con tokens.
- **Perspectiva atmosférica**: neblina del color del papel que aumenta hacia la boca; el lado lejano (`rail.side.r`) va detrás, atenuado.
- Todo color sale de `@taller6mm/ui/tokens`. La geometría de las sombras (desenfoque, desplazamiento, opacidad) son constantes con nombre en `render.ts`: candidatas a tokens cuando `packages/ui` tenga tokens de SVG.

## Ilustraciones del resolutor: punto de enganche
`resolverActivo(slug)` es el único enganche para ilustraciones adaptadas de piezas (y de la réplica). Contrato esperado, para quien las prepare:
- **Entrada**: el `slug` estable de la pieza (o de la réplica). **Salida**: `string` con un `<svg viewBox="x y ancho alto">` o `null` si no hay (entonces sale el marcador T0; nunca otra pieza).
- **Ancla y marco**: el `viewBox` define el marco y debe ser el rectángulo ajustado de la pieza **de perfil, mirando a la derecha** (boca a la derecha, luz arriba-izquierda). El renderizador lo encaja en la caja de su ranura con `meet`, centrado; la base de la pieza (la cara que apoya en el raíl o en el cuerpo) va **abajo** del marco para que la sombra de contacto asiente bien. Para la réplica entera, el marco es el del perfil (`caja` en `perfiles.ts`).
- **Capa**: no la decide la ilustración sino la ranura (plano 0-6, ver abajo); el fragmento solo dibuja la figura, sin sombra proyectada ni fondo (los pone el renderizador, así 2D y 3D comparten luz).
- **Nivel**: lo decide el catálogo (`view2d` de la pieza en el snapshot), no el fragmento; con licencia o atribución, las lleva el snapshot.
- **Restricciones**: solo la lista blanca de abajo (formas, degradados, `defs`, `title`/`desc`), colores `#hex` (idealmente de los tokens), sin imágenes ni texto; hasta 40 000 caracteres.
- Cualquier fragmento que no cumpla se rechaza entero y la pieza queda como marcador con un aviso `fragmento-rechazado`.

### Qué se admite
Un fragmento es un `<svg viewBox="…">` (recomendado: dice el marco en que está dibujado) o una lista de elementos sueltos (se asume `0 0 100 100`). Se encaja en la caja de su ranura con `preserveAspectRatio="xMidYMid meet"`. Una ilustración aceptada de una pieza del cuerpo (cargador, culata, empuñadura, guardamanos, boca) **sustituye** la región homónima de la silueta; un marcador no (se superpone y la silueta sigue visible).

### Saneado (lista blanca estricta)
`sanitizeSvgFragment` tokeniza el texto con un parser XML mínimo propio y **re-serializa desde cero**; nunca filtra el texto en su sitio.
- Elementos permitidos: `svg` (solo la raíz), `g`, `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `defs`, `linearGradient`, `radialGradient`, `stop`, `clipPath`, `title`, `desc`.
- Atributos permitidos: geometría numérica, `d`, `points`, `transform` (solo `translate`/`scale`/`rotate`/`matrix`/`skewX`/`skewY`), `fill`/`stroke`/`stop-color` (hex, `none`, `currentColor` o `url(#id)` del propio fragmento), unos pocos enumerados, `id` (con prefijo) y `href="#id"` solo entre degradados. Un atributo inofensivo desconocido se descarta y se cuenta.
- **Se rechaza el fragmento entero** (y la pieza queda como marcador, con aviso) ante: comentarios, CDATA, DOCTYPE, entidades, `script`, `style`, `foreignObject`, `use`, `image`, `a`, animaciones, filtros y máscaras ajenos, cualquier `on*`, `style`, `href` no local, `url()` que no sea `#id` definido en el fragmento, `javascript:`/`data:`, texto suelto, atributos repetidos, `viewBox` inválido o caracteres de control.
- Límites: 40 000 caracteres, 300 elementos, profundidad 10.
- Los textos del snapshot (nombres) se escapan y se recortan a 64 puntos de código; los `id` de la salida llevan siempre el prefijo.

## Accesibilidad
- Raíz `role="img"` con `<title>`/`<desc>` enlazados por `aria-labelledby`; la descripción enumera réplica y piezas **en orden de lectura** con su nivel. Con `accesibilidad: 'grupo'` la raíz es un `group` y cada pieza una `img`.
- Cada pieza lleva `<title>` y `<desc>` (tooltip y lectura por pieza) y atributos `data-pieza`, `data-nivel`, `data-capa` para que la web las enlace con su lista (que sigue siendo la fuente de verdad, ADR-0016 §1).
- Contraste AA en los pares de texto (test con `contrastRatio`). Ningún texto baja de 14 px y los globos numerados se apartan para no taparse entre ellos (tests). No emite ninguna animación: `prefers-reduced-motion` no tiene nada que desactivar; si la web anima (resaltar una pieza), que lo haga con CSS bajo `@media (prefers-reduced-motion: no-preference)`.

## Rendimiento (medido)
Build de 12 piezas: mediana de 1-4 ms en este equipo (presupuesto 8 ms) y SVG de 20-30 KB con ilustraciones de ejemplo (presupuesto 150 KB sin ellas). Un build de 128 nodos no se descontrola (test).

## Pruebas
`pnpm --filter @taller6mm/banco-2d test`: determinismo, una capa por pieza, orden de planos, honestidad del nivel, avisos, cero cotas, AA, prefijo de ids, y propiedades con `fast-check` sobre fragmentos y nombres hostiles (revisadas con comprobaciones independientes del tokenizador). Las miniaturas de referencia están en `packages/banco-2d/test/__snapshots__/*.svg`.

`node scripts/vista2d-demo.mjs` escribe SVG y PNG (Edge sin interfaz con perfil aislado) de tres builds de ejemplo en `docs/informes/capturas/b7-vista-2d/`.

## Límites conocidos
- Las ranuras de la plataforma salen de una tabla propia por perfil, no del snapshot (hoy `slots` va vacío y no guarda la longitud del raíl ni el índice 0). El `position` (0-1) de `slots` **no se usa todavía**: el contrato no dice a qué marco se refiere ni hay datos; se conectará cuando B2/B5 lo definan.
- Solo hay perfiles AR y AK; el perfil se elige por segmentos del slug (`m4`, `ak`…).
- Las siluetas son esquemáticas y simplificadas: sirven para situar piezas, no para comparar réplicas. Las ilustraciones de ejemplo de `fixtures.ts` son T0 de prueba, no assets del catálogo.
- No hay vista de despiece, ni paralaje con el cursor, ni otras vistas (3/4, cenital): solo el perfil. La compatibilidad (veredicto por pieza) no se pinta aquí; la UI la superpone con `bbox`.
- Los filtros SVG (sombra, luz de borde) cuestan raster en móvil con muchas piezas; la UI puede pasar `fondo: 'transparente'` y reducir piezas visibles si hiciera falta. Sin medir en móvil (aparcado).
