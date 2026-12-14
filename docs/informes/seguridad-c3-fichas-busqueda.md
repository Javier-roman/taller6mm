# Revisión de seguridad: C3, fichas y búsqueda

- Fecha: 02-12-2026 · Revisor: subagente `revisor-seguridad` (Opus) · Objetivo: OWASP ASVS 5.0, nivel 2.
- Alcance: rama `feat/fichas-y-busqueda`, `git diff origin/main...HEAD` (6 commits, de `7f622ed` a `47089c2`).
- Método: lectura del diff y del código que toca (`worker.ts`, `security-headers.ts`, esquema de `core`), contraste con docs/08 §6 y `.claude/rules/`, y pruebas contra la build local (`scripts/serve-web.mjs` en el puerto 4873, parado al acabar).

## Resumen
No hay hallazgos críticos. El borde está bien hecho:
- slugs validados antes de D1;
- SQL siempre con parámetros enlazados;
- la expresión FTS5 resiste entradas hostiles;
- JSON-LD con `<` escapado;
- la `q` reflejada sale codificada;
- redirecciones fijas, 405 en métodos de escritura y errores genéricos.

El riesgo principal es de **disponibilidad y coste**. Una sola IP puede agotar en una hora las 5 M filas leídas al día del plan gratuito de D1 sin saltarse el límite de ritmo, y las fichas y el sitemap no tienen ningún límite.

| # | Severidad | Hallazgo |
|---|---|---|
| A1 | Alta | Agotamiento del presupuesto diario de lecturas de D1 (DoS de todo lo que use D1) |
| M1 | Media | El límite de ritmo se evade con IPv6 y se reinicia vaciando el mapa |
| M2 | Media | La ficha publica el origen y la licencia del asset interno, sin filtrar `third-party-reference` |
| B1 | Baja | `source_url` de plataformas y réplicas va a `href` sin validar el esquema |
| B2 | Baja | Hash de IP sin sal (docs/08 §6.3 pide sal diaria rotatoria) |
| B3 | Baja | Canonical, JSON-LD, sitemap y robots dependen del `Host` de la petición |
| I1 | Info | `HEAD /api/buscar` responde 405; `pnpm audit --prod` avisa de `ws` (heredado, herramienta de desarrollo) |

## Hallazgos

### A1 · Alta: agotamiento de las lecturas diarias de D1
- **Dónde**:
  - `apps/web/src/pages/buscar.astro:15-24`
  - `apps/web/src/pages/api/buscar.ts:17-33`
  - `packages/db/src/consultas.ts:205-249` (`buscar`) y `:257-273` (`opcionesFiltros`)
  - `apps/web/src/pages/{plataformas,accesorios,replicas}/[slug].astro`
  - `apps/web/src/pages/sitemap.xml.ts`
- **Problema**: el plan gratuito permite 5 M filas leídas al día y, según `.claude/rules/datos.md`, desde septiembre de 2026 las consultas fallan al superarlo. Cálculo con los tamaños del catálogo de demostración (457 filas FTS, 578 de `platform_brands`, 127 marcas, 101 plataformas y 140 piezas):
  - **`/buscar` sin `q`**: recorre todo `search_catalog` con `ORDER BY name LIMIT 500` (unas 457 filas). `opcionesFiltros` añade unas 700 filas (marcas con `platform_brands`) y unas 150 (familias con plataformas). Con la hidratación, son **unas 1.300 filas por petición**. Además, `opcionesFiltros` se ejecuta aunque los parámetros sean inválidos.
  - **Coste del ataque**: 5.000.000 / 1.300 ≈ 3.800 peticiones. Con 60 por minuto y cliente, **una sola IP agota la cuota diaria en unos 65 minutos sin recibir ni un 429**. Si las peticiones caen en varios isolates o ubicaciones, tarda aún menos.
  - **`/api/buscar`**: unas 500 filas por petición, así que una IP la agota en unas 3 horas.
  - **Fichas**: no tienen límite de ritmo. Cuestan de 15 a 30 filas por petición, así que bastan unos 2-3 por segundo durante un día. `Cache-Control: public` no ayuda, porque Cloudflare no cachea en el borde las respuestas que genera el Worker.
  - **`/sitemap.xml`**: unas 240 filas, sin límite. Además, crecerá con el catálogo.
  - Las cifras son estimaciones a partir de los planes de consulta y del tamaño de las tablas: D1 local no devuelve `rows_read`. Conviene medirlas en la preview.
