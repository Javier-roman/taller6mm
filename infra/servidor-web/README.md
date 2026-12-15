# Servidor web de Taller6mm (VM en el Proxmox de Javi)

Estado: **base lista** (11-12-2026); proxy y copias de M3b hechos en local el 15-12-2026 (sin desplegar). Esta carpeta es la fuente de verdad: los scripts son repetibles y se ejecutan en la VM como `root`.

## La máquina

| | |
|---|---|
| VM | `300` · `web-taller6mm` · Ubuntu Server 24.04 LTS (imagen oficial de nube, suma SHA-256 verificada) |
| Recursos | 8 núcleos · 16 GB de RAM (mínimo 12 GB recuperable por el host) · 150 GB de disco fino · red virtio con 8 colas |
| Red | `192.168.226.77/24` (red del servidor) y Tailscale `100.69.98.21` |
| Acceso | Solo SSH con clave, usuario `taller6mm`, desde la red del servidor y Tailscale. Sin contraseña ni root |

**Regla del servidor compartido:** en el Proxmox solo se toca esta VM y el contenedor `250` (`acceso-tailscale`). Nada de lo demás.

## Orden de ejecución

1. `01-endurecer.sh`: SSH endurecido, cortafuegos `ufw` (entrada solo desde redes privadas), `fail2ban`, actualizaciones automáticas.
2. `02-ajustes-carga.sh`: ajustes del núcleo de red y límites de descriptores para mucha concurrencia, BBR, swap pequeña, registro acotado.
3. `03-docker.sh` + `compose.yaml` + `Caddyfile`: Docker oficial y pila base (Caddy, Redis, Netdata, Uptime Kuma). Todo interno en `127.0.0.1`.

## La web como contenedor (M2, sin desplegar)

`compose.yaml` define `web` (imagen de `apps/web/Dockerfile`, servidor Node, sin puertos publicados, solo accesible por Caddy en `web:8080`,
sistema de archivos de solo lectura, sin capacidades, volumen `web_datos` con SQLite y `objetos/`) y la herramienta de un solo uso `web-preparar`
(perfil `herramientas`: migra y siembra). **No está desplegado**: la VM no se toca hasta M4. Se valida en local con
`docker compose -f infra/servidor-web/compose.yaml config` y `caddy validate`. Variables: `WEB_ENVIRONMENT` (`preview` por defecto; cualquier valor
desconocido cuenta como `production`), `WEB_SITE_ORIGIN` y, para secretos como `RITMO_SECRET` y `TRASTIENDA_SECRET` (≥ 32 caracteres; la Trastienda no existe sin él), un archivo `web.env` (ignorado por git) junto al compose.

Las claves y secretos **nunca** van aquí. Las claves SSH de acceso están en el PC de Javi, fuera del repositorio.

## Proxy: Caddy delante de la web (M3b, sin desplegar)

- **Trastienda solo por red privada.** `/trastienda*` solo se sirve a los hosts de `TRASTIENDA_HOSTS` (por defecto `localhost 127.0.0.1`; en la VM, la IP de Tailscale o de la LAN); por cualquier otro host del proxy (dominio público, túnel) responde 404. Ver ADR-0014.
- **Host filtrado.** Caddy solo atiende los hosts de `SITE_HOSTS` (espacios entre ellos; por defecto `localhost 127.0.0.1`); cualquier otro recibe **421 vacío**, también en `/salud`.
  En la VM se pone la IP privada o de Tailscale desde la que se entra (variable de entorno de `docker compose`); con dominio, el dominio. No hay ningún dominio dado de alta.
- **Cabeceras.** Las de seguridad (HSTS, CSP, X-Frame-Options, Permissions-Policy…) las pone **solo la web** (`apps/web/src/lib/security-headers.ts`); Caddy no las repite en lo que proxifica
  (sin duplicados ni contradicciones) y solo pone `nosniff`, `no-store` y una CSP cerrada en lo que genera él (421, `/salud` y errores). Se quitan `Server` y `Via`. Compresión zstd/gzip.
- **Límites.** Cabeceras de hasta 16 KB; leer cabeceras 10 s, cuerpo 30 s, escribir 3 min (un `.glb` por una línea lenta), inactividad 2 min; cuerpo de petición de 1 MB como máximo
  (se corta al leerlo: hoy no hay subidas, y cada endpoint nuevo con cuerpo debe validar su propio tamaño). Salud activa de la web cada 5 s; si cae, 502 sin detalles.
