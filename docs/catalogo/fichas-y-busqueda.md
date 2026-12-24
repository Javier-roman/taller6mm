# C3: fichas y búsqueda del catálogo

Rebanada C3 de la Fase 2 (`docs/10-roadmap.md`), sobre el esquema de C2 (ADR-0012). Sin motor de compatibilidad, sin mercado y sin visor 3D.

## Rutas
| Ruta | Qué es | Notas |
|---|---|---|
| `/plataformas/[slug]` | Ficha de plataforma (101 de demo) | La tabla `replicas` está vacía (ADR-0012), así que la plataforma es hoy la ficha con contenido real |
| `/replicas/[slug]` | Ficha de réplica | Cinco réplicas ilustrativas con visor 3D (T0, solo preview; ver «Réplicas con visor 3D»); lo demás da 404 |
| `/accesorios/[slug]` | Ficha de accesorio o pieza (140 de demo) | Cualquier fila de `parts` es una ficha (en demo todas son `kind = 'part'`) |
| `/replicas`, `/accesorios` | Zonas «Armero» y «Accesorios» de La Armería | Redirigen a `/buscar?tipo=platform` y `/buscar?tipo=part` |
| `/buscar` | Búsqueda con filtros de tipo, marca y plataforma | Formulario GET nativo, sin isla; `noindex, follow`; fuera del sitemap |
| `/api/buscar` | Misma búsqueda en JSON | Solo GET (405 para el resto), Zod, ≤ 20 filas, límite de ritmo |
| `/sitemap.xml`, `/robots.txt` | SEO | Dinámicos según `ENVIRONMENT`; fuera de producción `robots` lo cierra todo |
| `404` | Página de error con marco del catálogo | Las fichas la sirven con `Astro.rewrite('/404')` y estado 404 |

## Reglas de honestidad que cumple cada ficha
- Una cota solo se ve con valor si pasa `DimensionSchema` (fuente https, confianza y fecha); si no, sale «Desconocida» y nunca su número (`cotaDesdeFila`, `packages/domain/src/ficha.ts`). El valor conserva la precisión publicada (las normas, como 5,23 mm = 0,206 in; ADR-0012 §3).
- Cada fila de cota lleva `data-cota="conocida|desconocida"`; el e2e recorre todas las URLs del sitemap y exige fuente y fecha en cada cota conocida.
- El nivel del asset (T0–T3) y su etiqueta del ADR-0011 (`ilustrativa`, `aproximada`, `verificada`) van siempre en el visor. La insignia de `@taller6mm/ui` dice «T0 · Ilustrativa» (una sola definición, desde la revisión de fidelidad): forma generada con parámetros propios, no es la pieza real ni lleva cotas del fabricante.
- Todo dato de ejemplo lleva la insignia DEMO y un aviso. Marca, familia y plataformas desconocidas se marcan como tales.
- Compatibilidad: siempre «Sin datos suficientes» (el motor está aparcado).
- Visor: «Modelo 3D próximamente». El asset interno existente se menciona pero no se publica (`publishable = 0`, `r2_key` nulo). Cuando haya modelo se enchufa en `Visor` de `Ficha.tsx` sin tocar el resto.
- JSON-LD `Product` con lista blanca: `name`, `url`, `brand` solo si se conoce y `additionalProperty` solo con cotas `verified` en mm. Sin `offers` ni `image`. Se serializa con `<` escapado.

## Búsqueda
- `expresionFts` (`packages/db/src/consultas.ts`) convierte el texto en palabras Unicode entre comillas con la última como prefijo: ningún operador de FTS5 llega como sintaxis. Probado con entradas hostiles contra FTS5 real (`packages/db/test/consultas.test.ts`).
- Sin JOIN entre bases: FTS5 (`busqueda`) da hasta 500 candidatos y `core` los completa. Marcas e interfaces están indexadas pero no tienen ficha, así que no se devuelven.
- Filtro de marca: columna `brand` del índice (marcas por plataforma). Filtro de plataforma: familia de plataformas.
- **Falta un dato**: las 140 piezas no tienen `part_family_id` ni marca, así que no se puede decir para qué plataforma sirven. Con el filtro de plataforma puesto solo salen plataformas y réplicas, y la interfaz lo dice. No se deduce por prefijos de id.
- Réplicas: el índice FTS las incluye (`kind = 'replica'`, sin marca; se buscan por su descripción y el nombre de su plataforma). Al dar de alta más modelos hay que regenerar la semilla.

