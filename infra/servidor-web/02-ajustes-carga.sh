#!/usr/bin/env bash
# 02 · Ajustes del sistema para soportar mucha concurrencia. Repetible. Valores prudentes y comentados.
set -euo pipefail

echo "== red y conexiones =="
cat > /etc/sysctl.d/90-taller6mm-carga.conf <<'EOF'
# Cola de conexiones entrantes y backlog de la tarjeta
net.core.somaxconn = 4096
net.ipv4.tcp_max_syn_backlog = 8192
net.core.netdev_max_backlog = 16384
# Reutilizar y liberar antes las conexiones cerradas; más puertos efímeros
net.ipv4.tcp_fin_timeout = 15
net.ipv4.tcp_tw_reuse = 1
net.ipv4.ip_local_port_range = 10240 65000
# Protección frente a SYN flood y spoofing
net.ipv4.tcp_syncookies = 1
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.default.rp_filter = 1
# Ventanas TCP razonables para muchas conexiones
net.core.rmem_max = 16777216
net.core.wmem_max = 16777216
net.ipv4.tcp_rmem = 4096 87380 16777216
net.ipv4.tcp_wmem = 4096 65536 16777216
net.ipv4.tcp_congestion_control = bbr
net.core.default_qdisc = fq
# Descriptores de fichero y memoria
fs.file-max = 2097152
fs.inotify.max_user_watches = 524288
vm.swappiness = 10
vm.overcommit_memory = 1
EOF
modprobe tcp_bbr 2>/dev/null || true
sysctl --system >/dev/null
sysctl net.core.somaxconn net.ipv4.tcp_congestion_control vm.swappiness | sed 's/^/  /'

echo "== límites de descriptores =="
cat > /etc/security/limits.d/90-taller6mm.conf <<'EOF'
*    soft nofile 1048576
*    hard nofile 1048576
root soft nofile 1048576
root hard nofile 1048576
EOF
mkdir -p /etc/systemd/system.conf.d
cat > /etc/systemd/system.conf.d/90-taller6mm.conf <<'EOF'
[Manager]
DefaultLimitNOFILE=1048576
EOF
systemctl daemon-reexec || true

echo "== swap pequeña de seguridad (2 GB) =="
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
swapon --show | sed 's/^/  /'

echo "== registro del sistema acotado =="
mkdir -p /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/90-taller6mm.conf <<'EOF'
[Journal]
SystemMaxUse=1G
MaxRetentionSec=1month
EOF
systemctl restart systemd-journald
echo "ajustes de carga listos"
