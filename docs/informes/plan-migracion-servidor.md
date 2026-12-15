# Plan de migración al servidor propio (ADR-0013)

11-12-2026 · **Borrador para el OK de Javi.** Complementa al ADR-0013. Nada de esto está empezado.

## Principio

**Sin salto al vacío:** primero se prepara el código para correr en los dos sitios, después se monta el servidor, y solo cuando el autoalojado
lleva semanas estable se corta el respaldo de Cloudflare. Todo lo que se puede hacer **sin acceso al servidor** se hace ya.

## Estado del acoplamiento a Cloudflare (medido el 11-12-2026)

Poco y localizado: `apps/web/src/worker.ts`, `pages/estado.astro`, `pages/index.astro`, `astro.config.mjs` (adaptador), los `wrangler.jsonc` de `web` y
`jobs`, y el esquema Drizzle (que es SQLite estándar). **C3 añade acceso a D1 en `consultas.ts`**: conviene que ese acceso pase por una interfaz propia
antes de que se extienda, y por eso este plan empieza por ahí.

## Fases

| Fase | Qué | Necesita servidor | Responsable |
|---|---|---|---|
| M1 | **Capa de plataforma**: interfaces `Almacén de datos`, `Almacén de objetos`, `Cola` y `Reloj`, con implementación de Cloudflare (la de hoy) y de Node (SQLite, sistema de ficheros, cola en base de datos). Pruebas contra las dos | No | Agente |
| M2 | **Adaptador Node** de Astro, `Dockerfile`, `compose.yaml` (web, jobs, Caddy) y arranque local idéntico a producción; las 126 pruebas e2e pasan contra el contenedor | No | Agente |
| M3 | **Migración de datos y assets**: exportar D1 a SQLite, ajustar FTS5 y rutas de R2, con comprobación de integridad | No (se ensaya en local) | Agente |
| M4 | **VM y red**: crear VM de preview, Tunnel, DNS, cortafuegos, SSH con clave, actualizaciones automáticas, copias (Litestream/restic) y monitorización (Uptime Kuma) | **Sí** | Javi crea la VM; Claude configura por SSH con permiso |
| M5 | **CI/CD**: despliegue desde GitHub Actions por SSH o por un ejecutor propio, con previews por PR en subdominios detrás de Cloudflare Access | Sí | Agente + Javi |
| M6 | **Preview en el servidor**, en paralelo a la de Cloudflare, durante semanas; ensayo de restauración de copias | Sí | Agente |
| M7 | **Producción**: VM aparte, revisión del `revisor-seguridad`, prueba de carga y corte con respaldo en Cloudflare | Sí | Javi decide la fecha |

## Estado de M1 (15-12-2026): hecho en `feat/m1-capa-plataforma`, sin PR

**Paquete `@taller6mm/platform`** (`packages/platform`). La entrada `.` es pura y apta para Workers; las implementaciones que usan `node:*` están
solo en `./node` (nunca se reexportan desde la raíz, para no romper el bundle del Worker).

| Interfaz | Cloudflare (hoy) | Node (servidor propio) |
|---|---|---|
| `AlmacenDatos` (forma de D1: `prepare/bind/all/first/run`, `batch` transaccional) | `D1Database` tal cual (`desdeD1`, comprobado por tipos) | `BaseDeDatosNode` sobre `node:sqlite` |
| `AlmacenObjetos` (`get/head/put/delete/list`, claves validadas con Zod) | `desdeR2(bucket)` | `almacenObjetosEnFicheros(raiz)` (escritura atómica, ETag entre comillas, sin escapar de la raíz) |
| `Cola<T>` / `ColaConsumible<T>` (envío con retraso, reintentos, intentos máximos, muertos, cuerpos validados con Zod) | `colaDeCloudflare` + `mensajesDeLote` (productor y consumidor push) | `colaEnBaseDeDatos`: una tabla `cola_mensajes` sobre cualquier `AlmacenDatos` (también D1) |
| `Reloj` (`ahora()`, `relojSistema`, `relojManual`) | `relojSistema` | `relojSistema` |

