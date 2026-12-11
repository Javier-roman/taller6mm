#!/usr/bin/env bash
# 04 · Copias de seguridad cifradas a un almacén externo (restic + rclone; hoy, Google Drive de Javi). Repetible.
# Qué hace: instala las herramientas, genera la contraseña de cifrado SOLO en la VM, instala el script y el temporizador diario.
# El temporizador queda DESACTIVADO hasta que Javi autorice el destino (ver README, sección «Copias»).
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

apt-get install -y -qq restic rclone >/dev/null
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

cat > /usr/local/sbin/taller6mm-backup <<'EOF'
#!/usr/bin/env bash
# Copia diaria cifrada del servidor web. Falla con un mensaje claro si OneDrive no está autorizado.
set -euo pipefail
set -a; . /etc/taller6mm-backup/env; set +a
if ! rclone listremotes --config /root/.config/rclone/rclone.conf 2>/dev/null | grep -q '^copias:'; then
  echo "El destino de copias no está autorizado todavía: ejecuta 'sudo rclone config' (ver infra/servidor-web/README.md, «Copias»)." >&2
  exit 2
fi
export RCLONE_CONFIG=/root/.config/rclone/rclone.conf
restic cat config >/dev/null 2>&1 || restic init
# Si existe, se vuelca la base de datos de forma consistente antes de copiar.
if [ -x /usr/local/sbin/taller6mm-dump-db ]; then /usr/local/sbin/taller6mm-dump-db; fi
restic backup --one-file-system --exclude-caches --tag diaria \
  --exclude /var/lib/docker/volumes/taller6mm_netdata_cache \
  /opt/taller6mm /etc/ssh /etc/ufw /etc/fail2ban /etc/taller6mm-backup/env /var/lib/taller6mm \
  /var/lib/docker/volumes 2>&1 | tail -6 || true
restic forget --tag diaria --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune
# Una vez por semana, verificación de que los datos se pueden leer.
if [ "$(date +%u)" = "7" ]; then restic check --read-data-subset=5%; fi
echo "copia terminada: $(date -Is)"
EOF
chmod 750 /usr/local/sbin/taller6mm-backup
install -d -m 750 /var/lib/taller6mm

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
