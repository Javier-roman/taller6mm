# 08 · Calidad, seguridad y operación

## 1. Definición de terminado
La de `CLAUDE.md`, más la revisión del subagente del área sin bloqueantes.

## 2. Estrategia de pruebas
| Nivel | Qué | Herramienta | Exigencia |
|---|---|---|---|
| Unitarias | domain, compat, market y utilidades | Vitest | Cobertura ≥ 90 % en `compat` y `market` |
| Propiedades | Motor de compatibilidad, normalización de precios | fast-check | Invariantes de docs/03 |
| Integración | Workers con D1, R2 y colas locales | Vitest con el pool de Workers (workerd) | Cada endpoint y cada consumidor |
| Contrato de fuentes | Parsers contra fixtures | Vitest | Cada fuente activa |
| E2E | Flujos críticos | Playwright | Ver lista |
| Regresión visual | `/sistema` (16 secciones), `/estado`, `/bot` y La Armería (sala y dos hojas); el Banco cuando exista | `toHaveScreenshot` de Playwright en la imagen oficial (ver §2.1) | 0,01 % de píxeles distintos |
| Accesibilidad | Todas las páginas | @axe-core/playwright + pruebas de teclado | 0 violaciones serias |
| Rendimiento | Presupuestos | Lighthouse CI + size-limit | Ver §4 |
| Seguridad | Dependencias, secretos, SAST, DAST ligero | OSV-Scanner, gitleaks, Semgrep CE, OWASP ZAP baseline (en preview) | 0 críticas o altas abiertas |

Flujos E2E críticos:
1. Navegar la Armería con teclado y con ratón.
2. Elegir réplica y montar 5 piezas.
3. Ver la explicación de una incompatibilidad y añadir el adaptador.
4. Lista de la compra.
5. Registrarse e iniciar sesión.
6. Publicar una build.
7. Dar me gusta y comentar.
8. Crear una alerta.
9. Denunciar contenido.

### 2.1 Regresión visual (S4)
Código en `apps/web/e2e-visual/` (aparte de `pnpm e2e`); instrucciones completas en su `README.md`.
- **Determinismo**: las pruebas corren siempre dentro de la imagen oficial de Playwright (`mcr.microsoft.com/playwright:v<versión>-noble@sha256:…`, la misma versión que el lockfile) con `scripts/visual.mjs`, en Windows y en el CI. Viewport 1440x900, movimiento reducido, zona UTC, un solo trabajador, fuentes cargadas, animaciones paradas y las fechas («Comprobado») enmascaradas. Las vistas horneadas de La Armería se sirven siempre como 404 y el póster se oculta: el nivel B queda fuera hasta que las imágenes estén disponibles en el CI.
- **Umbral**: 0,01 % de píxeles distintos (`maxDiffPixelRatio: 0.0001`, ~130 px en 1440x900) y `threshold: 0.2` por píxel. Diferencia medida en el mismo contenedor: 0 px. Añadir una frase a `/estado` ya falla.
- **Actualizar líneas base** (tras un cambio de diseño intencionado): `pnpm build`, `pnpm vr:actualizar`, revisar los PNG cambiados en el diff y subirlos en el mismo PR.
- **Ver un fallo**: en el CI, artefacto `regresion-visual` (informe HTML con esperado, obtenido y diferencia); en local, `pnpm --filter @taller6mm/web exec playwright show-report vr-resultados/informe`.
- **Peso**: 21 PNG, 1,6 MB en total, ninguno de más de 131 KB (`/sistema` se captura por secciones: la página entera pesaría 2,4 MB). Si crece, se pasará a Git LFS o a un artefacto del CI.

## 3. CI/CD (GitHub Actions)
**En cada PR**, por orden:
1. Instalar con el lockfile congelado.
2. Lint, typecheck, unitarias e integración.
3. Build y size-limit.
4. gitleaks, OSV y Semgrep.
5. Despliegue de preview.
6. E2E, axe y Lighthouse CI contra la preview.
7. ZAP baseline (semanal).