**Pruebas.** Una sola batería (`test/baterias/*`) que ejecutan dos configuraciones de Vitest: `vitest.workers.config.ts` (D1 y R2 reales de
miniflare en workerd) y `vitest.node.config.ts` (SQLite y disco): 42 + 43 pruebas. Además, `packages/db/vitest.node.config.ts` ejecuta el mismo
`test/consultas.test.ts` de C3 (búsqueda FTS5 incluida, 43 pruebas) contra SQLite de Node con las migraciones y semillas reales, mediante un
shim de `cloudflare:test`/`cloudflare:workers`. Esto adelanta lo esencial de M3: FTS5 y el SQL del catálogo se comportan igual.

**Migrado (sin cambio de comportamiento):** el tipo `Db` de `consultas.ts` (ahora `LectorDatos`), `CubetaVistas`/`ObjetoVista` de `lib/vistas.ts`
y `Bindings` de `lib/catalogo.ts` (pasa de `D1Database` a `AlmacenDatos`). Solo tipos: `wrangler.jsonc` y el código en ejecución no cambian.

**Dejado a propósito para M2** (cambiar ahí implica el adaptador de Astro, no la capa): los 11 archivos que importan `env` de `cloudflare:workers`
(`worker.ts`, `middleware.ts`, `lib/sitio.ts`, `pages/{estado,buscar,robots.txt,sitemap.xml}`, `pages/{plataformas,replicas,accesorios}/[slug].astro`,
`pages/api/buscar.ts`, `components/catalogo/FichaPagina.astro`) y el `queue()`/`scheduled()` del Worker `jobs` (hoy no hay colas ni cron con lógica).
Los Durable Objects (límite de ritmo) no tienen interfaz todavía: se decidirá con la tabla SQLite de ADR-0013 cuando se toque `ritmo.ts`.

**Notas y riesgos.**
- `node:sqlite` está en Node 26 como **«release candidate» (estabilidad 1.2), no estable**. No añade dependencias; si preocupa, `better-sqlite3`
  (compilación nativa, hoy bloqueada por `strictDepBuilds`) sustituiría solo a `node/sqlite.ts`. Hay que decidirlo antes de M4.
- El doble de Cloudflare Queues es una simulación: prueba nuestro adaptador, no el servicio. La cola real no se ha ejercitado (no hay binding).
- La tabla `cola_mensajes` vive en el paquete (`crearEsquemaCola`); no hay migración en `packages/db` mientras nada la use.
- En Windows, `rename` sobre un archivo abierto da `EPERM`; el almacén de ficheros abre perezosamente y reintenta. Linux no tiene el problema.
- Cron: pasa a temporizadores de systemd en M4; no se abstrae ahora.

## Estado de M2 (15-12-2026): hecho en `feat/m2-adaptador-node`, apilada sobre M1, sin PR

**Una sola web, dos destinos.** `TALLER6MM_TARGET=node` (por defecto, Cloudflare) elige en `apps/web/astro.config.mjs` el adaptador
(`@astrojs/node` 11.1.15, modo `standalone`; la 11.2.0 exige Astro 7.5 y estamos en 7.4.7) y el alias `#entorno`, que apunta a la **única función de
composición de cada entorno**: `src/entorno/cloudflare.ts` (bindings tal cual; único archivo que importa `cloudflare:workers`) o `src/entorno/node.ts`
(SQLite en `DATA_DIR`, objetos en `DATA_DIR/objetos`, `ENVIRONMENT`/`SITE_ORIGIN`/`RITMO_SECRET` por variables de entorno; sin `ENVIRONMENT` se asume
`production`, que falla cerrado). Los 10 archivos que importaban `env` (el `worker.ts` no lo importaba: lo recibe como argumento) piden ahora
`entorno()` y trabajan con `AlmacenDatos`, `LectorObjetos` y `Reloj`. El Worker no cambia de comportamiento: `src/lib/servidor-comun.ts` aloja la cadena
que antes vivía en `worker.ts` (vistas y réplicas desde el almacén con su lista blanca por entorno, 500 sin detalles, cabeceras de seguridad) y la comparten
`worker.ts` y el servidor Node.

**Servidor Node** (`src/servidor/node.ts`, compilado con Vite a `dist-node/servidor-node/node.mjs`, todo empaquetado: la imagen no lleva `node_modules`).
Envuelve el handler de `@astrojs/node`: sirve `/assets/armeria` y `/assets/replicas` desde el almacén con la misma lista blanca (`interno` nunca, `preview`
solo en `local`/`preview`, nada en producción; comprobado con archivos de prueba), pone las mismas cabeceras y la misma CSP en TODAS las respuestas (los
estáticos reciben solo `frame-ancestors`, como `_headers` en Cloudflare) y expone `/salud`. `security.allowedDomains: [{}]` solo en el destino Node: sin
ello Astro ignora el `Host` y fabrica `http://localhost:4321` en canonical y JSON-LD (lo cazó `catalogo.spec.ts`).