- **Escenario**: pedir `/buscar?pagina=N` (N al azar entre 1 y 25) una vez por segundo desde un solo equipo. A la hora, D1 rechaza consultas hasta las 00:00 UTC y caen las fichas, la búsqueda, `/estado` y, en el futuro, las sesiones de Better Auth, que también viven en `core`. Hoy afecta a la preview pública; tras el lanzamiento, a producción.
- **Arreglo**:
  1. **Paginar en SQL**: `LIMIT 20 OFFSET ?` en vez de leer 500 candidatos y cortarlos en JS. Calcular el total aparte y con tope, o mostrar «más de N».
  2. **Cachear `opcionesFiltros`**:
     - en memoria del isolate con un TTL de unos 10 min,
     - o precalculadas en la semilla o la ingesta (una tabla o un JSON pequeño).
  3. **Cachear las respuestas públicas**: Cache API (`caches.default`) en `/api/buscar`, fichas y sitemap, con una clave normalizada. Ojo: la Cache API no funciona en `workers.dev`, así que la preview necesitaría además un LRU en memoria.
  4. **Límite real**:
     - binding de Rate Limiting de Workers (`ratelimits`, gratuito) para búsqueda, fichas y sitemap, con umbrales distintos;
     - una regla de ritmo del WAF en el lanzamiento (el plan gratuito incluye una).
     - El límite de `/buscar` puede bajar a 20 por minuto.
  5. **Alerta** de uso de D1 (notificación de Cloudflare) y una prueba que mida `meta.rows_read` de cada ruta y lo compare con un presupuesto (docs/08).
- **ASVS 5.0**: V2.4.1 (antiautomatización frente al agotamiento de cuotas y los recursos costosos), L2.

### M1 · Media: el límite de ritmo se evade y se reinicia
- **Dónde**: `apps/web/src/lib/ritmo.ts:29-43`, `:45-50` y `:53-58`.
- **Problema**:
  1. **IPv6**: la clave es la IP completa, y un cliente con un /64 tiene 2^64 direcciones, así que cada petición puede ser una clave nueva.
  2. **Reinicio por vaciado**: `#purgar` hace `clear()` cuando las 5.000 claves siguen vigentes. Con 5.000 IPs distintas, que sobran en un /64, el atacante borra todos los contadores, incluido el de su IP principal y los de quien sea.
  3. **Alcance local**: el límite es por isolate y por ubicación. El documento de C3 ya lo reconoce como «mejor esfuerzo».
  - Memoria: no hay fuga. El mapa está acotado a unas 5.000 entradas (menos de 1 MB) y el vaciado amortiza la purga.
  - `cf-connecting-ip`: en local se puede falsificar (comprobado: cinco valores distintos pasan con 200), pero en Cloudflare lo sobrescribe el borde.
- **Escenario**: un script que rota la dirección dentro de su /64 en cada petición nunca recibe 429. Además, multiplica el impacto de A1.
- **Arreglo**:
  - Agrupar IPv6 por prefijo /64 (y quizá IPv4 por /24 para las fichas).
  - En vez de `clear()`, expulsar las entradas más antiguas (el orden de inserción del `Map` sirve de LRU barato).
  - Migrar al binding `ratelimits` o a un Durable Object, como pide docs/08 §6.2 («límites de ritmo… con Durable Objects»).
  - Las cuatro copias de `wrangler.jsonc` no son motivo para descartar el binding: lo valida `scripts/validar-preview.mjs`.
- **ASVS 5.0**: V2.4.1.

### M2 · Media: la ficha revela el origen del asset interno no publicable
- **Dónde**: `packages/db/src/consultas.ts:345-369` (`activoDe`) y `apps/web/src/components/catalogo/Ficha.tsx:154-156`.
- **Problema**:
  - `activoDe` elige el asset de mayor nivel sin filtrar por `publishable` ni por `license_status`, y la ficha imprime «Existe un modelo 3D interno, de origen «(license_text o license_status)»».
  - Hoy todos dicen «propia (generador paramétrico)» (comprobado en la base local). Pero el esquema admite `third-party-reference` (`packages/domain/src/catalog.ts`, CHECK `assets_publishable_ck`). En cuanto exista un asset de referencia, que además será el de nivel más alto, la ficha pública dirá `third-party-reference` o el texto interno de la licencia: la tienda, el autor de las fotos o el acuerdo.
  - Contradice el principio 5 (las fotos de terceros son referencia interna) y uno de los activos de docs/08 §6.1 (la reputación ante las tiendas).