## Seguridad
- Slugs validados con `^[a-z0-9][a-z0-9-]{0,79}$` antes de tocar D1; consultas siempre con parámetros enlazados.
- Límite de ritmo: ventana fija en memoria del isolate, 60 consultas por minuto y cliente (clave: hash de `cf-connecting-ip`, nunca guardada ni registrada). **Es un freno de mejor esfuerzo, no un límite global**; el definitivo (regla de ritmo de Cloudflare o Durable Object) llega con el lanzamiento. El binding de Rate Limiting de Workers se descartó por ahora porque exige tocar los cuatro bloques de `wrangler.jsonc` y la validación de Previews, y también es aproximado y por ubicación.
- Respuestas de error sin detalles internos; sin datos personales en las respuestas ni en los logs.

## Revisiones posteriores y estado de sus arreglos (03-12-2026)
Informes: `docs/informes/seguridad-c3-fichas-busqueda.md` (sin críticos; 1 alta, 2 medias, 3 bajas) y `docs/informes/critica-c3-fichas-busqueda.md` (diseño, 5/10). Fase 1 (seguridad) y los bloqueantes de diseño están aplicados; los «importantes» y el pulido, en parte.

### Seguridad
| Id | Arreglo | Estado |
|---|---|---|
| M2 | Assets: SQL filtra `license_status <> 'third-party-reference'`; la ficha no lee ni muestra licencia ni su texto («Hay un modelo 3D interno en preparación») | Hecho, con test |
| B1 | `source_url` de plataformas y réplicas pasa por `HttpsUrlSchema` al leer; si falla, sin fuente | Hecho, con test |
| A1 | Paginación en SQL (`LIMIT/OFFSET`, total acotado a 500); caché LRU con TTL en memoria del isolate (búsqueda 60 s, filtros y sitemap 10 min); sitemap y filtros acotados; límite de ritmo en búsqueda (60/min), fichas (120/min) y sitemap (10/min) por middleware | Hecho, con tests. Pendiente medir `rows_read` en la preview (D1 local no lo devuelve) |
| M1 | IPv6 agrupada por /64; el mapa expulsa las entradas más antiguas (LRU) en vez de vaciarse | Hecho, con test |
| B2 | Clave de cliente = HMAC-SHA-256(secreto, día UTC + IP agrupada). Secreto `RITMO_SECRET` (wrangler secret); sin él, sal aleatoria por isolate y aviso en el log | Hecho. **Falta crear el secreto en preview y producción** |
| B3 | `SITE_ORIGIN` por entorno (vacío en `production` hasta tener dominio; sin él o inválido, origen de la petición); lo usan canonical, JSON-LD, sitemap y robots | Hecho, con test. Falta rellenarlo en el lanzamiento y redirigir otros hosts al canónico |
| I1 | `HEAD /api/buscar` delega en GET; los filtros `marca` y `plataforma` inválidos se rechazan (antes se ignoraban) | Hecho |

El límite de ritmo sigue siendo de mejor esfuerzo por isolate; el binding Rate Limiting de Workers o un Durable Object llegan con el lanzamiento.

