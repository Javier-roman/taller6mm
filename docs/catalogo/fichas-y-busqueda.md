# C3: fichas y búsqueda del catálogo

Rebanada C3 de la Fase 2 (`docs/10-roadmap.md`), sobre el esquema de C2 (ADR-0012). Sin motor de compatibilidad, sin mercado y sin visor 3D.

## Rutas
| Ruta | Qué es | Notas |
|---|---|---|
| `/plataformas/[slug]` | Ficha de plataforma (101 de demo) | La tabla `replicas` está vacía (ADR-0012), así que la plataforma es hoy la ficha con contenido real |
| `/replicas/[slug]` | Ficha de réplica de fabricante | Lista para cuando haya modelos con fuente; hasta entonces toda ruta da 404 |
| `/accesorios/[slug]` | Ficha de accesorio o pieza (140 de demo) | Cualquier fila de `parts` es una ficha (en demo todas son `kind = 'part'`) |
| `/replicas`, `/accesorios` | Zonas «Armero» y «Accesorios» de La Armería | Redirigen a `/buscar?tipo=platform` y `/buscar?tipo=part` |
| `/buscar` | Búsqueda con filtros de tipo, marca y plataforma | Formulario GET nativo, sin isla; `noindex, follow`; fuera del sitemap |
| `/api/buscar` | Misma búsqueda en JSON | Solo GET (405 para el resto), Zod, ≤ 20 filas, límite de ritmo |
| `/sitemap.xml`, `/robots.txt` | SEO | Dinámicos según `ENVIRONMENT`; fuera de producción `robots` lo cierra todo |
| `404` | Página de error con marco del catálogo | Las fichas la sirven con `Astro.rewrite('/404')` y estado 404 |

## Reglas de honestidad que cumple cada ficha
- Una cota solo se ve con valor si pasa `DimensionSchema` (fuente https, confianza y fecha); si no, sale «Desconocida» y nunca su número (`cotaDesdeFila`, `packages/domain/src/ficha.ts`). El valor conserva la precisión publicada (5,2324 mm, sin redondear: ADR-0012 §3).
- Cada fila de cota lleva `data-cota="conocida|desconocida"`; el e2e recorre todas las URLs del sitemap y exige fuente y fecha en cada cota conocida.
- El nivel del asset (T0–T3) y su etiqueta del ADR-0011 (`ilustrativa`, `aproximada`, `verificada`) van siempre en el visor. La insignia de `@taller6mm/ui` describe T0 como «plano técnico con las cotas del fabricante»; las piezas de demo salen de parámetros de barrido, así que la ficha añade que **no** es la pieza real ni lleva cotas del fabricante.
- Todo dato de ejemplo lleva la insignia DEMO y un aviso. Marca, familia y plataformas desconocidas se marcan como tales.
- Compatibilidad: siempre «Sin datos suficientes» (el motor está aparcado).
- Visor: «Modelo 3D próximamente». El asset interno existente se menciona pero no se publica (`publishable = 0`, `r2_key` nulo). Cuando haya modelo se enchufa en `Visor` de `Ficha.tsx` sin tocar el resto.
- JSON-LD `Product` con lista blanca: `name`, `url`, `brand` solo si se conoce y `additionalProperty` solo con cotas `verified` en mm. Sin `offers` ni `image`. Se serializa con `<` escapado.

## Búsqueda
- `expresionFts` (`packages/db/src/consultas.ts`) convierte el texto en palabras Unicode entre comillas con la última como prefijo: ningún operador de FTS5 llega como sintaxis. Probado con entradas hostiles contra FTS5 real (`packages/db/test/consultas.test.ts`).
- Sin JOIN entre bases: FTS5 (`busqueda`) da hasta 500 candidatos y `core` los completa. Marcas e interfaces están indexadas pero no tienen ficha, así que no se devuelven.
- Filtro de marca: columna `brand` del índice (marcas por plataforma). Filtro de plataforma: familia de plataformas.
- **Falta un dato**: las 140 piezas no tienen `part_family_id` ni marca, así que no se puede decir para qué plataforma sirven. Con el filtro de plataforma puesto solo salen plataformas y réplicas, y la interfaz lo dice. No se deduce por prefijos de id.
- Réplicas: el índice FTS no las incluye todavía (no hay filas); al dar de alta modelos habrá que reconstruirlo.

