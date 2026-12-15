#!/usr/bin/env bash
# Copia cifrada del servidor web con restic (se instala como /usr/local/sbin/taller6mm-backup; la lanza el temporizador diario).
# Lee el repositorio y la contraseña de /etc/taller6mm-backup/env (RESTIC_REPOSITORY, RESTIC_PASSWORD_FILE). Para las pruebas locales
# (copias/probar-restauracion.sh) todo es sustituible por variables de entorno y el repositorio es una carpeta temporal.
#   VOLCAR          orden que vuelca las bases        (defecto: taller6mm-dump-db)
#   RUTAS_COPIA     qué copiar, separado por espacios (defecto: configuración, volcados y volúmenes de Docker)
#   DATOS_DIR       carpeta de las bases vivas        (defecto: volumen taller6mm_web_datos)
#   VOLCADOS_DIR    carpeta de los volcados           (defecto: /var/lib/taller6mm/volcados)
set -euo pipefail

if [ -r /etc/taller6mm-backup/env ] && [ -z "${RESTIC_REPOSITORY:-}" ]; then set -a; . /etc/taller6mm-backup/env; set +a; fi
: "${RESTIC_REPOSITORY:?falta RESTIC_REPOSITORY}"
DATOS_DIR="${DATOS_DIR:-/var/lib/docker/volumes/taller6mm_web_datos/_data}"
VOLCADOS_DIR="${VOLCADOS_DIR:-/var/lib/taller6mm/volcados}"
VOLCAR="${VOLCAR:-/usr/local/sbin/taller6mm-dump-db}"
RUTAS_COPIA="${RUTAS_COPIA:-/opt/taller6mm /etc/ssh /etc/ufw /etc/fail2ban /etc/taller6mm-backup/env $VOLCADOS_DIR /var/lib/docker/volumes}"

# Con rclone (Google Drive de Javi), falla con un mensaje claro si el destino no está autorizado.
if [[ "$RESTIC_REPOSITORY" == rclone:* ]]; then
  if ! rclone listremotes --config /root/.config/rclone/rclone.conf 2>/dev/null | grep -q '^copias:'; then
    echo "El destino de copias no está autorizado todavía: ejecuta 'sudo rclone config' (ver infra/servidor-web/README.md, «Copias»)." >&2
    exit 2
  fi
  export RCLONE_CONFIG=/root/.config/rclone/rclone.conf
fi
restic cat config >/dev/null 2>&1 || restic init

# 1. Volcado consistente de las bases. Si falla, NO se hace la copia: mejor ninguna que una con bases viejas sin avisar.
DATOS_DIR="$DATOS_DIR" VOLCADOS_DIR="$VOLCADOS_DIR" "$VOLCAR"

# 2. Copia. Las bases VIVAS (*.sqlite, -wal y -shm del volumen) se excluyen: su copia buena es el volcado. Los objetos (modelos y vistas)
#    son archivos inmutables con el hash en la ruta, así que se copian tal cual con el resto del volumen.
# shellcheck disable=SC2086
restic backup --one-file-system --exclude-caches --tag diaria \
  --exclude "$DATOS_DIR/*.sqlite" --exclude "$DATOS_DIR/*.sqlite-wal" --exclude "$DATOS_DIR/*.sqlite-shm" \
  --exclude /var/lib/docker/volumes/taller6mm_netdata_cache \
  $RUTAS_COPIA

restic forget --tag diaria --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune
# Una vez por semana, verificación de que los datos se pueden leer.
if [ "$(date +%u)" = "7" ]; then restic check --read-data-subset=5%; fi
echo "copia terminada: $(date -Is)"