### Diseño
| Id | Arreglo | Estado |
|---|---|---|
| B1 | Cada grupo de interfaces lleva el chip «Relación sin fuente» (hasta el 22-12-2026, cada fila; la relación no guarda fuente) y un aviso lo explica; el estado de la norma va en el `title` y en el enlace a su fuente. Las dudas de dominio (AK-74 con Picatinny, Gearbox Ver. 7 en la M4A1) quedan marcadas por eso, no corregidas: eso es de `revisor-fidelidad` | Hecho |
| B2 | Las cotas de la norma (Picatinny, M-LOK, rosca de boca) salen de la tabla de la pieza y van dentro de su interfaz («Cotas de la norma»), con la cifra original en pulgadas, la fuente y la fecha | Hecho, con tests |
| B3 | bm25 con pesos (nombre 10, alias 20, resto 1), palabra exacta y prefijo en la última palabra, sinónimos curados de 5 plataformas, «hicapa»↔«Hi-Capa». Test: M4→Colt M4A1, AK-74, Glock 17 y Hi-Capa, cada una la primera | Hecho |
| B4 | Migración aditiva `0002_partes_nombre_y_poses` (`display_name`, `pose_of`, `pose_label`, con test); `catalogo/nombres-piezas.json` con los 140 nombres es-ES; una ficha por pieza (5 poses se redirigen a su pieza y no salen en búsqueda ni sitemap) | Hecho. Los nombres son una primera pasada editorial mía: revisar |
| B5 | Menú: La Armería · Réplicas · Plataformas · Accesorios (22-12-2026: «Réplicas» vuelve porque fuera de producción ya da resultados). `/replicas` sigue llevando a plataformas, como lo rotula La Armería | Hecho |
| I2 | Un solo vocabulario T0: «T0 · Ilustrativa» (insignia de `packages/ui` y `fidelityLabel`) | Hecho |
| I3 | Cotas esperadas por tipo y familia; las que no tienen dato se resumen en una línea que las nombra (hasta el 22-12-2026, una fila «Desconocida» por cota); el título pasa a «Cotas» | Hecho |
| I4 | Interfaces agrupadas por tipo (Montaje, Boca, Culata, Internos, Cargador, Consumible…) | Hecho (una columna) |
| I8 | Filas de búsqueda: toda la fila es clicable y la insignia de nivel lleva su nombre | Hecho en parte (sin miniatura ni resaltado del término) |
| I9 | Marca y plataforma filtran también accesorios (hasta el 22-12-2026 se desactivaban con un motivo que ya no era cierto); marcas duplicadas unificadas (KJW/KJ Works, Wolverine, JG) | Hecho |
| I10, I11 | Alto completo del layout (`min-h-dvh`), marca como en La Armería, menú sin subrayado fijo y sección activa con trazo | Hecho |
| I12 | Hojas de Armero y Accesorios con enlaces de 44 px y acción real al listado | Hecho en parte (los textos de la hoja son de S3) |
| I1 (visor), I5, I6, I7, P1–P11 | Plano de interfaces en el visor, acción principal de latón, ficha 8/4 con lateral fijo, DEMO como banda fina y de otro color que «Pendiente», radios, medidor de confianza único, textos internos, fabricantes como chips, migas de 44 px… | **Pendiente** |

### Recorrido como tienda (22-12-2026)
Detalle en `docs/informes/recorrido-tienda.md`. Cambios de comportamiento:
- **Visibilidad de réplicas (regla nueva, solo fuera de producción)**: se ven también las que no tienen ningún modelo pero sí `source_url` https (8: seis Tokyo Marui y dos APS). Antes daban 404 aunque el configurador las ofrecía. Las que solo tienen modelos `interno` siguen ocultas y producción no cambia.
- **Búsqueda**: si ninguna ficha tiene todas las palabras, salen las que tienen alguna, y se avisa.
- **Títulos**: se omiten las partes en japonés; la ficha conserva el «Nombre del fabricante» completo.

### Recuadros pequeños de los accesorios (petición de Javi, 03-12-2026)
**Hecho** (en `packages/ui`, compartido; 134 tests de ui en verde): la etiqueta de precio pasaba de 4 px de alto de relleno y 8 px a la derecha a 8/12 px, con el ojal movido para que no toque el corte; los chips pasan a 12 px laterales; la insignia de nivel (T0) a 8/12 px y separada 12 px del borde de la imagen; el cuerpo de la `FichaPieza` a 24 px de relleno y 12 px entre elementos; las filas de `/buscar` a `px-6 py-4`. Comprobado con el nombre más largo del catálogo («Receptor superior flat-top con ventana de eyección ampliada (Gen 2 o forjado)»): sin recortes. Capturas antes/después en `docs/informes/capturas/fase-2-c3/recuadros-*.png`.
**Pendiente**: no he revisado `/sistema` con una captura tras el cambio (hereda el cambio en etiqueta de precio, chip, insignia y ficha de pieza); la tarjeta de la hoja de La Armería ahora es más alta y el desplazamiento de la hoja corta la fila inferior antes (es el scroll, no un recorte). Si Javi se refería a otros recuadros, que los señale sobre las capturas.