- **Registro sin datos personales (RGPD).** Una IP es un dato personal y para operar no hace falta entera: se registra truncada (/24 en IPv4, /48 en IPv6, que sirve para ver abusos por zonas),
  sin cabeceras (cookies, User-Agent), sin cadena de consulta (lo que la gente busca) y sin puerto. Quedan método, ruta, estado, tamaño y duración. La retención la limita el registro de Docker (`02-ajustes-carga.sh`).
  Si algún día hace falta la IP completa (un abuso concreto), se amplía temporalmente y se anota.
- **Publicación.** Caddy escucha solo en `CADDY_ESCUCHA` (por defecto `127.0.0.1`; en la VM, la IP privada o de Tailscale). Nunca `0.0.0.0`: Docker publica saltándose `ufw`.
- **Red.** `web` y `caddy` comparten la red `interna` (`172.29.80.0/24`, Caddy con la IP fija `.2`; las automáticas salen de `.128/25`). Redis, Kuma y Netdata no están en ella. Caddy ya no publica el 443 (no hay TLS en la VM: lo termina el túnel); si el rango choca con otra red, cambiar subred, IP de Caddy y `WEB_TRUSTED_PROXIES` a la vez.

### IP del cliente y proxy de confianza

La web **solo cree** `X-Forwarded-For/Proto/Host/Port` si la conexión TCP viene de una IP de `TRUSTED_PROXIES` (`WEB_TRUSTED_PROXIES` en el compose: la IP fija de Caddy). Si no, descarta esas cabeceras y usa la IP de la conexión.
Con proxy de confianza recorre `X-Forwarded-For` de derecha a izquierda y toma la primera dirección que no es de confianza (lo que el cliente antepone a la izquierda no cuenta).
El servidor fija luego una cabecera interna (`x-taller6mm-ip`) que borra de cada petición entrante antes de escribirla; el límite de ritmo lee esa y no `cf-connecting-ip` (que en Node es falsificable). En Cloudflare no cambia nada. Código: `apps/web/src/lib/ip-cliente.ts`.
Caddy no confía en nadie: lo que el cliente mande en `X-Forwarded-For` lo sustituye por la IP real de la conexión.
**Qué cambia con túnel o dominio:** con Cloudflare Tunnel delante, a Caddy le llega la IP de `cloudflared`; habrá que añadir en el Caddyfile `trusted_proxies static <rangos de cloudflared>` y `client_ip_headers Cf-Connecting-Ip`
(así `{client_ip}` y el registro enmascarado usan la IP real), y `SITE_HOSTS` con el dominio. Caddy ya reenvía una sola IP (`header_up X-Forwarded-For {client_ip}`) y la web sigue fiándose solo de Caddy. Con otro proxy delante de Caddy, igual: declararlo en Caddy, nunca en la web.
Detrás de Docker Desktop (pruebas en Windows) todos los clientes del anfitrión se ven como la puerta de enlace de la red; en la VM Linux se ve la IP real.

Prueba de humo en local (compose levantado con otro nombre de proyecto, sin tocar nada remoto): `CADDY_PUERTO_HTTP=8088 docker compose -p t6mm-prueba up -d web caddy` (tras `--profile herramientas run --rm web-preparar`) y `infra/servidor-web/probar-proxy.sh t6mm-prueba`
(Host válido/inválido, cabeceras sin duplicar, cabeceras de IP falsificadas ignoradas, otro cliente aparte, registro sin datos personales). Después, `docker compose -p t6mm-prueba down -v`.

## Copias de seguridad (restic cifrado → Google Drive de Javi)

`04-copias.sh` instala `restic` y `rclone`, genera la contraseña de cifrado en `/etc/taller6mm-backup/restic-password` (solo `root`, no sale de la VM)
y deja un temporizador diario a las 03:30 **sin activar**. Se cifra antes de subir: el almacén externo solo guarda datos ilegibles.
El destino se llama `copias` en `rclone`; hoy apunta a Google Drive (cuenta personal, sin administrador de por medio). OneDrive del centro no sirve: pide aprobación de administrador.

Activación (una vez, por Javi, porque requiere su cuenta de Google):
1. En la VM: `sudo rclone config` → `n` → nombre **`copias`** → almacenamiento **`drive`** → dejar en blanco `client_id` y `client_secret` → `scope`: **`3`** (`drive.file`: solo ve lo que crea `rclone`)
   → `service_account_file` en blanco → avanzado `n` → «Use web browser to automatically authenticate?» **`n`**. Muestra una orden `rclone authorize "drive" "..."`.
