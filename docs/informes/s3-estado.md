# Fase 1 · S3 «Interacción»: estado al parar (02-12-2026)

Rama `feat/armeria-s3-interaccion` (desde `origin/feat/armeria-s2-modulos`). Trabajo parado a petición de Javi, sin dejar
pasos a medias: compila (`typecheck` 0 errores), Biome limpio y 100/100 tests unitarios de `apps/web` en verde.
**No se ha pasado `pnpm verify` completo, ni e2e, ni axe, ni `critico-diseno`. No enseñar todavía a Javi.**

## Decisión de alcance
En esta rama solo el **póster** estaba vivo en la web (B y A existían solo para hornear). La S3 pone en marcha el
**nivel B** (2,5D, WebGL2 sin three.js, `EscenaB.tsx`) en escritorio, encima del póster, con caída automática a él
(sin WebGL2, faltan vistas, contexto perdido o < 30 FPS). El nivel A (3D) sigue sin estar en vivo; la lógica es común
(`apertura.ts`, `linterna.ts`, `intro.ts`, `director.ts`), así que A podrá usarla. No hacen falta GSAP ni nanostores
(una sola isla; viajes con la curva «pesada» de los tokens).

## Hecho
- **Lógica pura con tests** (`interaccion.test.ts`, 28 tests): intro (una vez por visitante, `?intro=0|1`, sin intro con
  movimiento reducido o sin almacenamiento), linterna (una abstracción para ratón, lápiz, dedo y teclado), apertura
  (vista de la zona abierta en el hueco que deja la hoja, curva y duración de los tokens), vigía de FPS.
- **Linterna en B**: luz sobre normales y profundidad que sigue al puntero (sin haz en el aire). Afinada a ojo en
  capturas: `LINTERNA = { nucleo: 0.025, borde: 0.09, fuerza: 1000 }` en `nivel-b/compositor.ts`. 60 FPS medidos con
  Edge desde Node moviendo el ratón (p95 16,8 ms); vistas 1,1 MB.
- **Botón «Linterna»** (aria-pressed, tecla L, se recuerda) junto a «Más luz»; con teclado, la linterna alumbra la zona
  enfocada en la barra.
- **Intro**: telón antes del primer pintado (guion en línea de `index.astro`, se retira solo a los 4 s si la isla no
  hidrata), tubos fila a fila con el director y cámara que se retira desde un plano cercano; botón «Saltar intro» y
  salto con cualquier tecla, clic, toque o rueda sin cancelar el evento. Medido: empieza ~1,1 s tras navegar.
- **Apertura** en B: la cámara avanza 700 ms («pesada») hacia la zona abierta; sin viaje con movimiento reducido.

## A medias (escrito, sin revisar en capturas)
- **Alternativas ligeras del póster** (`?nivel=poster`): linterna que descubre el póster de «Más luz» con una máscara
  radial, apertura con transformación CSS y la intro del póster (telón por cuerpos con `@property`). Sin capturas.
- **Capturas de la intro y de la apertura en B** hechas (`docs/informes/capturas/fase-1-s3/b-*.png`) pero **sin
  revisar**: falta mirarlas con criterio (encuadre de la apertura, si la hoja tapa la zona, tiempo de la intro).
- Escenarios `linterna-teclado` y `reducido` del script `scripts/armeria/capturas-s3.mjs`: escritos, sin ejecutar.

## Sin empezar
- e2e de Playwright de la S3 (saltar intro, teclado completo con L, movimiento reducido, caída al póster con
  `?nivel=poster`) y axe con la escena B activa. Ojo: el e2e actual corre con B activo en escritorio; puede necesitar
  `?nivel=poster` en las pruebas que no son de la escena.
- `pnpm verify` completo, `critico-diseno` y `auditor-rendimiento`; actualizar docs/02 §3 y el plan de la Fase 1.
- Animación real del compactus (cuerpos que ruedan): solo posible en el nivel A; en póster y B es la apertura simulada
  de ADR-0002.

## Para retomar
`pnpm --filter @taller6mm/web dev`, luego `node apps/web/scripts/armeria/capturas-s3.mjs http://127.0.0.1:4321
reposo,linterna,apertura,intro,reducido,linterna-teclado,fps [--nivel poster]`. Las vistas horneadas locales se copian
con `vistas:local` (el conjunto `7a608ca82ff0` coincide con el manifiesto).