## Seguridad
- Slugs validados con `^[a-z0-9][a-z0-9-]{0,79}$` antes de tocar D1; consultas siempre con parámetros enlazados.
- Límite de ritmo: ventana fija en memoria del isolate, 60 consultas por minuto y cliente (clave: hash de `cf-connecting-ip`, nunca guardada ni registrada). **Es un freno de mejor esfuerzo, no un límite global**; el definitivo (regla de ritmo de Cloudflare o Durable Object) llega con el lanzamiento. El binding de Rate Limiting de Workers se descartó por ahora porque exige tocar los cuatro bloques de `wrangler.jsonc` y la validación de Previews, y también es aproximado y por ubicación.
- Respuestas de error sin detalles internos; sin datos personales en las respuestas ni en los logs.

## Revisiones posteriores y estado de sus arreglos (cierre pedido por Javi, 02-12-2026)
Las dos revisiones ya están hechas: `docs/informes/seguridad-c3-fichas-busqueda.md` (sin críticos; 1 alta, 2 medias, 3 bajas) y `docs/informes/critica-c3-fichas-busqueda.md` (diseño, 5/10). **Ninguno de sus arreglos se ha aplicado todavía**: Javi pidió guardar y cerrar antes de empezar con ellos. El código de esta rama es el de C3 original (commit `47089c2`) más los dos informes.

### Seguridad (orden pedido por el coordinador)
| Id | Arreglo | Estado |
|---|---|---|
| M2 | Filtrar assets por `publishable`/`license_status` en SQL y texto genérico de procedencia, con test | Pendiente |
| B1 | Validar `source_url` con `HttpsUrlSchema` al leer | Pendiente |
| A1 | Paginar en SQL, cachear `opcionesFiltros`, acotar sitemap y fichas, límite de ritmo también en fichas y sitemap | Pendiente (medido: p95 56 ms en local, pero el coste en filas leídas de D1 sin medir) |
| M1 | IPv6 por /64 y expulsar las entradas más antiguas en vez de vaciar el mapa | Pendiente |
| B2 | Hash de IP con HMAC y sal diaria | Pendiente |
| B3 | `SITE_ORIGIN` por entorno para canonical, sitemap, JSON-LD y robots | Pendiente |
| I1 | `HEAD /api/buscar` y `.catch(undefined)` de marca/plataforma | Pendiente |

### Diseño
| Id | Arreglo | Estado |
|---|---|---|
| B1 | Interfaces: chip «Relación sin fuente», no «Con fuente» | Pendiente |
| B2 | Cotas de la norma (Picatinny…) dentro de su interfaz, con la precisión original | Pendiente |
| B3 | Relevancia con bm25 ponderado y test (M4 → Colt M4A1, AK-74, Glock, Hi-Capa) | Pendiente |
| B4 | `display_name` es-ES (migración aditiva con test) y una ficha por pieza (poses agrupadas) | Pendiente (lista de las 140 piezas ya volcada; la pasada editorial no se hizo) |
| B5 | «Réplicas» del menú: un único destino coherente | Pendiente (propuesta: «Plataformas y réplicas» → `/buscar?tipo=platform`, igual que `/replicas`) |
| I1–I12 y pulido | Visor con plano de interfaces, vocabulario T0 único, plantilla de cotas esperadas, grupos de interfaces, ficha 8/4, DEMO dosificado, filas de búsqueda, 404 con alto completo, marca única, panel del Armero | Pendiente |

### Otros pendientes
- Fallo `SQLITE_IOERR_TRUNCATE` de `scripts/serve-web.mjs` al sembrar en la D1 local del worktree del crítico: sin investigar. En mi worktree la semilla funcionó en todas las ejecuciones.
- Capturas repetidas sobre la build sin barra de Astro y con el póster cargado: sin repetir (las de `capturas/fase-2-c3/` salen de `astro dev` o de `serve-web` sin póster horneado).
- `pnpm verify` completo sobre el estado final: sin repetir (el último completo, en verde, fue sobre `d722cb3`).
- Nombres de pieza: `nombrePieza` es una heurística; hace falta la pasada editorial (B4).
- Dominio de producción: canonical y sitemap usan el origen de la petición hasta que exista.
