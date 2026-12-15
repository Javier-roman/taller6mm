#!/usr/bin/env bash
# 04 · Copias de seguridad cifradas a un almacén externo (restic + rclone; hoy, Google Drive de Javi). Repetible.
# Qué hace: instala las herramientas, genera la contraseña de cifrado SOLO en la VM, instala el script y el temporizador diario.
# El temporizador queda DESACTIVADO hasta que Javi autorice el destino (ver README, sección «Copias»).
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
AQUI="$(cd "$(dirname "$0")" && pwd)"

apt-get install -y -qq restic rclone sqlite3 >/dev/null
install -d -m 700 /etc/taller6mm-backup /root/.config/rclone

# Contraseña del repositorio cifrado: se genera una vez y no sale de la VM. Javi la copia a su gestor de contraseñas.
if [ ! -s /etc/taller6mm-backup/restic-password ]; then
  umask 077
  head -c 48 /dev/urandom | base64 | tr -d '\n=+/' | head -c 48 > /etc/taller6mm-backup/restic-password
fi
chmod 600 /etc/taller6mm-backup/restic-password

cat > /etc/taller6mm-backup/env <<'EOF'
RESTIC_REPOSITORY=rclone:copias:taller6mm-copias/web-taller6mm
RESTIC_PASSWORD_FILE=/etc/taller6mm-backup/restic-password
EOF
chmod 600 /etc/taller6mm-backup/env

# Los scripts viven en el repositorio (copias/) y se instalan tal cual; así lo que se prueba en local (pnpm infra:copias:probar) es lo que corre.
install -m 750 "$AQUI/copias/copia.sh" /usr/local/sbin/taller6mm-backup
install -m 750 "$AQUI/copias/volcar-bases.sh" /usr/local/sbin/taller6mm-dump-db
install -m 750 "$AQUI/copias/restaurar-bases.sh" /usr/local/sbin/taller6mm-restore-db
install -d -m 750 /var/lib/taller6mm /var/lib/taller6mm/volcados

cat > /etc/systemd/system/taller6mm-backup.service <<'EOF'
[Unit]
Description=Copia cifrada diaria del servidor web (restic a un almacén externo)
Wants=network-online.target
After=network-online.target
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/taller6mm-backup
Nice=10
IOSchedulingClass=idle
EOF
cat > /etc/systemd/system/taller6mm-backup.timer <<'EOF'
[Unit]
Description=Temporizador de la copia diaria
[Timer]
OnCalendar=*-*-* 03:30:00
RandomizedDelaySec=20m
Persistent=true
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
# El temporizador NO se activa aquí: se activa tras autorizar OneDrive (systemctl enable --now taller6mm-backup.timer).
restic version | head -1; rclone version | head -1
echo "herramientas y script de copias listos (temporizador sin activar)"