### Revisión de fidelidad (`docs/informes/fidelidad-c3-fichas.md`, 08-12-2026)
Nada se borró sin más: cada relación retirada queda aquí con su motivo, y lo dudoso se acotó con un matiz visible (migración aditiva `0003_interfaz_nota`: columna `note` en `platform_interfaces`, con test).

**Hecho**
| Id | Qué se hizo |
|---|---|
| D1 | «222 mm» deja de ser una cota del armazón de la Hi-Capa: pasa a desconocida con la aclaración visible («es el largo total del ARMA COMPLETA… se reserva para la réplica TM Hi-Capa 5.1»). S2: lo que sigue a la URL en `fuente` ya no se pierde, va a la nota de la cota, y la ficha muestra la nota bajo el valor |
| R1 | Quitado `gearbox-ver7` de la M4A1; la interfaz pasa a «Gearbox de las AEG tipo M14… pendiente de fuente primaria». Ver. 2 precisada «solo AEG» |
| R3 | Quitado Picatinny de la AK-74 (y variantes de la plataforma). Propuesta pendiente de fuente: interfaz `rail-lateral-ak` (cola de milano lateral) para AK-74M y variantes N |
| R4 | Quitada la rosca 14 mm CCW de la plataforma AK-74 y de sus 6 cañones/bocas (AK-74, AKS-74U, AK-105). Propuesta pendiente de fuente: `rosca-24x1-5-cw` (LCT y E&L usan 24 mm CW), por fabricante cuando haya réplicas. No se añade ninguna rosca nueva sin fuente |
| R5 | Quitado KeyMod de la M4A1; M-LOK se queda con el matiz «Según guardamanos o variante: no es dotación de la M4A1 de serie» |
| R6, R7 | Quitados de la Hi-Capa el «raíl universal tipo Glock» y el «corte tipo Glock MOS» (TM: raíl inferior opcional de 20 mm Picatinny; la D.O.R. monta mira directa) |
| R8 | Glock 17 y kits: corte de óptica con el matiz «Solo en los modelos con corte de óptica (MOS)» |
| R9, R10 | Quitada `rosca-m11-ccw` de Glock 17, kits y Hi-Capa (de serie no llevan rosca; descripción de la interfaz sin la afirmación de «gama TM»); quitada la rosca 14 mm CCW de las correderas y los cañones de pistola (se acaba la contradicción 11/14 mm) |
| R13–R16 | Nombres neutros: «Guardamanos estilo MWS», «Pistolete de GBBR estilo MWS», «Cargador de GBBR tipo M4 (gas)», «Cargador tipo STANAG lowcap/midcap/highcap» (sin rangos de bolas), sin «ampliada» en el receptor A3, «Culata fija A2 de rifle» |
| N1 | `docs/05` §2 y §6.1, el comentario de `catalog.ts` y este doc: T0 = «ilustrativa» (ADR-0011) |
| N4 | Las 9 normas que solo citan Wikipedia pasan de `verified` a `pending` (pendiente de fuente primaria) y sus cotas a `cited`. Las cotas Picatinny llevan la nota «Pendiente de fuente primaria MIL-STD-1913» |
| D4, D5, D6 | M-LOK: «intervalo de posicionamiento» (20 mm; entre centros de ranura hay 40) con confianza baja, igual que longitud y radio; KeyMod: confianza baja y la nota «aproximadamente 3/8 in» |
| M2 | Aviso junto al filtro «Marca»: «Relación sin fuente… conocimiento general del sector» |
| M5 | La hoja de La Armería ya no promete «medidas en mm» por réplica («las medidas en mm, solo con fuente») y cuenta 135 accesorios (los que tienen ficha), no 186 |

