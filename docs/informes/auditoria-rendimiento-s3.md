# Auditoría de rendimiento · La Armería S3 (rama `feat/armeria-s3-interaccion`, commit `caf3a16`)

Fecha: 02-12-2026. Build de producción (`pnpm build`) servida con `node scripts/serve-web.mjs 4399` (workerd, puerto libre, parado al acabar). Navegador: Edge 158 lanzado desde Node (no el MCP de Playwright). Equipo: portátil Intel Arc, Windows 11. No se ha tocado código de la app.

Reproducir (desde la raíz del worktree, con la build servida):

```
pnpm --filter @taller6mm/web build && pnpm --filter @taller6mm/web size
node scripts/serve-web.mjs 4399                                                          # en otra terminal
node docs/informes/auditoria-rendimiento-s3/medir.mjs http://127.0.0.1:4399              # GPU del equipo
node docs/informes/auditoria-rendimiento-s3/medir.mjs http://127.0.0.1:4399 --software   # SwiftShader, sin GPU
node apps/web/scripts/lighthouse.mjs --url http://127.0.0.1:4399 --runs 3                # Lighthouse móvil simulado
```

Resultados en bruto: `auditoria-rendimiento-s3/medidas-gpu.json` y `medidas-software.json`. Móvil = 390 px, 4G lenta (1,6 Mbit/s, 150 ms) y CPU 4x por CDP: es una emulación, no un móvil real. Una sola repetición por escenario salvo Lighthouse (mediana de 3).

## 1. Presupuesto frente a medida

| Concepto | Presupuesto | Medido | Estado |
|---|---|---|---|
| JS de cliente, todas las islas (gz, `pnpm size`) | ≤ 120 KB | 99,05 KB | ✅ (margen 21 KB) |
| JS que carga la portada en escritorio (transferido, con `EscenaB`) | ≤ 120 KB | 100,3 KB | ✅ |
| JS que carga la portada en móvil (póster, sin `EscenaB`) | ≤ 120 KB | 92,9 KB | ✅ |
| Chunk 3D (three.js, nivel A) | ≤ 350 KB, tras el primer pintado | no existe en la build; ninguna petición a three | ✅ (aún no aplica) |
| CSS (`pnpm size`, suma de todos los CSS de `_astro`) | ≤ 15 KB | 16,33 KB | ❌ (+1,33 KB) |
| CSS que carga cada ruta | sin presupuesto propio | `/`: 16,4 KB (Base 11,96 + portada 4,48); `/sistema` y `/bot`: 11,96 KB | ❌ solo la portada |
| Fuentes woff2 (`pnpm size`) | ≤ 400 KB | 328,02 KB en total; la portada transfiere 5 archivos, 90,5 KB | ✅ |
| Imágenes horneadas del nivel B (escritorio) | ≤ 4 MB | 1.136 KB (9 pases, 10 peticiones; el manifiesto declara 1.133 KB) | ✅ |
| Imágenes de la portada en móvil (póster 960) | ≤ 2 MB | 70,8 KB | ✅ |
| LCP móvil 4G, CPU 4x | ≤ 2,5 s | 1,80 s (sin GPU: 1,76 s) | ✅ |
| LCP Lighthouse móvil `/` (mediana de 3) | ≤ 2,5 s | 2,1 s; rendimiento 99 | ✅ (margen 0,4 s) |
| LCP escritorio sin throttling | ≤ 2,5 s | 0,09–0,12 s | ✅ |
| CLS | ≤ 0,1 | 0 (`/sistema` 0,001) | ✅ |
| INP con GPU (clic en zona, apertura) | ≤ 200 ms | 128 ms | ✅ |
| INP sin GPU (software) | ≤ 200 ms | 320 ms | ❌ (hasta que el vigía cae al póster) |
| Escena interactiva | ≤ 4 s | nivel B visible a 1,2 s (GPU) y 1,8–2,0 s (software) | ✅ |
| FPS linterna, escritorio con GPU | 60 | 59,9 (p95 16,8 ms) | ✅ |
| FPS apertura de módulo | 60 | 56,3 (un fotograma de 83 ms al abrir la hoja) | ⚠️ |
| FPS intro | 60 | 58,5 (un fotograma de 100 ms) | ⚠️ |
| FPS en software (CPU) | ≥ 30 o póster | 8,3 linterna · 7,1 apertura · 11,1 intro; cae al póster a los 5,3 s | ⚠️ cae, pero tarda ≈ 3,9 s |
| Tareas largas > 50 ms al cargar (GPU) | 0 | 1 tarea de 100–109 ms hacia los 0,57 s (escritorio); en móvil 4x: 133, 59 y 65 ms | ❌ (TBT de Lighthouse: 0 ms) |
| Tareas largas en software | 0 | 62 en la primera visita, la mayor de 559 ms | ❌ |
| three.js solo en nivel A, con `import()` | sí | cumple: la build no contiene three; `EscenaB` es un `import()` perezoso y el compositor es WebGL2 propio | ✅ |
| Fallback a póster | sí | móvil y `?nivel=poster` van al póster; sin WebGL2 o con `onFallo`, también; sin GPU lo hace el vigía | ✅ |
| Lighthouse `/` y `/sistema` | ≥ 0,90 / ≥ 0,95 | 99 / 99; accesibilidad, buenas prácticas y SEO 100 | ✅ |