**En `main`**: lo mismo, más el despliegue del entorno preview (con sus migraciones). Producción se despliega con un workflow manual (`workflow_dispatch`) desde `main`, en el entorno protegido `production` y con la aprobación de Javi (ADR-0008). Rollback documentado (`wrangler rollback`).

**Previews de PR** (ADR-0008): el job que ejecuta código del PR no tiene secretos; el despliegue lo hace un `workflow_run` con la definición de `main`, que sube solo el código de la build y con la configuración de `main` (`scripts/preparar-preview.mjs`).

## 4. Presupuestos de rendimiento
| Página | LCP p75 móvil | INP | CLS | JS inicial (gz) |
|---|---|---|---|---|
| Inicio (póster) | ≤ 2,5 s | ≤ 200 ms | ≤ 0,1 | ≤ 120 KB, más ≤ 350 KB del 3D diferido |
| Catálogo y ficha | ≤ 2,0 s | ≤ 200 ms | ≤ 0,05 | ≤ 60 KB |
| Banco | Primer render usable ≤ 3,5 s en escritorio | ≤ 200 ms | ≤ 0,1 | ≤ 400 KB, incluido el 3D |
| Comunidad | ≤ 2,0 s | ≤ 200 ms | ≤ 0,05 | ≤ 80 KB |

Lighthouse en móvil: ≥ 90 en rendimiento y ≥ 95 en accesibilidad, buenas prácticas y SEO.

## 5. Accesibilidad
WCAG 2.2 AA (docs/02 §5). En cada fase, pruebas manuales de:
- solo teclado;
- lector de pantalla (NVDA o VoiceOver) en los flujos críticos;
- zoom al 200 %;
- movimiento reducido.

## 6. Seguridad (objetivo: OWASP ASVS 5.0, nivel 2)
### 6.1 Modelo de amenazas
STRIDE por componente en `docs/seguridad/modelo-amenazas.md` (Fase 0), revisado en cada fase.

Activos a proteger:
- cuentas y builds privadas;
- el panel de la Trastienda;
- la API interna de ingesta;
- los secretos de Cloudflare y GitHub;
- la reputación de la marca ante las tiendas.

### 6.2 Controles
- **Autenticación**: Better Auth con enlace mágico, OAuth (Google, Discord) y passkeys. Sesiones en cookie `HttpOnly; Secure; SameSite=Lax` con rotación y caducidad. Passkey o 2FA obligatoria para el personal.
- **Autorización**:
  - helper central `assertCan(usuario, acción, recurso)` en servidor;
  - roles (`usuario`, `colaborador`, `moderador`, `catalogador`, `admin`) más propiedad del recurso;
  - pruebas de autorización por endpoint, incluido IDOR.
- **Entradas y salidas**: Zod en todos los bordes. Astro escapa por defecto. El Markdown de usuarios pasa por lista blanca. Nada de `set:html` con datos de usuario.
- **CSRF y abuso**:
  - protección de Actions y verificación de origen;
  - límites de ritmo por hash de IP o por usuario con Durable Objects;
  - Turnstile en registro, publicación y denuncias.
- **Cabeceras**:
  - CSP estricta (con hashes, de Astro 7) y HSTS (con preload cuando proceda);
  - `X-Content-Type-Options` y `Referrer-Policy: strict-origin-when-cross-origin`;
  - `Permissions-Policy` mínima;
  - `frame-ancestors 'none'`, salvo para los embeds.
- **Subidas**:
  - tamaño máximo y tipo comprobado por bytes mágicos;
  - URL de subida firmada a un bucket privado, con cuarentena hasta la moderación automática;
  - variantes servidas solo mediante transformación sin metadatos.
