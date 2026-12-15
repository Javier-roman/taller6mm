#!/usr/bin/env bash
# Volcado CONSISTENTE de las bases SQLite del servidor web a archivos sueltos, listos para que restic los copie.
# Nunca se copia un .sqlite vivo: con WAL, el archivo principal, el -wal y el -shm solo cuadran juntos, y una copia a pelo
# puede salir corrupta. `VACUUM INTO` hace una lectura con instantánea (no bloquea a quien escribe) y deja una base completa y compacta.
#
#   DATOS_DIR     carpeta del volumen con las bases        (defecto: el volumen de Docker `taller6mm_web_datos`)
#   VOLCADOS_DIR  carpeta de salida                        (defecto: /var/lib/taller6mm/volcados)
#   BASES         bases a volcar, separadas por espacios   (defecto: core mercado busqueda jobs)
#
# Qué se vuelca y qué no:
#   core, mercado   datos de verdad (catálogo, comunidad, historial de precios): se copian.
#   jobs            cola de ingesta (lotes aceptados y aún sin procesar), estado del cron y claves de idempotencia del proceso `jobs` (M3c): se copia.
#                   Un lote aceptado (202) pero no procesado solo existe ahí: sin copia se perdería al fallar el disco.
#   busqueda        índice FTS5 derivado de `core`. Reconstruible, pero hoy no hay una orden que lo regenere con datos reales
#                   y pesa poco: se copia (más barato que un error al restaurar).
#   ritmo           contadores de límite de ritmo de la última ventana (segundos o minutos): NO se copia; se crea sola al arrancar.
set -euo pipefail

DATOS_DIR="${DATOS_DIR:-/var/lib/docker/volumes/taller6mm_web_datos/_data}"
VOLCADOS_DIR="${VOLCADOS_DIR:-/var/lib/taller6mm/volcados}"
BASES="${BASES:-core mercado busqueda jobs}"

command -v sqlite3 >/dev/null || { echo "Falta sqlite3 (apt install sqlite3)." >&2; exit 2; }
install -d -m 700 "$VOLCADOS_DIR"
# Carpeta temporal en el MISMO sistema de archivos: el `mv` final es atómico y nunca queda un volcado a medias.
tmp="$(mktemp -d "$VOLCADOS_DIR/.volcando.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT

case "$VOLCADOS_DIR" in *\'*) echo "VOLCADOS_DIR no puede llevar comillas simples." >&2; exit 2;; esac
for base in $BASES; do
  [[ "$base" =~ ^[a-z0-9_]+$ ]] || { echo "Nombre de base no válido: $base" >&2; exit 2; }
  origen="$DATOS_DIR/$base.sqlite"
  [ -L "$origen" ] && { echo "$origen es un enlace simbólico: no se vuelca." >&2; exit 1; }
  [ -f "$origen" ] || { echo "No existe $origen: no se vuelca nada." >&2; exit 1; }
  # `.timeout`: si alguien escribe justo ahora, espera hasta 30 s en vez de fallar.
  sqlite3 -cmd '.timeout 30000' "$origen" "VACUUM INTO '$tmp/$base.sqlite'"
  resultado="$(sqlite3 "$tmp/$base.sqlite" 'PRAGMA integrity_check')"
  [ "$resultado" = "ok" ] || { echo "El volcado de $base no pasa integrity_check: $resultado" >&2; exit 1; }
  # Suma de comprobación para verificar la restauración sin abrir la base.
  (cd "$tmp" && sha256sum "$base.sqlite" > "$base.sqlite.sha256")
  echo "volcado $base: $(stat -c %s "$tmp/$base.sqlite") bytes"
done

# Todo o nada: solo si TODAS las bases se volcaron bien se sustituyen los volcados anteriores.
for archivo in "$tmp"/*; do mv -f "$archivo" "$VOLCADOS_DIR/$(basename "$archivo")"; done
date -u +%Y-%m-%dT%H:%M:%SZ > "$VOLCADOS_DIR/ultimo-volcado.txt"