**Contenedor.** `apps/web/Dockerfile` (contexto: raíz): `build` → `preparar` (migra y siembra, para un solo uso) → `web` (Node 26.13.0 alpine, usuario `node`,
sin `node_modules`, `HEALTHCHECK` a `/salud`). `infra/servidor-web/compose.yaml` añade `web` (sin puertos, solo lectura, `cap_drop: ALL`, volumen `web_datos`,
512 MB) y `web-preparar`; el Caddyfile hace `reverse_proxy web:8080`. Compose y Caddyfile validados en local; **nada desplegado**.

**Arranque local.** `pnpm web:node` (build + SQLite migrado y sembrado en `.datos/web` + servidor en 4322), `pnpm web:node:preparar`, `pnpm web:contenedor`
(construye las dos imágenes, prepara el volumen y arranca el contenedor). Migraciones propias de Node: `migrarCarpeta` (`@taller6mm/platform/node`), con la
misma tabla `d1_migrations` que D1 y una transacción por archivo (2 pruebas).

**e2e contra Node** (`E2E_TARGET=node` lanza el servidor; `E2E_BASE_URL=http://…` apunta a uno ya en marcha, p. ej. el contenedor): suite completa
contra el servidor Node, 242 pruebas: **208 pasan, 34 se saltan y 0 fallan**. Las mismas 34 se saltan en Cloudflare (faltan los binarios de réplicas y las
vistas de La Armería, que no están en el repo). `catalogo`, `replicas` y `seguridad` contra el contenedor Docker: 97 pasan, 11 se saltan, 0 fallan.
Referencia en Cloudflare: 207 pasan y 1 falla (`sistema.spec.ts`, pestañas), que pasa sola: es un flaky por carga.

**Riesgos y pendientes para M3/M4.**
- **IP del cliente.** El límite de ritmo lee `cf-connecting-ip`. Detrás de Cloudflare Tunnel llega; con Caddy expuesto directamente sería falsificable (solo
  frena peor, no abre nada) y sin la cabecera todas las visitas cuentan como `anon`. Decidirlo con el dominio y el túnel (M4).
- **Límite de ritmo.** Resuelto en M3a con `LimitadorRitmoSqlite` (ver el addendum de ADR-0013); sigue sin ser global entre máquinas.
- **`checkOrigin` y HTTPS.** Con `allowedDomains` abierto Astro respeta `X-Forwarded-Proto/Host` de Caddy; sin HTTPS delante, los POST futuros darían 403.
  Caddy debe filtrar por dominio (hoy escucha en `:80`) antes de publicar.
- **Imágenes.** El destino Node usa el servicio por defecto de Astro (`sharp`, no instalado: `allowBuilds.sharp: false`); hoy ninguna página usa `/_image`
  en servidor (el compositor del nivel B va en cliente). Revisarlo si se añaden `<Image>`.
- **Objetos.** Resuelto en M3a: `pnpm web:node:objetos` vuelca vistas de La Armería y modelos de réplica al volumen (ver el addendum de ADR-0013).
- **Durable Objects, colas y cron** siguen sin equivalente (M3/M4). `node:sqlite` sigue en «release candidate» (ver M1).

## M3a: datos y objetos propios del servidor (hecho, 15-12-2026)

- `pnpm web:node:preparar` es repetible: migra las tres bases (lo ya aplicado no se toca), aplica cada semilla `is_demo` en una transacción y comprueba la integridad
  (`integrity_check`, `foreign_key_check`). Prueba: `packages/db/test-node/preparar.test.ts` (dos pasadas, sin semilla y con datos reales intactos).
- `pnpm web:node:objetos` vuelca al volumen las vistas de La Armería y los modelos de réplica por la capa `AlmacenObjetos` (`volcarObjetos`: valida la clave,
  comprueba el SHA-256, escribe de forma atómica y no reescribe lo idéntico). Prueba de la cadena de servicio desde disco: `apps/web/src/lib/servidor-volumen.test.ts`.