2. En el PC de Javi (con `rclone`) ejecutar esa orden: abre el navegador, se inicia sesión con la cuenta personal de Google y devuelve un texto largo (token). Pegarlo en la VM.
3. «Configure this as a Shared Drive?» **`n`**; confirmar con `y`.
4. Probar: `sudo /usr/local/sbin/taller6mm-backup` (la primera vez crea el repositorio cifrado en la carpeta `taller6mm-copias/web-taller6mm` del Drive).
5. Activar: `sudo systemctl enable --now taller6mm-backup.timer`.
6. **Copiar la contraseña de cifrado a un gestor de contraseñas:** `sudo cat /etc/taller6mm-backup/restic-password`. Sin ella las copias no se pueden restaurar.

Contenido: configuración del servidor (`/opt/taller6mm`, SSH, cortafuegos), los **volcados de las bases** (`/var/lib/taller6mm/volcados`) y los volúmenes de Docker (en ellos van los **objetos**: modelos y vistas, archivos inmutables con el hash en la ruta).
Retención: 7 diarias, 4 semanales y 6 mensuales. Verificación de lectura cada domingo.

### Bases SQLite: qué se copia y cómo (M3b)

Los scripts viven en `copias/` y `04-copias.sh` los instala (`taller6mm-backup`, `taller6mm-dump-db`, `taller6mm-restore-db`; instala también `sqlite3`).
- **Nunca se copia una base viva.** Con WAL, el `.sqlite`, el `-wal` y el `-shm` solo cuadran juntos; una copia a pelo puede salir corrupta. `volcar-bases.sh` hace `VACUUM INTO` (lectura con instantánea, no bloquea a la web)
  a un archivo temporal, pasa `integrity_check` y guarda su SHA-256; solo si **todas** salen bien sustituye los volcados anteriores. Si el volcado falla, `taller6mm-backup` no hace la copia. Los `*.sqlite*` vivos del volumen se excluyen de restic.
- **`core` y `mercado`:** datos de verdad, se copian. **`busqueda`:** índice FTS5 derivado de `core`; reconstruible, pero hoy no hay una orden que lo regenere con datos reales y pesa poco, así que se copia (más barato que un error al restaurar).
  **`ritmo`:** contadores de una ventana de segundos o minutos; **no se copia**, se crea sola al arrancar.
- **Objetos:** `objetos/` va con los volúmenes; son archivos inmutables, no necesitan volcado. Si se pierden, `pnpm web:node:objetos` los vuelve a generar desde los binarios de origen.
- **Prueba automática de ida y vuelta:** `pnpm infra:copias:probar` (contenedor Alpine desechable, repositorio restic temporal en carpeta efímera, contraseña generada en el momento y solo en una variable de entorno del proceso, sin credenciales reales).
  Hace copia con `core` escribiéndose sin parar, borra todo, restaura, y comprueba `integrity_check`, recuentos, la tabla FTS5, las sumas de los objetos, que la copia no contiene bases vivas y que un volcado dañado se rechaza sin tocar el destino.

### Runbook: restaurar la web desde la copia

1. Parar la web: `cd /opt/taller6mm/servidor-web && docker compose stop web`.
2. Cargar el entorno de restic y elegir la instantánea: `set -a; . /etc/taller6mm-backup/env; set +a; export RCLONE_CONFIG=/root/.config/rclone/rclone.conf; restic snapshots`.
3. Restaurar a una carpeta aparte (no sobre el sistema vivo): `restic restore <id|latest> --target /restauracion`.
4. Bases: `taller6mm-restore-db /restauracion/var/lib/taller6mm/volcados` (comprueba SHA-256 e `integrity_check` de cada volcado **antes** de tocar nada, borra los `-wal/-shm` viejos y deja el propietario del usuario `node`).
   El destino por defecto es el volumen `taller6mm_web_datos`.
5. Objetos (si hacen falta): si la web pudo estar comprometida, restaurar sobre un **volumen nuevo y vacío** (`docker volume rm`/`create`) y no sobre el viejo, porque lo escribía el contenedor (enlaces simbólicos); `cp -a --no-dereference` desde `/restauracion/var/lib/docker/volumes/taller6mm_web_datos/_data/objetos/` y `chown -R 1000:1000`.
6. Arrancar y comprobar: `docker compose up -d web`, `curl -s http://127.0.0.1/salud` (con un Host de `SITE_HOSTS`) y una ficha del catálogo. Borrar `/restauracion`.
7. **Ensayo:** repetir esto en la VM de preview antes de publicar y apuntar la fecha. La prueba local no sustituye al ensayo con el almacén real.