**Pendiente de fuente (no tocado)**
- R2 (Ver. 2 en plataformas GBBR/HPA: matiz «solo AEG» solo en la descripción), R11 (`culata-fija-a2` requiere tubo mil-spec), R12 (`tubo-amortiguador-rifle` llamado «comercial»), M3 (nombre «Hi-Capa / … / Tokyo Marui»), M4 (Glock 17 con G19/G26/G45 como variantes), S5 y N3.
- D2: leer el plano primario de MIL-STD-1913 (el PDF es una imagen escaneada).
- D3: dejar de sembrar `picatinny.*` como cotas de pieza (no se ven: se filtran en la consulta).
- «Stark Arms» en Hi-Capa sin verificar.

### Nombres de pieza dudosos (para que Javi los vea)
Los 140 `display_name` de `catalogo/nombres-piezas.json` están revisados de ortografía (tildes, eñes, «pulgadas»). Corregidos en la segunda pasada: «Tapa de ocular (cerrada)» y «Tapa de objetivo» (antes «abatible», que no lo dice el original). Quedan **dudosos de contenido** (no inventé nada para resolverlos):
- `boca-compensador-3` («Compensador de boca, modelo 3»): el original solo dice «compensador 3»; no sé qué modelo es.
- `canon-mid-ligero` («Cañón exterior mid ligero»): «mid» es anglicismo del original (longitud intermedia); falta decidir el término en español.
- `culata-6pos-cerrada` y `culata-6pos-extendida`: no las agrupé como poses porque sus nombres originales difieren («genérica» frente a «tipo M4 original»); pueden ser la misma culata.
- `boca-rosca-falsa`, `boca-tapon-rosca`, `cubremano-liso`, `receptor-liso`: nombres cortos del generador sin descripción; son literales.
- Las piezas «estilo Aimpoint/EOTech/Magpul/Daniel Defense/Noveske» conservan la referencia del original: decidir si se quedan (marcas solo como texto descriptivo, principio 5).
- «Gearbox Ver. 2» en `receptor-inferior-estandar` y «Gearbox Ver. 7» en la plataforma M4A1 son dudas de dominio para `revisor-fidelidad`.

### Verificación del estado final
- `pnpm verify` completo: en verde (exit 0) sobre `6deaaee`, incluido el pipeline Python.
- e2e con `CI=1` y puerto propio: 177 pasan y 24 se saltan. La prueba `sistema.spec` «pestañas» falla en móvil y es flaky en escritorio cuando corre con todas las demás en paralelo; aislada pasa. No es de esta rebanada (`/sistema` no se tocó salvo por el CSS compartido), pero no la he demostrado en `main`.
- Lighthouse tras los últimos cambios: **no repetido** (se interrumpió por petición de Javi). El último pase (antes del rebase y de los cambios de CSS) daba 99/100/100/100 en fichas y 100 en `/buscar`.
- Capturas v3 (`v3-*.png`): estado anterior a los cambios de recuadros.

### Otros
- `SQLITE_IOERR_TRUNCATE` al sembrar: en mi worktree no se reprodujo en ninguna ejecución. Causa probable: otro proceso (astro dev, wrangler dev) con la base local abierta en Windows. `scripts/db.mjs` reintenta la semilla 3 veces y, si falla, explica qué hacer.
- Capturas v3 (`docs/informes/capturas/fase-2-c3/v3-*.png`): sobre la build servida con `serve-web`, sin barra de Astro. **Sin el póster de La Armería**: los WebP de `assets-src/vistas/armeria` del checkout principal no coinciden con el manifiesto de esta rama y el bucket VISTAS local está vacío.
- Tras el rebase sobre `main` la hoja global solo lleva el núcleo del sistema de diseño: `PaginaCatalogo.astro` importa `styles/sistema.css` después de `Base.astro` (el orden de las capas lo fija `global.css`). Sin ese import, las placas, chips y tablas salían sin estilo y ni los e2e ni axe lo detectaron: las capturas son la comprobación.
- Dominio de producción: canonical y sitemap usan el origen de la petición hasta que se rellene `SITE_ORIGIN`.

