#!/usr/bin/env bash
# Restaura las bases SQLite desde una carpeta de volcados (la que deja `restic restore`) al volumen de datos de la web.
#   restaurar-bases.sh <carpeta-con-volcados> [carpeta-de-datos]
# La web DEBE estar parada (`docker compose stop web`): se sustituyen los archivos y se borran los -wal/-shm viejos.
# Comprueba la suma SHA-256 y `integrity_check` de cada volcado ANTES de tocar nada, y deja `ritmo.sqlite` sin tocar (se recrea sola).
set -euo pipefail
ORIGEN="${1:?uso: restaurar-bases.sh <carpeta-con-volcados> [carpeta-de-datos]}"
DESTINO="${2:-/var/lib/docker/volumes/taller6mm_web_datos/_data}"
BASES="${BASES:-core mercado busqueda}"
PROPIETARIO="${PROPIETARIO:-1000:1000}" # el usuario `node` del contenedor de la web

command -v sqlite3 >/dev/null || { echo "Falta sqlite3 (apt install sqlite3)." >&2; exit 2; }
# 1. Todo se verifica antes de tocar el destino.
for base in $BASES; do
  [ -f "$ORIGEN/$base.sqlite" ] || { echo "Falta $ORIGEN/$base.sqlite" >&2; exit 1; }
  (cd "$ORIGEN" && sha256sum -c --quiet "$base.sqlite.sha256") || { echo "La suma de $base no cuadra: copia dañada." >&2; exit 1; }
  [ "$(sqlite3 "$ORIGEN/$base.sqlite" 'PRAGMA integrity_check')" = "ok" ] || { echo "$base no pasa integrity_check." >&2; exit 1; }
done
# 2. Sustitución: copia junto al destino y `mv` atómico; los -wal/-shm viejos se quitan porque no corresponden al archivo nuevo.
install -d "$DESTINO"
for base in $BASES; do
  cp "$ORIGEN/$base.sqlite" "$DESTINO/$base.sqlite.restaurando"
  rm -f "$DESTINO/$base.sqlite-wal" "$DESTINO/$base.sqlite-shm"
  mv -f "$DESTINO/$base.sqlite.restaurando" "$DESTINO/$base.sqlite"
  if [ "$(id -u)" = "0" ]; then chown "$PROPIETARIO" "$DESTINO/$base.sqlite"; fi
  echo "restaurada $base"
done
