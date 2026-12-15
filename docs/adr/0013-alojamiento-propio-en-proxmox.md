# ADR-0013 · Alojamiento propio en el servidor Proxmox de Javi

- **Estado:** Propuesta (11-12-2026). Pendiente del OK de Javi sobre los puntos de la sección «Decisiones abiertas».
- **Modifica:** ADR-0001 (stack de plataforma) y ADR-0008 (entornos). Los demás apartados de ambos siguen vigentes.

## Estado de M1 (capa de plataforma, 15-12-2026)

La decisión sigue en **Propuesta**; M1 no depende de ella porque no cambia el despliegue actual. Hecho en la rama `feat/m1-capa-plataforma`:
paquete `@taller6mm/platform` con las interfaces `AlmacenDatos` (forma de D1), `AlmacenObjetos`, `Cola` y `Reloj`; implementación de
Cloudflare (D1 tal cual, R2 y Queues por adaptador) y de Node (`node:sqlite`, sistema de ficheros, cola en tabla); una misma batería
de pruebas contra ambas, y las consultas del catálogo (43 pruebas) ejecutadas también sobre SQLite con las migraciones y semillas reales.
Detalle y pendientes en `docs/informes/plan-migracion-servidor.md` (sección «Estado de M1»).

## Estado de M2 (adaptador Node y contenedor, 15-12-2026)

Hecho en `feat/m2-adaptador-node` (apilada sobre M1, sin desplegar): la web se compila para Node con `TALLER6MM_TARGET=node`, hay `apps/web/Dockerfile`,
un servicio `web` en `infra/servidor-web/compose.yaml` y el e2e corre contra el servidor Node y el contenedor. Cloudflare sigue siendo el destino por
defecto y no cambia. Detalle, resultados y riesgos en `docs/informes/plan-migracion-servidor.md` (sección «Estado de M2»).

## Contexto

Javi dispone de un servidor Proxmox propio, potente, con capacidad de sobra para una web exigente y para servir al público. La idea es
**alojar todo ahí y pagar solo el dominio**. El stack actual (ADR-0001) usa Cloudflare Workers, D1, R2, Queues, Cron, Durable Objects y
Turnstile en planes gratuitos: también cuesta ~0 €, pero ata el producto a un proveedor y a sus límites (5 M de filas leídas al día en D1,
10 ms de CPU por invocación, 3 MiB por Worker). Además, el servidor da algo que Cloudflare no da: **GPU y CPU para el pipeline de assets,
la ingesta y los renders en el mismo sitio**, y control total de los datos (RGPD).

## Decisión

Alojar la aplicación completa en una máquina virtual del Proxmox de Javi, **manteniendo Cloudflare solo como entrada gratuita**:
DNS, proxy/CDN, Tunnel y Turnstile. Eso no rompe «pagar solo el dominio» y resuelve lo que más preocupa de autoalojar: no se abren puertos,
no se expone la IP, hay TLS y mitigación de ataques sin coste.

Arquitectura objetivo (una VM de producción, otra de preview/desarrollo, separadas por el cortafuegos de Proxmox):

| Hoy (Cloudflare) | En el servidor |
|---|---|
| Workers (Astro con adaptador de Cloudflare) | Astro con adaptador **Node** detrás de Caddy, en contenedor |
| D1 (SQLite gestionado), FTS5 | **SQLite** (mismo dialecto, mismo Drizzle y mismo FTS5) con copia continua (Litestream) a almacenamiento externo; Postgres solo si SQLite se queda corto |
| R2 | Sistema de ficheros o **MinIO** servido por Caddy, con la misma lista de rutas permitidas y caché inmutable; Cloudflare lo cachea en el borde |
| Queues y Cron | Cola en base de datos o Redis (BullMQ) y temporizadores de systemd |
| Durable Objects (contadores, límites) | Redis o tabla SQLite |
| Turnstile, Better Auth, Resend | Sin cambios (funcionan en cualquier servidor) |
| Previews por PR | Contenedores efímeros en subdominios detrás de Cloudflare Access |

Se conserva la regla de «datos y red separados por entorno» del ADR-0008: producción en su propia VM y con sus propios secretos.

## Consecuencias

**A favor:** sin límites de plan, sin preocuparnos por la cuota diaria de D1; mismo sitio para web, ingesta, pipeline y GPU; datos bajo control
propio; el configurador embebible para tiendas (visión de producto) no depende de un proveedor.