- **SSRF**: nunca se descarga una URL aportada por un usuario. Las únicas descargas salen del crawler hacia dominios registrados.
- **API interna**: HMAC-SHA256 sobre el cuerpo, marca de tiempo (±5 min), nonce guardado 10 min y clave de idempotencia. El secreto se rota cada trimestre.
- **Secretos**: `wrangler secret` y secretos de GitHub con tokens de mínimo privilegio. Nunca en el repo ni en los logs. gitleaks en CI y en pre-commit. Los tokens de preview alcanzan hoy toda su cuenta, porque el panel no dejó acotarlos: riesgo aceptado en el ADR-0008, contenido con una cuenta solo para la preview (issue #11).
- **Cadena de suministro**:
  - lockfile y pnpm sin scripts de instalación, salvo lista blanca;
  - Renovate con edad mínima de versión y OSV;
  - revisión de cada dependencia nueva por `revisor-seguridad`.
- **Retirada de un modelo ya publicado** (caché inmutable de un año, `replicas/<sha12>/…`): la clave lleva el hash del contenido, así que un modelo servido puede seguir en cachés de navegador y de Cloudflare hasta un año. Para retirarlo: (1) pasar su asset a `interno` (migración o `UPDATE` con permiso; deja de listarse y de entrar en la lista blanca del Worker y devuelve 404 en origen); (2) borrar el objeto del bucket con `wrangler r2 object delete`; (3) purgar la caché de Cloudflare por URL (la ruta `/assets/replicas/<sha12>/…`); (4) quitarlo del manifiesto o dejarlo `interno` y regenerar `replicas-web.json`. Hasta la purga, las copias en caché del navegador de quien ya lo visitó pueden seguir mostrándolo: por eso un modelo con dudas de licencia no pasa a `publico` sin revisión humana. Los GLB nunca se sobrescriben en la misma clave.
- **Logs**: JSON estructurado con id de petición, sin datos personales ni secretos, y con retención limitada.
- **Divulgación responsable**: `/.well-known/security.txt` y `SECURITY.md`.

### 6.3 Privacidad por diseño (RGPD)
- Inventario de datos y finalidades.
- Minimización: sin IPs en claro (hash con sal diaria rotatoria).
- Retenciones definidas.
- Exportación y borrado de cuenta en la Taquilla.
- Analítica sin cookies (Cloudflare Web Analytics), así que no hace falta banner.
- Encargados del tratamiento documentados.

### 6.4 Protección contra extracción
Decisión de producto: lo que se vende es la **aplicabilidad** (el configurador integrado en tiendas), no el secreto del material. Se muestra todo; la protección es **contractual** (condiciones de uso y reserva de derechos) más **técnica y disuasoria**. Lo que se hace y lo que no:

**Qué NO se puede garantizar.** Quien ve algo en pantalla puede capturarlo (captura, grabación, depurador del navegador, fotografía de la pantalla). Ninguna medida de esta sección lo impide; solo suben el coste de la extracción *masiva* y automática y dejan por escrito que está prohibida. Tampoco `robots.txt`, `Content-Signal` ni `tdm-reservation` obligan a nadie: son declaraciones que cumplen los rastreadores de buena fe, y sirven de prueba de que la reserva fue expresa y legible por máquinas.

**Implementado**
- **`/robots.txt`** (`src/lib/seo.ts`): `Content-Signal: search=yes, ai-input=no, ai-train=no` (formato de [contentsignals.org](https://contentsignals.org/): una línea con pares `señal=yes|no` dentro del grupo de `User-agent`; la señal omitida no concede ni restringe), `Disallow` de `/api/`, `/buscar`, `/estado`, `/trastienda` y `/embed/` y un grupo con `Disallow: /` para los agentes de IA. La lista vive en **un solo archivo de datos**, `src/lib/agentes-ia.ts` (operador y finalidad de cada uno: entrenamiento, índice de IA, asistente a petición o token de control). Se revisa cada trimestre. Los buscadores clásicos siguen permitidos. Fuera de producción todo está cerrado, con la misma reserva.
- **Reserva TDM** ([TDMRep](https://www.w3.org/community/reports/tdmrep/CG-FINAL-tdmrep-20240510/), informe final del grupo comunitario del W3C): `/.well-known/tdmrep.json` (`location: "/"`, `tdm-reservation: 1`), política en `/.well-known/tdm-policy.json` (JSON-LD ODRL, `tdm:mine` con `obtainConsent`), cabecera `tdm-reservation: 1` en **todas** las respuestas (Worker, servidor Node y `_headers` de los estáticos) y `tdm-policy: <origen>/.well-known/tdm-policy.json` cuando `SITE_ORIGIN` está configurado (necesita URL absoluta; **hoy `SITE_ORIGIN` está vacío en producción y los estáticos de Cloudflare no la llevan**: sin dominio, solo la reserva; la política no indica aún cómo pedir licencia: con el dominio se añadirá `vcard:hasURL` hacia `/condiciones#avisos`), más `<meta name="tdm-reservation" content="1">` en el HTML. Las cabeceras prevalecen sobre el JSON. Es una especificación de un grupo comunitario, no una norma ISO/IETF; la usan editores y gestores de derechos europeos.
- **`X-Robots-Tag: noai, noimageai`** solo en `/assets/*`. Es una convención de facto (nació en plataformas de arte), **no un estándar**: la respetan algunos rastreadores y se ignora sin daño. No se pone en las fichas, para no tocar el SEO.
- **Límite de ritmo** (`lib/ritmo.ts`): `busqueda` 60/min, `fichas` 120/min y, nuevo, **`activos` 240/min** por cliente (HMAC de la IP /64 con sal diaria). **Alcance honesto:** en Cloudflare el contador es por isolate y ubicación (§6.2) y hoy la biblioteca pública son unas 40 URLs, que se bajan en segundos: este límite frena el abuso de ancho de banda y sirve para detectar, **no protege la biblioteca**. Eso lo harían las URLs firmadas (abajo) o una regla de ritmo en el borde de Cloudflare. Los tres límites **no fallan abiertos**: si el almacén del contador (en Node, `ritmo.sqlite`) lanza un error, se usa el contador en memoria del proceso (el freno sigue activo y la web no se cae), y solo si también eso falla, 503 con `Retry-After`. El error se registra como mucho una vez por minuto. El sitemap y la Trastienda conservan su política. Los assets se frenan (Worker y Node) para todo `/assets/`, antes de tocar el almacén y también para rutas que acaben en 404; la petición sin IP de cliente (local, pruebas) no se frena. «Por clave»: cuando exista la API para tiendas con claves, cada clave llevará su propio cupo (aún no hay claves).
- **Sin índices ni árboles**: solo se sirve lo que está en la lista blanca (`vistas.json` y `replicas-web.json`, por entorno); `/assets/`, `/assets/armeria/` y las rutas con `..` dan 404 (test).
- **Cabeceras de caché**: assets con hash de contenido, `public, max-age=31536000, immutable`; respuestas 429 y 503 del freno, `no-store` (que ninguna caché las propague); fichas con su `CACHE_FICHA`; búsqueda con `max-age=30`. Las respuestas no varían por usuario, así que no hace falta `Vary` propio más allá del que añade la compresión del CDN.
- **Detección**: el primer rechazo de cada cliente y límite deja una línea JSON `{evento: 'ritmo_excedido', limite}`, **sin identificador del cliente** (aunque sea un HMAC con sal diaria, sigue siendo un seudónimo de la IP; §6.3). Para no repetirla por petición se recuerda en memoria quién ya se avisó (acotada a 1000 claves: al llenarse se vacía y puede repetir el aviso). Sin cookies, sin coste ni dependencias. Es un contador de anomalías, no un bloqueo.
- **Contacto legal**: `CONTACTO_LEGAL` se da de alta como variable en el panel de Cloudflare o en el entorno del servidor, **nunca en `wrangler.jsonc` ni en el repositorio** (público); sin ella, la página remite al repositorio.
- **Condiciones de uso**: `/condiciones` (borrador, ver docs/09 §5), enlazada desde el pie del catálogo.

**Diseñado, no implementado** (exige cuentas de Cloudflare, secretos o decisiones de coste)
1. **URLs de assets firmadas y con caducidad.** Hoy la clave del asset es el hash del contenido (cacheable un año; ver «Retirada de un modelo ya publicado»). Una URL firmada (`?e=<expira>&s=<HMAC(secreto, ruta|expira)>`, validada en el Worker) obligaría a pasar por una página para obtener enlaces válidos y haría inútil un listado de URLs, a costa de la caché inmutable del navegador y del CDN. Solución a medio camino: firma con caducidad de horas y el contenido sigue cacheable por su ETag. Necesita un secreto (`wrangler secret`) y una decisión sobre la caché; **no se implementa** sin permiso.
2. **Turnstile en ráfagas sospechosas.** Con la clave de sitio y el secreto, cuando un cliente pasa de, p. ej., el 80 % de su cupo se le sirve un desafío en vez de un 429. Debe quedar tras un **interruptor de configuración desactivado por defecto** (`TURNSTILE_RAFAGAS=off`). Requiere cuenta y claves de Cloudflare: no está hecho. Accesibilidad: el desafío tiene alternativa y nunca bloquea al teclado.
3. **Entrega en la resolución necesaria.** No servir los originales: el visor recibe la variante que cabe en su tamaño en pantalla (vistas WebP a 1× y 2×, modelos con Meshopt y texturas KTX2 reducidas). Criterio de diseño (sin comprobar aún contra los assets actuales): lo publicado nunca supera lo que el visor necesita; los maestros (CAD, mallas de alta resolución, fotos de referencia) viven en R2 privado y no tienen ruta pública.
4. **Marca invisible propia en los assets derivados.** En el horneado, cada asset derivado lleva una señal propia, imperceptible y robusta a recortes y recompresión (en las imágenes, una modulación de bajo nivel en el dominio de la frecuencia; en los modelos, una perturbación mínima y determinista de la posición de vértices elegidos). Un registro privado (hash del archivo → identificador de la marca) permite demostrar el origen de una copia. Se aplica solo a los derivados, nunca a los maestros, y no sustituye al nivel de fidelidad visible. No se describe aquí la clave ni el esquema exacto; es una medida de prueba de autoría, no de prevención.

**Operación**: ante una extracción en curso, primero reducir el cupo de `activos` y, si hace falta, una regla de ritmo/WAF de Cloudflare por ASN o huella (fuera del código); después, el aviso al operador con las condiciones y la reserva TDM como base.

## 7. Observabilidad
- Logs de Workers y Sentry (errores de front y back).
- Cloudflare Web Analytics.
- Monitor externo de disponibilidad.
- Prueba sintética horaria (GitHub Actions) de los flujos críticos contra producción.
- Panel de salud de fuentes.
- Alertas a Javi por email o Discord.

## 8. Copias y recuperación
- D1 Time Travel: restauración a un punto en el tiempo, según el plan.
- Exportación semanal de `core` y `mercado` a R2 privado.
- Simulacro de restauración cada trimestre.
- `busqueda` no se copia: se reconstruye.
- Assets fuente en R2 privado, con un manifiesto de hashes en git.

## 9. Runbooks (`docs/runbooks/`)
- Desplegar y revertir.
- Restaurar D1.
- Rotar secretos.
- Una tienda pide la exclusión.
- Aviso o denuncia DSA.
- Parser roto.
- Pico de tráfico o límite del plan alcanzado.
- Incidente de seguridad: contener, evaluar y notificar a la AEPD en 72 h si procede.

## Criterios de aceptación transversales
- [ ] CI completo en verde y obligatorio para fusionar.
- [ ] Modelo de amenazas actualizado al cierre de cada fase.
- [ ] 0 hallazgos críticos o altos abiertos.
- [ ] Presupuestos cumplidos en Lighthouse CI.
