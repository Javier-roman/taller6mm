#!/usr/bin/env bash
# 03 · Docker (repositorio oficial) y pila base: caché Redis, proxy Caddy, métricas y vigilante de disponibilidad.
# Todo escucha en 127.0.0.1 salvo Caddy (80/443), que el cortafuegos (ufw) limita a redes privadas.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
AQUI="$(cd "$(dirname "$0")" && pwd)"
DESTINO=/opt/taller6mm/servidor-web

echo "== Docker oficial =="
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list
  apt-get update -qq
  apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin >/dev/null
fi
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" },
  "live-restore": true,
  "userland-proxy": false,
  "default-ulimits": { "nofile": { "Name": "nofile", "Hard": 1048576, "Soft": 1048576 } }
}
EOF
systemctl enable --now docker >/dev/null
systemctl restart docker
usermod -aG docker taller6mm
docker --version; docker compose version

echo "== pila base =="
mkdir -p "$DESTINO"
if [ "$AQUI" != "$DESTINO" ]; then cp -a "$AQUI"/. "$DESTINO"/; fi
cd "$DESTINO"
docker compose pull -q
docker compose up -d
sleep 8
docker compose ps --format 'table {{.Name}}\t{{.Status}}\t{{.Ports}}'
echo "pila base lista"