- Límite de ritmo en SQLite (`ritmo.sqlite`) detrás de `LimitadorRitmo`, y decisión `node:sqlite` (se mantiene): addendum de ADR-0013.
- Fuera de M3a, para **M3b**: IP real del cliente y filtrado de dominios en Caddy, colas y cron, copias de los volúmenes (incluido `ritmo.sqlite`, que no necesita copia).

## M3b: proxy, IP del cliente y copias de las bases (hecho en local, 15-12-2026)

Rama `feat/m3b-caddy-y-copias`, solo infraestructura del servidor; nada desplegado (detalle y runbooks en `infra/servidor-web/README.md`).

- **IP del cliente.** `apps/web/src/lib/ip-cliente.ts`: las cabeceras de proxy solo se creen si la conexión viene de `TRUSTED_PROXIES` (en el compose, la IP fija de Caddy); si no se descartan, y el límite de ritmo
  lee una cabecera interna que el servidor borra y vuelve a poner en cada petición (`EntornoWeb.cabeceraIpCliente`; en Cloudflare sigue siendo `cf-connecting-ip`). 13 pruebas unitarias (IPv4, IPv6, CIDR, `::ffff:`, cadenas con IP falsa a la izquierda, saneado de cabeceras)
  más la prueba con compose: 125 peticiones con `X-Forwarded-For`/`CF-Connecting-IP` falsificados distintos cuentan como un solo cliente (120 × 200 y 429 después); otro contenedor con otra IP no comparte la cuenta.
- **Caddy.** Filtro de Host por `SITE_HOSTS` (421 vacío), cabeceras de seguridad solo de la web (sin duplicados), compresión, cuerpo máximo de 1 MB, tiempos de espera, red interna con IP fija, registro con IP truncada y sin cabeceras ni consulta. `infra/servidor-web/probar-proxy.sh`.
- **Copias.** `copias/`: volcado consistente (`VACUUM INTO`) de `core`, `mercado` y `busqueda`; `ritmo` excluida; los `.sqlite` vivos fuera de restic; restauración con verificación previa; `pnpm infra:copias:probar` hace el ciclo completo con repositorio y contraseña efímeros.
- **M3c (hecho, ver abajo):** colas y cron en Node con un proceso `jobs`. **Queda para M4:** túnel, dominio, ensayo de restauración con el almacén real, revisión del `revisor-seguridad`.
- **Riesgos abiertos.** (1) El tope de 1 MB de Caddy corta el cuerpo al leerlo, no lo rechaza de antemano: cada endpoint con cuerpo debe validar su tamaño. (2) El rango `172.29.80.0/24` puede chocar con otra red de la VM. (3) Detrás de Docker Desktop la IP de pruebas es la de la puerta de enlace.
  (4) La restauración está probada con bases sintéticas más un volcado del volumen real; falta ensayarla en la VM. (5) Revisión del `revisor-seguridad` pendiente.

## M3c: cron, cola e ingesta interna en Node (hecho en local, 15-12-2026)

Rama `feat/m3c-jobs-node`; nada desplegado. `apps/jobs` corre sin Cloudflare como proceso Node (`apps/jobs/src/servidor/node.ts`, empaquetado con Vite en una imagen sin `node_modules`), con la lógica compartida en `apps/jobs/src/nucleo/`. El Worker no cambia (sigue siendo `/health`; su prueba en workerd pasa igual).