## 2. Análisis del fallo de CSS

`pnpm size` suma todos los `.css` de `dist/client/_astro/`, aunque ninguna ruta los carga todos:

| Archivo | Bruto | gz | Lo carga |
|---|---|---|---|
| `Base.*.css` | 68,3 KB | 11,96 KB | todas las rutas (layout `Base.astro`) |
| `index.*.css` (`armeria.css` + `zonas-poster.css` + `hoja.css`, importados por `Interfaz.tsx`) | 21,8 KB | 4,48 KB | solo la portada |

- **S2 a S3.** S3 añade 0,67 KB, todos en `armeria.css` (intro, linterna, telón). Es la parte pequeña del problema: ya se pasaba en S2 (15,66 KB).
- **Global y sin uso en la portada.** `Base.css` incluye, además de tokens, preflight y utilidades, tres archivos de componentes de `@taller6mm/ui`: `componentes.css` (28,5 KB), `controles.css` (9,9 KB) y `datos.css` (13,9 KB). De sus 153 clases `t6-*`, la portada usa 4 (`t6-sr`, `t6-saltar`, `t6-boton`, `t6-boton--laton`; comprobado contra `index.html` y `src/components/armeria/*.tsx`). `controles` y `datos` no se usan nada. Son unos 52 KB brutos de los 56 KB no tipográficos de `Base.css`: ≈ 85 % de su CSS, que estimo en 8–9 KB gz.
- **De la portada, pero no necesario al primer pintado.** `hoja.css` (14 KB bruto, ≈ 41 % de `index.css`, ≈ 1,9 KB gz) solo hace falta al abrir un módulo. `Hoja` se importa de forma estática en `Interfaz.tsx`.
- Las cifras son **estimaciones** por proporción de bytes; no se ha aplicado nada. Confirmar con `pnpm size` tras el cambio.

Propuesta, de mejor a peor:

1. **Dividir el CSS de `@taller6mm/ui` en núcleo y sistema** (recomendada). Núcleo en `Base`: tokens, theme, base, preflight, utilidades y el trozo mínimo de `componentes.css` (`t6-sr`, `t6-saltar`, `t6-boton`). El resto (`componentes`, `controles`, `datos`) se importa solo desde `sistema.astro` y desde las rutas que lo usen. Efecto estimado: portada de 16,4 a ≈ 7,5–8,5 KB; `/sistema` se queda en ≈ 12 KB. Sin coste de JS ni cambio de diseño. Con la suma global actual, `pnpm size` bajaría a ≈ 15 KB (justo), por eso hace falta el punto 3.
2. **`Hoja` perezosa** (`lazy(() => import('./Hoja.tsx'))` y `hoja.css` importado desde ese chunk). Estimado: −1,9 KB gz de CSS y el contenido demo sale del chunk `Armeria` (9,5 KB gz). Por sí sola deja el total en ≈ 14,4 KB (pasa con 0,6 KB). Riesgo: la primera apertura espera al chunk; se mitiga precargándolo en inactividad o al apuntar a la barra de zonas. Volver a medir el primer clic (hoy INP 128 ms).
3. **Presupuestos por ruta en `.size-limit.json`**: `Base` ≤ 12 KB, portada (`Base` + `index`) ≤ 15 KB, `/sistema` aparte; el JS, con la glob excluyendo el chunk 3D por nombre.
- **Descartada: subir el límite a 17 KB.** Ahorra 0 bytes, deja a la portada con el CSS de un sistema de diseño que no usa y acerca el LCP móvil (2,1 s) al límite.

## 3. Riesgos