**En contra, y cómo se mitiga:**
- **Disponibilidad:** un corte de luz o de internet tumba la web. Mitigación: SAI, VM con arranque automático, página de estado externa y,
  mientras no madure, **mantener el despliegue de Cloudflare como respaldo** hasta que el autoalojado lleve semanas estable.
- **Seguridad:** el parcheo y la defensa pasan a ser nuestros. Mitigación: sin puertos abiertos (Tunnel), actualizaciones automáticas,
  cortafuegos de Proxmox por VM, SSH solo con clave, secretos fuera del repositorio, revisión del `revisor-seguridad` antes de abrir al público.
- **Operación:** copias de seguridad probadas, monitorización y runbooks. Mitigación: Uptime Kuma, restic o Litestream a un destino externo gratuito
  y un runbook de restauración ensayado.
- **Coste oculto:** electricidad y tu tiempo; no es 0 € real, pero no hay factura recurrente.

## Alternativas consideradas
1. **Quedarse en Cloudflare** (estado actual): sin operación, pero con límites y dependencia.
2. **Hosting en la nube de pago:** descartado por el criterio de coste.
3. **Mixto** (web en Cloudflare, ingesta y GPU en el servidor): sigue siendo el plan de transición y el respaldo.

## Decisiones abiertas (necesito el OK de Javi)
1. ¿Se mantiene **Cloudflare delante** (gratis) o quieres exponer el servidor directamente? Recomendado: Cloudflare delante con Tunnel.
2. ¿SAI y conexión estable en el sitio donde está el servidor? ¿Subida de la línea?
3. Destino **externo** de las copias (por ejemplo R2 gratuito de 10 GB o un disco aparte en otra ubicación).
4. Quién crea la VM (Ubuntu Server 24.04 LTS, 4 vCPU, 8 GB, 100 GB) y cómo me das acceso por SSH (clave dedicada, usuario sin privilegios, con permiso expreso por uso).

## Addendum (15-12-2026, M3a): SQLite en Node, objetos en volumen y límite de ritmo

**`node:sqlite` frente a `better-sqlite3`: se mantiene `node:sqlite`.** Comprobado en la documentación oficial de Node 26
(`nodejs.org/docs/latest-v26.x/api/sqlite.html`): estabilidad **1.2, «release candidate»** (desde la v25.7.0), sin la opción
`--experimental-sqlite` y sin aviso de cambios de API. Los cambios que figuran en la serie 26.x (`setAuthorizer`, `prepare()` sin sentencias,
`undefined` enlazado como `NULL`, DEP0210/0211: `DatabaseSync` y `StatementSync` pasan a ser alias obsoletos de `Database` y `Statement`) no nos afectan o
son de documentación: nuestro envoltorio rechaza `undefined` y solo usa `DatabaseSync` (los tipos de `@types/node` 26.6 aún no declaran `Database`).
Motivos: cero dependencias nativas (`strictDepBuilds` bloquea las compilaciones y `better-sqlite3` obligaría a una excepción y a binarios por plataforma),
la versión de Node va fijada en `.node-version` y en el contenedor, y todo lo que toca SQLite pasa por `BaseDeDatosNode` (un solo archivo) y se cubre con la
batería compartida del paquete `platform`, las consultas del catálogo (FTS5 incluido) y los e2e contra el servidor Node. Si una actualización de Node rompiera la
API, se cambia solo `packages/platform/src/node/sqlite.ts`. **Se revisa** al subir de versión de Node y cuando `node:sqlite` pase a estabilidad 2; renombrar a `Database`
cuando los tipos lo declaren.

**Límite de ritmo.** `LimitadorRitmo` (contrato de `@taller6mm/platform`) tiene dos implementaciones: el contador en memoria del isolate (Cloudflare) y
`LimitadorRitmoSqlite` (Node): ventana fija por (limitador, clave) en una única sentencia atómica `INSERT … ON CONFLICT DO UPDATE … RETURNING` sobre `ritmo.sqlite`
(base propia, WAL, para no competir con `core`). Es compartido entre procesos y sobrevive a reinicios. Falla abierto (si la base falla se registra el tipo de error y la
petición pasa). **Qué falta frente al Durable Object:** no es global entre máquinas (por servidor), la ventana es fija (en el cambio de ventana caben hasta 2× el límite),
cuesta una escritura a disco por petición limitada, y no hay ventana deslizante ni cuotas por usuario autenticado; con un solo nodo web basta, y un límite global
fuerte seguirá siendo una regla del borde de Cloudflare. La IP del cliente se resolvió en M3b (ver abajo).

