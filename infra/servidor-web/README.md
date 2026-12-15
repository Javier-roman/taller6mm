# Servidor web de Taller6mm (VM en el Proxmox de Javi)

Estado: **base lista** (11-12-2026). Esta carpeta es la fuente de verdad: los scripts son repetibles y se ejecutan en la VM como `root`.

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
desconocido cuenta como `production`), `WEB_SITE_ORIGIN` y, para secretos como `RITMO_SECRET`, un archivo `web.env` (ignorado por git) junto al compose.

Las claves y secretos **nunca** van aquí. Las claves SSH de acceso están en el PC de Javi, fuera del repositorio.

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

Contenido: configuración del servidor (`/opt/taller6mm`, SSH, cortafuegos), volúmenes de Docker y `/var/lib/taller6mm` (donde irán los volcados de la base de datos).
Retención: 7 diarias, 4 semanales y 6 mensuales. Verificación de lectura cada domingo.

Restaurar: `set -a; . /etc/taller6mm-backup/env; set +a; export RCLONE_CONFIG=/root/.config/rclone/rclone.conf; restic snapshots; restic restore latest --target /restauracion`.
**Ensayar la restauración antes de publicar** (ver la lista de seguridad del plan de migración).

## Primera medida de carga (proxy vacío, `k6` en la propia VM)

45.588 peticiones/s con 1.500 usuarios simultáneos, 0 fallos, p95 de 31 ms. Es el techo del proxy, no el de la aplicación.

## Pendiente

Aplicación (adaptador Node de Astro), base de datos SQLite con copia continua, Cloudflare Tunnel, copias externas, pruebas de carga sobre la aplicación real y revisión de seguridad antes de abrir al público (ver `docs/informes/plan-migracion-servidor.md`).