- **Memoria de GPU del nivel B.** 9 pases de 2560 × 1440 RGBA8 sin comprimir y con mipmaps (`generateMipmap` en `nivel-b/compositor.ts`): ≈ 18,7 MB cada uno, **≈ 168 MB** en total (126 MB sin mipmaps). Tres pases casi vacíos (`base` 13 KB, `rotulos` 25 KB, `profundidad` 20 KB) ocupan lo mismo que `albedo` (325 KB). Es aritmética, no una medida en GPU. El presupuesto habla de KTX2, pero el nivel B va en WebP, así que los 4 MB de transferencia no reflejan la memoria real.
- **Sin GPU, el nivel B se descarga entero y atasca el hilo antes de caer.** En SwiftShader: 8 FPS, 62 tareas largas (máxima 559 ms) e INP de 320 ms durante ≈ 3,9 s, hasta que el vigía devuelve el póster (a los 5,3 s). Afecta a navegadores sin aceleración o con la GPU en lista negra, justo en la portada.
- **Hidratación.** Una tarea de ≈ 100 ms hacia los 0,6 s con GPU (133 ms en móvil 4x). No la he perfilado. Sospecha razonable: hidratación de toda la interfaz (8 zonas y hojas) más el arranque de `EscenaB` (decodificar 9 imágenes de 3,7 Mpx y compilar shaders). Por confirmar con un perfil de CPU.
- **El presupuesto de JS saltará al llegar el nivel A.** La glob `dist/client/_astro/*.js` contará el chunk de three (349 KB gz medido en el prototipo, ADR-0002) frente a 120 KB, y ese chunk roza su propio límite de 350 KB.
- **Margen del LCP móvil**: 2,1 s en Lighthouse frente a 2,5 s. Una fuente o imagen más lo consume rápido.
- **No cubierto**: móvil real (aparcado por decisión de Javi), FPS por perfil de calidad del nivel A (no existe todavía), draw calls y triángulos (el nivel B es un compositor a pantalla completa), KTX2 y LODs (no aplican a B), Lighthouse con GPU de gama media, desviación entre repeticiones.

## 4. Las 5 causas principales y su arreglo

| # | Causa | Arreglo concreto | Ahorro estimado |
|---|---|---|---|
| 1 | La portada carga el CSS de todo el sistema de diseño (`controles`, `datos`, casi todo `componentes`) y usa 4 clases. Es la causa del ❌ de CSS | Dividir el CSS de `@taller6mm/ui` en núcleo y sistema; importar el sistema solo en `/sistema` (propuesta 1 de §2) | ≈ 8–9 KB gz en la portada (de 16,4 a ≈ 8) y presupuesto en verde con ≈ 7 KB de margen |
| 2 | Texturas del nivel B sin comprimir y a tamaño máximo para todo (9 × 2560 × 1440, con mipmaps) | Servir 1920 × 1080 cuando el lienzo × DPR lo permita (la mayoría de portátiles); `base`, `rotulos` y `profundidad` a un canal o a media resolución; evaluar KTX2/Basis para los pases de datos | ≈ 44 % menos píxeles: de ≈ 168 a ≈ 95 MB de GPU, y una parte similar de la transferencia (1,1 MB a ≈ 0,7 MB, estimado) |
| 3 | Sin GPU, el nivel B se descarga y ejecuta ≈ 3,9 s antes de que el vigía lo descarte | Detectar renderizador por software (`WEBGL_debug_renderer_info`: SwiftShader, llvmpipe, "Software") antes de pedir los pases y quedarse en el póster; además, un primer vigía rápido (≈ 1 s) si la media baja de 15 FPS | Evita 1,1 MB de descarga y ≈ 4 s de página bloqueada (62 tareas largas, INP 320 ms) en ese perfil |
| 4 | Hoja, contenido demo y arranque de `EscenaB` compiten con la hidratación: tarea de 100–133 ms y un fotograma de 83 ms al abrir la hoja | `Hoja` perezosa con precarga en inactividad o al apuntar a la barra; `import()` de `EscenaB` tras `requestIdleCallback` o tras el primer pintado; decodificar los pases de uno en uno entre fotogramas | −1,9 KB gz de CSS (propuesta 2) y hasta ≈ −9 KB gz de JS inicial (chunk `Armeria`); la tarea larga debería bajar de 100 ms (por confirmar con perfil) |
| 5 | `.size-limit.json` no distingue rutas ni chunk 3D | Entradas por ruta y glob de JS con exclusión del chunk 3D (propuesta 3 de §2) | Evita el falso negativo (3D de 349 KB contra 120 KB) cuando llegue el nivel A y hace visible la regresión por ruta |

## 5. Estado

Bloqueante para `pnpm verify`: solo el CSS (§2). El resto cumple con GPU. Recomiendo aplicar 1 y 5 antes de fusionar S3, y 2, 3 y 4 como rebanada de rendimiento sin cambios visuales.