## Réplicas con visor 3D (MVP, solo preview; 11-12-2026)
Decisión de Javi: «los 3D que tenemos, aunque sean justos, los ponemos». Detalle de los modelos en `docs/catalogo/replicas-web-assets.md`.

- **Datos**: las cinco réplicas de `catalogo/replicas-web-assets.json` se siembran en `replicas` (slug = id estable, ADR-0012), T0, `is_demo`, fabricante desconocido (la marca centinela `sin-marca` nunca sale: ni en el nombre, ni en chips, ni en JSON-LD) y mecanismo `NULL`. Ninguna cota (todas desconocidas).
- **Estado de publicación** (migración aditiva `0004`, columna `assets.publication_state` con CHECK): `interno` (no sale), `preview` (solo `local` y `preview`, con su atribución exacta y «derivada de») y `publico` (lo único que se ve en producción; la base exige `publishable`, no demo y revisión humana de procedencia con quién y cuándo). El esquema Zod del manifiesto lo repite. Las cinco están en `preview`. Falla cerrado: un entorno desconocido se trata como producción.
- **Producción**: ficha, listas de plataforma, búsqueda (el total también), sitemap y archivos de R2 solo con `publico`. De un activo interno no sale atribución, licencia ni derivación.
- **Servir**: mismo binding `VISTAS` (bucket dedicado, sin acceso público) con prefijo `replicas/<sha12>/<slug>/<archivo>`; ruta `/assets/replicas/<sha12>/<slug>/<archivo>` con lista blanca generada del manifiesto (`src/components/replicas/replicas-web.json`, sin procedencia interna) filtrada por entorno, caché inmutable y ETag. Se reutiliza el binding para no tocar `wrangler.jsonc` ni `validar-preview` (los buckets no cambian); los datos de producción nunca estarán en el bucket de preview.
- **CSP**: `'wasm-unsafe-eval'` (descompresor Meshopt, WebAssembly) solo en `script-src` de `/replicas/[slug]` (`Astro.csp.insertScriptResource`; esa ruta repite `'self'` porque Astro no mezcla los recursos globales con los de la ruta). `img-src`/`connect-src` añaden `blob:` (texturas WebP incrustadas del GLB), global. Sin inline ni eval de JS. Lo comprueba el e2e.
- **Visor** (`components/replicas/`): isla `client:visible`; HTML del servidor con la vista 2D; three.js directo (sin R3F/drei) cargado con `import()` solo si hay WebGL2; GLB con Meshopt, LOD1 por debajo de 768 px; giro y zoom con ratón, táctil, botones de 44 px y teclado (flechas, +/−, 0) con anuncios para lector de pantalla; giro automático solo con movimiento permitido y con botón para detenerlo; dibuja bajo demanda y se pausa fuera de pantalla. Vuelve a 2D sin WebGL2, si la carga falla o si el usuario lo elige (se recuerda). 2D y 3D nunca se ven a la vez (ADR-0009).
- **Pruebas**: Vitest (`replicas-web.test.ts`, `orbita.test.ts`, consultas y seeds, migración 0004, dominio) y `e2e/replicas.spec.ts` (con binarios en el R2 local: `pnpm --filter @taller6mm/web replicas:local`; sin ellos se saltan las de 3D). Producción: Vitest y, a mano o con `E2E_PRODUCCION_URL`, un servidor con `--var ENVIRONMENT:production`.
- **Pendiente**: revisión humana de procedencia (Glock, origen de MK18 y 1911) antes de pasar nada a `publico`; el texto `derivada` del Glock se limpió de «5 mm» (era un paso de modelado, no una cota con fuente); KTX2 en lugar de WebP.

