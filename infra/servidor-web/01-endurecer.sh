#!/usr/bin/env bash
# 01 · Endurecimiento básico de la VM del servidor web (Ubuntu 24.04). Repetible (idempotente).
# Reglas: solo se entra por SSH con clave, desde la red del servidor y desde Tailscale. Nada más abierto.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

echo "== paquetes de seguridad =="
apt-get update -qq
apt-get install -y -qq ufw fail2ban unattended-upgrades chrony needrestart >/dev/null

echo "== zona horaria y hora =="
timedatectl set-timezone Europe/Madrid
systemctl enable --now chrony >/dev/null 2>&1 || true

echo "== SSH: solo clave, sin root, pocos intentos =="
cat > /etc/ssh/sshd_config.d/99-taller6mm.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
PubkeyAuthentication yes
MaxAuthTries 3
LoginGraceTime 20
ClientAliveInterval 60
ClientAliveCountMax 3
X11Forwarding no
AllowUsers taller6mm
EOF
sshd -t
systemctl reload ssh

echo "== cortafuegos (ufw): entrada solo desde redes privadas de confianza =="
ufw --force reset >/dev/null
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
for red in 192.168.226.0/24 100.64.0.0/10; do
  ufw allow from "$red" to any port 22 proto tcp comment "ssh $red" >/dev/null
  ufw allow from "$red" to any port 80,443 proto tcp comment "web de pruebas $red" >/dev/null
done
ufw allow in on tailscale0 comment "tailscale" >/dev/null 2>&1 || true
ufw --force enable >/dev/null
ufw status verbose | sed -n '1,12p'

echo "== fail2ban (sshd) =="
cat > /etc/fail2ban/jail.d/taller6mm.local <<'EOF'
[DEFAULT]
ignoreip = 127.0.0.1/8 ::1 192.168.226.0/24 100.64.0.0/10
bantime = 1h
findtime = 10m
maxretry = 4
[sshd]
enabled = true
EOF
systemctl enable --now fail2ban >/dev/null 2>&1
systemctl restart fail2ban
fail2ban-client status sshd 2>/dev/null | sed -n '1,4p' || true

echo "== actualizaciones de seguridad automáticas =="
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
cat > /etc/apt/apt.conf.d/52taller6mm-unattended <<'EOF'
Unattended-Upgrade::Automatic-Reboot "false";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
EOF
echo "endurecimiento listo"
