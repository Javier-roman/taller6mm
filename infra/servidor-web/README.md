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

Las claves y secretos **nunca** van aquí. Las claves SSH de acceso están en el PC de Javi, fuera del repositorio.

## Primera medida de carga (proxy vacío, `k6` en la propia VM)

45.588 peticiones/s con 1.500 usuarios simultáneos, 0 fallos, p95 de 31 ms. Es el techo del proxy, no el de la aplicación.

## Pendiente

Aplicación (adaptador Node de Astro), base de datos SQLite con copia continua, Cloudflare Tunnel, copias externas, pruebas de carga sobre la aplicación real y revisión de seguridad antes de abrir al público (ver `docs/informes/plan-migracion-servidor.md`).