- **Escenario**: un catalogador registra un asset T2 hecho con fotos de una tienda (`license_text` = «fotos de <tienda>, solo referencia»). Cualquier visitante de la ficha lo lee.
- **Arreglo**:
  - Filtrar en SQL: `AND license_status <> 'third-party-reference'`, o mejor, solo assets `publishable = 1`.
  - No pintar nunca `license_text` de assets no publicables: basta un texto genérico («hay un modelo interno en preparación»).
  - Añadir un test con un asset `third-party-reference`.
- **ASVS 5.0**: V14.2 (protección de datos sensibles) y V13.4 (fugas de información no intencionadas).

### B1 · Baja: `href` con `source_url` sin validar el esquema
- **Dónde**: `apps/web/src/components/catalogo/Ficha.tsx:264` (`ficha.fuente.url`) y `packages/db/src/consultas.ts`, campo `fuente` de `cargarPlataforma` y `cargarReplica`.
- **Problema**:
  - Las fuentes de las cotas pasan por `HttpsUrlSchema` (en `cotaDesdeFila`). En cambio, `platforms.source_url` y `replicas.source_url` llegan tal cual a `<a href>`, sin `CHECK` en la base ni Zod al leer.
  - React 19 neutraliza `javascript:`, y la CSP con hashes, sin `unsafe-inline`, lo bloquearía igualmente. Aun así, `data:` u otros esquemas pasarían, y el dato vendrá de la Trastienda (rol `catalogador`).
- **Arreglo**:
  - Al leer: `HttpsUrlSchema.safeParse(source_url)` y, si falla, `fuente: null`.
  - Al escribir (Trastienda o ingesta): el mismo esquema.
  - Opcional: un `CHECK (source_url IS NULL OR source_url LIKE 'https://%')` en la próxima migración que reconstruya la tabla.
- **ASVS 5.0**: V1.2.2 (solo esquemas de URL seguros).

### B2 · Baja: hash de IP sin sal
- **Dónde**: `apps/web/src/lib/ritmo.ts:53-58`.
- **Problema**: es un SHA-256 truncado a 64 bits sin sal, y el espacio IPv4 (2^32) se invierte por fuerza bruta en segundos. Hoy solo vive en memoria y no se registra, así que el impacto práctico es bajo. Aun así, docs/08 §6.3 pide «hash con sal diaria rotatoria», y esta misma clave se reutilizará en un Durable Object o en logs.
- **Arreglo**: un HMAC-SHA-256 con un secreto (`wrangler secret`) más el día UTC (`AAAA-MM-DD`) como sal, o una sal aleatoria por isolate si la clave nunca sale de memoria.
- **ASVS 5.0**: V14.2 y V11 (uso de primitivas criptográficas).

### B3 · Baja: URLs absolutas construidas con el `Host` de la petición
- **Dónde**:
  - `apps/web/src/lib/catalogo.ts:15` (`urlAbsoluta`)
  - `apps/web/src/pages/sitemap.xml.ts:11` y `robots.txt.ts:8`
  - `apps/web/src/components/catalogo/FichaPagina.astro:15-17` (canonical y JSON-LD `url`)
- **Prueba**: en local, `curl -H 'Host: evil.example' /plataformas/acr` devuelve `<link rel="canonical" href="http://evil.example/plataformas/acr">` y el sitemap sale con `<loc>http://evil.example/…`. Por otro lado, `X-Forwarded-Host` se ignora (bien).
- **Riesgo real bajo**: Cloudflare enruta por `Host` y la caché se indexa por `Host`, así que un tercero no puede envenenar la caché del dominio propio. Lo que sí pasa es que cada hostname que llegue al Worker (`workers.dev`, URLs de versión, `pr-<n>` y, en el futuro, `www` frente al dominio sin `www`) publica su propio canonical y su propio sitemap. Si producción se abre con más de un hostname, hay contenido duplicado y un sitemap que apunta a un host no canónico.
- **Arreglo**: una variable `SITE_ORIGIN` por entorno en `wrangler.jsonc` (y `site` en `astro.config.mjs`), usada por `urlAbsoluta`, el sitemap y robots. En producción, además, redirigir con un 301 cualquier otro host al canónico.
- **ASVS 5.0**: V13 (configuración) y V3.7 (redirecciones y destinos de confianza).