Restaurar a mano la configuración (SSH, cortafuegos…): `restic restore latest --target /restauracion` y copiar lo necesario. **Ensayar la restauración antes de publicar** (ver la lista de seguridad del plan de migración).

## Jobs: cron, cola e ingesta interna (M3c, sin desplegar)

`compose.yaml` define `jobs` (imagen de `apps/jobs/Dockerfile`: Node 26 alpine, usuario `node`, sin `node_modules`, sistema de archivos de solo lectura, `cap_drop: ALL`, `no-new-privileges`, 256 MB, healthcheck a `/health`). **Un solo proceso** reúne:

- **Planificador de cron** en proceso: el mismo cron único de ADR-0008 (`*/15 * * * *`, UTC) que decide qué trabajos tocan (hora, día a las 03:00, semana el lunes, mes el día 1). Un trabajo no se solapa consigo mismo; la última ejecución queda en la tabla `cron_ejecuciones`.
- **Consumidor de la cola `ingesta`** (tabla `cola_mensajes`): 4 mensajes a la vez, hasta 5 entregas con retroceso exponencial (5 s, 10 s, 20 s, 40 s), mensajes muertos después, y cierre ordenado con SIGTERM (termina el lote en curso; `stop_grace_period: 40s`).
- **API interna** `POST /internal/ingest` (docs/04 §5): HMAC-SHA256 sobre método, ruta, marca de tiempo (±5 min), nonce, clave de idempotencia y SHA-256 del cuerpo; nonce de un solo uso, 1 MiB máximo, 120 lotes/min por IP, 401 uniforme. Contrato y código de firma en `apps/jobs/src/nucleo/firma.ts`.

**Red (lo más cerrado).** `jobs` no publica puertos y **Caddy no le enruta nada**: `/internal/*` recibe 404 en el borde (`probar-proxy.sh` lo comprueba). Vive en su propia red `jobs` (`internal: true`: sin salida a internet ni vecinos); solo la alcanzan los contenedores que se unan a ella (`http://jobs:8081`). Cómo llega el crawler desde GitHub Actions lo decide M4 (túnel con ruta propia, o Tailscale); hasta entonces la ingesta real no puede entrar.

**Datos y copias.** `jobs.sqlite` vive en el volumen `web_datos`, junto a las bases de la web (jobs ve toda la carpeta de datos y, si se comprometiera la web, esta podría escribir en la cola saltándose el HMAC; **riesgo abierto de la revisión de seguridad**: antes de M4, volumen propio `jobs_datos` o `volume.subpath` por base). El volcado de M3b la incluye (`BASES` por defecto: `core mercado busqueda jobs`): un lote aceptado con 202 y aún sin procesar solo existe ahí. La prueba `pnpm infra:copias:probar` la cubre.

**Secretos.** `INGEST_SECRET` (≥ 32 caracteres; `INGEST_SECRET_PREVIOUS` solo durante una rotación) en `jobs.env` junto al compose (ignorado por git). Sin él, la API responde 503. `JOBS_ENVIRONMENT` (`preview` por defecto). `JOBS_RELOJ_FACTOR` (reloj acelerado para pruebas) solo se admite con `ENVIRONMENT=local`: en cualquier otro entorno el proceso se niega a arrancar.

**Local.** `pnpm jobs:node` (desde el código fuente, datos en `.datos/web`) y `pnpm jobs:contenedor` (construye y arranca la imagen). Qué NO equivale a Cloudflare Queues y Cron y cuándo revisarlo: addendum M3c de ADR-0013.

## Primera medida de carga (proxy vacío, `k6` en la propia VM)

45.588 peticiones/s con 1.500 usuarios simultáneos, 0 fallos, p95 de 31 ms. Es el techo del proxy, no el de la aplicación.

## Pendiente

Cloudflare Tunnel y dominio (ajustar Caddy como indica «IP del cliente»), activar y ensayar las copias externas con el almacén real, pruebas de carga sobre la aplicación real y revisión de seguridad
antes de abrir al público (ver `docs/informes/plan-migracion-servidor.md`).