### Segunda tanda (11-12-2026): revisión de seguridad y de diseño
- **Seguridad**: el CHECK `assets_publication_ck` (0004) y el disparador de inserción de la `0005` (revisor con texto y fecha ISO para `publico`; los cambios de estado posteriores solo los vigila el CHECK, porque el test de migraciones prohíbe sentencias no aditivas) no están en el esquema Drizzle ni en el snapshot: lo avisa `core.ts` y un test mira `sqlite_master`. Fuera de producción solo se listan réplicas con un asset `preview` o `publico` (nunca solo `interno`); la ficha elige el asset visible en el entorno. `scripts/replicas/replicas.mjs` valida el manifiesto con Zod, nunca lista `interno`, trata cualquier bucket que no sea `-preview` o `-local` como producción (solo `publico`) y rechaza nombres de archivo con `..`, comillas o espacios. Retirada de un modelo publicado: docs/08 §6.2.
- **Datos de la réplica**: `nombre_corto` (el H1: AKM, «Carabina AR corta con RIS» y 1911 en preview; «AK-105» y «Pistola tipo Glock» están en `interno`, ver replicas-web-assets.md), `descripcion` (entradilla de una línea, ≤ 75 caracteres, que se guarda en `replicas.notes`) y `forma` (fusil 2:1, pistola 3:2) en el manifiesto. `titulo` queda como descripción larga interna.
- **Ficha**: H1 de una línea con la insignia «Demo»; escenario a 2/3 del ancho por encima del pliegue; columna derecha con Datos y Representación (nivel, licencia, autor, enlace a la procedencia). La honestidad se dice una vez: el nivel T0 va superpuesto en el escenario y el único aviso «Modelo ilustrativo» (con el chip «Solo en pruebas») está en «Procedencia del modelo», con enlaces de texto descriptivo y «Derivada de» en viñetas. Controles superpuestos con iconos Lucide (trazados copiados; ISC) y conmutador 3D | 2D; el giro es un interruptor de etiqueta fija; el estado activo de `Boton` (`aria-pressed`) lleva borde y subrayado naranja señal. La búsqueda muestra una miniatura 2D de cada réplica.
- **Escenario del visor (decisión de arte pendiente de Javi)**: constante `ESCENARIO` en `components/replicas/escenario.ts`. `penumbra` (por defecto) = foco suave, luz de recorte y sombra de contacto; `plano` = plano de cotas sobre `--papel` con retícula, sin cifras. El mismo fondo para el 3D y el 2D. Capturas A/B en `docs/informes/capturas/fase-2-replicas/escenario/`.

## Corrección de la semilla (revisión de fidelidad, 21-12-2026)
Todo son datos de ejemplo (`is_demo`). Detalle y recuentos en el PR `fix/semilla-fidelidad`.

| Id | Qué se hizo |
|---|---|
| B1 | Quitada la rosca 14 mm CCW de 11 plataformas que no la llevan de serie (5 revólveres, 5 de cerrojo o palanca y `hpa-conversion`) |
| I1 | Quitada de 31 plataformas donde depende del modelo; queda como «Propuesta» en `interfaces_notas` (no se siembra: la nota solo viaja con una relación existente). Vuelve por réplica, con ficha de fabricante |
| I2 | Las 30 relaciones razonables se mantienen con el chip «Relación sin fuente»; las 24 con GBBR (sin contar `mws`) llevan «AEG; en GBBR, según modelo». `mws` cita la ficha oficial TM 409 en su nota |
| I3 | Fuera la rosca del cuerpo superior AR; cinco familias de rosca dejan de aplicar a «todo» y listan 13 familias de plataforma (la granularidad es de familia, no de plataforma: sin migración no se puede afinar más) |
| I4 | Cada cota de la semilla M4 declara `estado` (`verified`/`cited`); `verified` exige el dominio oficial de la marca y confianza alta (Zod + test) |
| I5 | Holosun: los ejes sin etiqueta en la ficha (cuerpo y ventana) quedan desconocidos con la cifra publicada en la nota; el resto, citada/media |
| P1–P3 | Cotas MWS con ficha oficial; «marcaje» → «zona de calcomanía (sin marcajes de marca)»; fabricantes partidos de `m4a1` y `mws` arreglados |
