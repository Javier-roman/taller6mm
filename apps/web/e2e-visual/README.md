# Regresión visual

Capturas de `toHaveScreenshot` (Playwright) a 1440 px que fallan si el aspecto cambia sin querer. Cubre `/sistema`
(16 secciones), `/estado`, `/bot` y La Armería con `?nivel=poster&intro=0` (la sala y las hojas de «accesorios» y
«réplicas»). No comprueban comportamiento (eso es `apps/web/e2e/`).

## Comandos (desde la raíz; requieren Docker en marcha y `pnpm build`)
| Comando | Qué hace |
|---|---|
| `pnpm vr` | Compara con `linea-base/`. Falla si algo cambió. |
| `pnpm vr:actualizar` | Regenera `linea-base/`. Revisa los PNG cambiados en el diff antes del commit. |

`scripts/visual.mjs` arranca la build en workerd (puerto libre) y ejecuta Playwright dentro de la imagen oficial
`mcr.microsoft.com/playwright:v<versión>-noble@sha256:…` (versión = la del lockfile; el script lo comprueba). Los
paquetes de Playwright se montan de solo lectura desde `node_modules`: no se instala nada. Las líneas base son PNG
de Linux, por eso hay que generarlas siempre así, nunca con un Playwright nativo de Windows.

## Si falla
1. CI: descarga el artefacto `regresion-visual` y abre `informe/index.html` (esperado, obtenido y diferencia).
2. Local: `pnpm --filter @taller6mm/web exec playwright show-report vr-resultados/informe`.
3. Si el cambio es intencionado, `pnpm vr:actualizar` y sube los PNG en el mismo PR. Si no, arregla el CSS.

## Determinismo (no lo quites sin entenderlo)
Viewport 1440x900, `reducedMotion: reduce`, UTC, un solo trabajador, `document.fonts.ready`, animaciones finitas
terminadas y el resto congeladas, fechas enmascaradas, `/assets/armeria/**` siempre 404 y póster oculto
(`ocultar-poster.css`). El nivel B (WebGL) queda fuera: necesita las imágenes horneadas, que no están en git.

## Al subir Playwright
Cambia `IMAGEN` en `scripts/visual.mjs` (tag y digest: `docker buildx imagetools inspect <tag>`), regenera las
líneas base y revisa el diff.

## Peso
21 PNG, 1,6 MB; ninguno pasa de 131 KB. `/sistema` va por secciones (entera pesaría 2,4 MB) y se omiten `color`,
`tipografia` y `movimiento`. Al añadir páginas, comprueba el peso; si el total crece, Git LFS o artefacto del CI.