- **Planificador** (`planificador.ts`, `cron.ts`): parser propio de cron de 5 campos en UTC (sin dependencias nuevas), exclusión mutua en memoria, registro en `cron_ejecuciones`, recuperación de huecos con UNA ejecución, y trabajos que se quedaron `en_curso` por un corte pasan a `interrumpido`. En wrangler no había crons declarados todavía: se mapea el único cron de ADR-0008 (`*/15 * * * *`) a `despachar`, que decide por frecuencia (docs/07 §6); hoy solo existe la limpieza diaria de claves de idempotencia y nonces.
- **Consumidor** (`consumidor.ts`) sobre `colaEnBaseDeDatos`: concurrencia acotada, retroceso exponencial, muertos tras 5 entregas, plazo por manejador (`AbortSignal`), cierre ordenado. Un manejador que falla o se cuelga nunca tumba el proceso.
- **API interna** (`ingesta.ts`, `firma.ts`): hasta ahora no existía en el código (solo en docs/04 §5); se implementa EL contrato documentado, sin inventar otro, y la firma vive en un único módulo que usarán el crawler y jobs. Verificación con `crypto.subtle.verify` (tiempo constante), ventana ±5 min, nonce de un solo uso, idempotencia (200 duplicado / 409 conflicto), 1 MiB, límite de ritmo SQLite, 401 uniforme, 503 si falta el secreto. El consumidor solo deja un recibo (`ingesta_recibida`); la escritura en `mercado` es de la Fase 4.
- **Contenedor y copias**: servicio `jobs` en el compose (sin puertos, `/internal/*` 404 en Caddy), `jobs.sqlite` en el volumen compartido y añadida al volcado de M3b y a su prueba de restauración.
- **Pruebas**: 61 en Node (cron, planificador con reloj falso, consumidor, API, proceso en el mismo hilo y proceso real con reloj acelerado) + 3 en workerd.
- **Riesgos abiertos**: (1) revisión del `revisor-seguridad` pendiente; (2) cómo llega el crawler a `jobs` (M4); (3) un solo proceso (ver addendum); (4) la API firmada acepta cualquier `elementos` como objetos libres: el esquema por fuente llega con la ingesta real; (5) `node:sqlite` sigue en RC.

## Lo que sigue funcionando igual

Better Auth, Turnstile, Resend, Zod, Drizzle, el sistema de diseño, el pipeline (que además pasa a correr en el mismo servidor con GPU) y las
reglas de ingesta respetuosa.

## Orden recomendado con el PR de C3 todavía abierto

1. Esperar a que C3 (#84) se fusione, para que la capa de plataforma cubra también sus consultas.
2. **M1 y M2 en una sola rama**, en dos PR pequeños.
3. M3 en cuanto M2 esté verde.
4. M4 cuando Javi tenga la VM; mientras tanto no se espera: se avanza con la trastienda y las réplicas.

## Seguridad: qué se acepta en pruebas y qué hay que cerrar antes de abrir al público

Decisión de Javi (11-12-2026): durante las pruebas se admite una postura de seguridad relajada, con la condición de que nada sea
alcanzable desde internet. **Antes de abrir al público, todo lo siguiente debe estar cerrado y comprobado** (con el `revisor-seguridad`):

| # | Pendiente | Estado el 11-12-2026 |
|---|---|---|
| 1 | Contraseña de root de Proxmox distinta, larga y en un gestor; 2FA del panel | **Pendiente (urgente, aunque sea en pruebas: servidor compartido)** |
| 2 | Acceso SSH solo por clave, contraseña desactivada, y usuario sin privilegios para el trabajo diario | Claves generadas; instalación y prueba pendientes |
| 3 | Conjunto `management` del cortafuegos de Proxmox con las IP mínimas | Hoy: la `.12` original y la puerta de Tailscale `.88` |
| 4 | ACL de Tailscale: quién llega a qué (solo el panel y SSH del Proxmox, solo a las personas de confianza) | Pendiente |
| 5 | Panel de Proxmox nunca publicado; la web pública sale por Cloudflare Tunnel desde una VM propia, no desde el host | Por hacer con la VM |
| 6 | Cortafuegos de la VM web, actualizaciones automáticas, secretos fuera del repositorio | Por hacer |
| 7 | Copias de seguridad externas y restauración ensayada | Por hacer |
| 8 | `RITMO_SECRET` y `SITE_ORIGIN` por entorno; límite de ritmo global en el borde de Cloudflare | Por hacer |
| 9 | Revisión de procedencia de las réplicas 3D antes de publicarlas (estado «pública») | Por hacer |
| 10 | Retirar la excepción de credenciales de `CLAUDE.md` si ya no hace falta | Revisar al lanzar |

## Riesgos

- **El servidor es un punto único de fallo.** Por eso el respaldo de Cloudflare se mantiene hasta M7 más unas semanas.
- **Subida de la línea:** si el servidor está tras una conexión doméstica, las imágenes pesadas salen por Cloudflare (caché inmutable) y no por la subida directa.
- **El CI actual sigue siendo de GitHub**, que es gratuito; el despliegue es lo único que se vuelve propio.
- **Tiempo de operación:** cada servicio nuevo es algo que mantener; no se añade nada que no se use.