**Objetos.** El volumen `objetos/` usa las mismas claves que R2 (`armeria/<hash>/…`, `replicas/<sha12>/<slug>/…`); el servidor aplica la misma lista blanca por entorno,
los mismos tipos MIME, ETag/304, caché inmutable y cabeceras de seguridad. `pnpm web:node:objetos` (y `--objetos` de `web:node:preparar`) lo rellena de forma repetible
y comprobando el SHA-256 del manifiesto; solo copia a disco local.

## Addendum (15-12-2026, M3b): IP del cliente, proxy y copias

En Node, la IP del cliente es la de la conexión TCP; solo si esa conexión viene de un proxy de `TRUSTED_PROXIES` (lista explícita, vacía por defecto) se interpreta `X-Forwarded-For`, de derecha a izquierda, y se conservan `X-Forwarded-Proto/Host`.
El servidor reescribe las cabeceras y fija una interna (`x-taller6mm-ip`) que el límite de ritmo lee; el cliente nunca la fija. Alternativa descartada: confiar en `cf-connecting-ip` también en Node (falsificable sin Cloudflare delante).
Caddy filtra por `SITE_HOSTS` (421), no repite las cabeceras de seguridad de la web y registra con la IP truncada (/24, /48), sin cabeceras ni consulta (RGPD). Las bases SQLite se copian solo mediante volcados consistentes (`VACUUM INTO`);
las bases vivas no entran en restic. Detalle en `infra/servidor-web/README.md`.

## Addendum (15-12-2026, M3c): cron, cola e ingesta interna en Node

`apps/jobs` corre en Node con un planificador de cron en proceso, un consumidor de la cola en SQLite (`colaEnBaseDeDatos`) y la API interna firmada; el código de negocio (`apps/jobs/src/nucleo`) es el mismo que usará el Worker. Alternativas descartadas: temporizadores de systemd (un proceso por trabajo, sin exclusión mutua ni estado en la base común) y una librería de cron (una dependencia de servidor más para ~100 líneas de lógica que además queda probada con reloj falso).

**Lo que NO equivale a Cloudflare Queues y Cron:**
- **Un solo proceso, sin escala horizontal.** La exclusión mutua del cron es en memoria y la cola solo es segura entre consumidores gracias al `UPDATE … RETURNING` atómico de SQLite; dos procesos `jobs` ejecutarían los crons dos veces. Cloudflare reparte y escala solo.
- **Cron sin garantía de puntualidad ni de ejecución:** se mira cada 15 s; si el proceso estuvo parado se ejecuta UNA vez el último hueco perdido (no uno por hueco), y un trabajo diario cuyo hueco cae durante una parada no se recupera. Cloudflare tampoco reintenta un cron fallido, pero sí lo dispara aunque el código se haya redesplegado.
- **Entrega «al menos una vez» con arrendamiento de 60 s:** los manejadores deben ser idempotentes (hoy lo es: clave única). Sin reparto por lotes ni `max_batch_timeout`; los mensajes muertos se quedan en la tabla (no hay cola de mensajes muertos aparte) y solo se ven en el registro y en `muertos()`.
- **Escritura a disco por mensaje** y una sola base (`jobs.sqlite`) con un solo escritor a la vez; con volumen alto de lotes habría que medirlo.
- **Orden:** FIFO por visibilidad, pero un reintento adelanta o retrasa el orden respecto a mensajes posteriores (igual que en Queues).
- **Reloj:** el reloj acelerado existe solo con `ENVIRONMENT=local` y nunca afecta a la marca de tiempo ni a los nonces de la API.

**Cuándo revisarlo:** si se necesita más de un nodo, si la cola supera unos miles de mensajes por minuto, si un trabajo programado debe ejecutarse sí o sí tras una parada (pasar a registro por trabajo con recuperación explícita), o si se vuelve a Cloudflare para jobs (el código común y `mensajesDeLote` ya lo permiten).

La API interna no sale por Caddy (`/internal/*` → 404) y el servicio no publica puertos: cómo llega el crawler de GitHub Actions (túnel con ruta propia o Tailscale) se decide en M4. Detalle operativo en `infra/servidor-web/README.md`.