### I1 · Informativo
- `HEAD /api/buscar` responde 405, porque `ALL` captura `HEAD`. Algunos monitores usan `HEAD`: conviene exportar `HEAD` que delegue en `GET`.
- `BusquedaSchema`: `marca` y `plataforma` usan `.catch(undefined)`, así que un valor inválido se ignora en silencio. Contradice el comentario de `leerParametros`, aunque no es un riesgo de seguridad.
- `pnpm audit --prod`: una vulnerabilidad alta en `ws`, por la ruta `@astrojs/cloudflare > wrangler > miniflare`. Es heredada (no la trae este diff) y es herramienta de desarrollo, no va en el bundle del Worker. Según la política acordada, avisa sin bloquear hasta el despliegue. `osv-scanner` y `semgrep` no están instalados.

## Controles comprobados sin hallazgos
- **Slugs**: `SLUG_RE` (`^[a-z0-9][a-z0-9-]{0,79}$`) se valida antes de tocar D1. `ACR`, `..%2f..%2fetc`, `acr%00`, 81 caracteres y `-acr` devuelven 404 sin consultar la base.
- **SQL**: todas las interpolaciones en plantillas son constantes o marcadores: `marks(n)`, `MAX_CANDIDATOS`, `rank`/`name`, y `columna`, del tipo cerrado `part_id | replica_id`. Los valores siempre van con `bind`.
- **FTS5**: `expresionFts` solo deja palabras `\p{L}\p{N}` entre comillas (como mucho 8, de 40 caracteres) y solo la última como prefijo. Probadas contra la build: comilla suelta, `a" OR "b`, `NEAR(a b, 1)`, `brand:x`, `*`, `^a`, `-a`, una inyección SQL clásica, `{kind}:x`, ancho completo, `İ` y más de 8 palabras. Todas devuelven 200 sin errores de sintaxis. Ninguna consulta es más cara que el listado vacío; el coste está en A1.
- **Zod**: `q` hasta 80 caracteres, `tipo` cerrado y `pagina` entre 1 y 25. El 400 solo detalla el campo y el mensaje de Zod, sin eco de la entrada.
- **XSS**:
  - React escapa los nombres, las marcas, las cotas y las notas.
  - La `q` reflejada sale como `value="&quot;&gt;&lt;script&gt;…"`.
  - El único `set:html` es el JSON-LD, con `<`, U+2028 y U+2029 escapados (con test).
  - El JSON-LD lleva una lista blanca: `name`, `url`, `brand` y cotas `verified` numéricas.
- **Redirecciones**: `/replicas` y `/accesorios` llevan a rutas fijas. `//evil.example`, `/%2Fevil.example/` y `/%5C%5C…` no producen un `Location` externo: queda codificado como ruta local.
- **Métodos**: `POST /api/buscar` devuelve 405 con `Allow: GET`. `checkOrigin` sigue activo.
- **Cabeceras**: el envoltorio de `worker.ts` aplica HSTS, `nosniff`, COOP, CORP, XFO y `frame-ancestors` a todas las respuestas nuevas:
  - JSON, XML y texto llevan `default-src 'none'`;
  - las páginas HTML llevan la CSP de Astro con hashes;
  - fuera de producción, `X-Robots-Tag: noindex, nofollow`;
  - el 429 y los errores, `no-store`.
- **Errores**: `api/buscar` y `sitemap` registran solo `error.name`. Las excepciones de las páginas acaban en el 500 genérico de `worker.ts`.
- **robots.txt**: falla en cerrado (`Disallow: /`) si `ENVIRONMENT` no es `production`.
- **Activo interno**: `r2_key` solo se usa como booleano y no sale en la respuesta. Ver M2 para el texto de la licencia.
- **`scripts/serve-web.mjs`**: la semilla usa `wrangler d1 execute --local --persist-to` (`scripts/db.mjs`), sin ninguna ruta a remoto, y el servidor escucha en `127.0.0.1`.
- **Dependencias**: solo se añade la del espacio de trabajo `@taller6mm/domain`. Nada externo.

## Prioridad recomendada
1. Antes de fusionar: M2 (un filtro SQL y un texto genérico) y B1 (Zod al leer). Son baratos y cierran fugas futuras.
2. Antes de abrir la preview a pruebas externas (ZAP) o en la siguiente rebanada: A1, al menos los puntos 1 y 2 (paginar en SQL y cachear los filtros), y M1 (/64 y expulsión LRU).
3. En el lanzamiento: el binding `ratelimits` o un DO, una regla del WAF, `SITE_ORIGIN` (B3) y la sal diaria (B2).
