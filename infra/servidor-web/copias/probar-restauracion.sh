#!/usr/bin/env bash
# Prueba AUTOMÁTICA del ciclo completo: copia -> borrar todo -> restaurar -> comprobar. Solo local y sin credenciales reales.
#   - repositorio restic: una carpeta temporal; contraseña: generada aquí, solo en una variable de entorno del proceso (no se escribe en disco);
#   - bases de prueba (core, mercado, busqueda, jobs y ritmo) en WAL, con un proceso escribiendo SIN PARAR en `core` mientras se hace la copia
#     (lo que demuestra que el volcado es consistente aunque la base esté viva);
#   - objetos de prueba con su suma SHA-256.
# Se lanza con `pnpm infra:copias:probar` (dentro de un contenedor Alpine con restic y sqlite) o a mano en una máquina con restic, sqlite3 y bash.
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
RAIZ="$(mktemp -d)"
trap 'kill "${ESCRITOR:-0}" 2>/dev/null || true; rm -rf "$RAIZ"' EXIT
export DATOS_DIR="$RAIZ/volumen/_data" VOLCADOS_DIR="$RAIZ/var/volcados"
export RESTIC_REPOSITORY="$RAIZ/repo"
RESTIC_PASSWORD="$(head -c 24 /dev/urandom | base64)"; export RESTIC_PASSWORD
fallos=0
ok() { echo "  ok    $1"; }
mal() { echo "  FALLA $1"; fallos=$((fallos + 1)); }
cuenta() { sqlite3 -cmd '.timeout 10000' "$1" "SELECT count(*) FROM $2"; }

echo "1. Datos de prueba"
mkdir -p "$DATOS_DIR/objetos/replicas/abc123/m4" "$DATOS_DIR/objetos/armeria/def456"
head -c 300000 /dev/urandom > "$DATOS_DIR/objetos/replicas/abc123/m4/modelo.glb"
head -c 5000 /dev/urandom > "$DATOS_DIR/objetos/armeria/def456/vista.webp"
(cd "$DATOS_DIR/objetos" && find . -type f -exec sha256sum {} + | sort -k2 > "$RAIZ/objetos.sha256")
for base in core mercado busqueda jobs ritmo; do
  sqlite3 "$DATOS_DIR/$base.sqlite" "PRAGMA journal_mode=WAL; CREATE TABLE datos (id INTEGER PRIMARY KEY, texto TEXT);
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 2000) INSERT INTO datos(texto) SELECT 'fila ' || i || ' ' || hex(randomblob(32)) FROM n;" >/dev/null
done
sqlite3 "$DATOS_DIR/busqueda.sqlite" "CREATE VIRTUAL TABLE fts USING fts5(titulo); INSERT INTO fts VALUES ('carabina m4'),('pistola hi-capa');"
# Un escritor continuo en core (como la web viva): inserta en transacciones pequeñas hasta que lo paremos.
( while true; do sqlite3 -cmd '.timeout 5000' "$DATOS_DIR/core.sqlite" "INSERT INTO datos(texto) VALUES (hex(randomblob(64)));" 2>/dev/null || true; done ) &
ESCRITOR=$!
sleep 1

echo "2. Copia (volcado consistente + restic) con core escribiéndose"
RUTAS_COPIA="$DATOS_DIR $VOLCADOS_DIR" VOLCAR="$AQUI/volcar-bases.sh" bash "$AQUI/copia.sh" >"$RAIZ/copia.log" 2>&1 || { cat "$RAIZ/copia.log"; exit 1; }
kill "$ESCRITOR" 2>/dev/null || true; wait "$ESCRITOR" 2>/dev/null || true; ESCRITOR=0
# Lo que había en el volcado (la verdad de la copia). Como se escribía mientras tanto, la base viva tiene MÁS filas.
declare -A ESPERADO
for base in core mercado busqueda jobs; do ESPERADO[$base]="$(cuenta "$VOLCADOS_DIR/$base.sqlite" datos)"; done
[ "$(cuenta "$DATOS_DIR/core.sqlite" datos)" -ge "${ESPERADO[core]}" ] && ok "core viva >= volcado (${ESPERADO[core]} filas)" || mal "el volcado de core tiene más filas que la base viva"
[ "${ESPERADO[mercado]}" = 2000 ] && ok "mercado volcada entera (2000 filas)" || mal "mercado: ${ESPERADO[mercado]} filas"
FTS_ESPERADO="$(cuenta "$VOLCADOS_DIR/busqueda.sqlite" fts)"

echo "3. Borrar todo"
rm -rf "$RAIZ/volumen" "$RAIZ/var"
[ ! -e "$DATOS_DIR" ] && ok "volumen y volcados borrados"

echo "4. Restaurar"
restic restore latest --target "$RAIZ/restaurado" >"$RAIZ/restore.log" 2>&1 || { cat "$RAIZ/restore.log"; exit 1; }
# Las bases VIVAS no deben estar en la copia: solo los volcados.
if find "$RAIZ/restaurado$DATOS_DIR" -maxdepth 1 -name '*.sqlite*' | grep -q .; then mal "la copia contiene bases vivas del volumen"; else ok "la copia no contiene .sqlite vivos (solo volcados)"; fi
NUEVO="$RAIZ/volumen-nuevo/_data"
mkdir -p "$NUEVO"
cp -a "$RAIZ/restaurado$DATOS_DIR/objetos" "$NUEVO/objetos"
PROPIETARIO="$(id -u):$(id -g)" bash "$AQUI/restaurar-bases.sh" "$RAIZ/restaurado$VOLCADOS_DIR" "$NUEVO" >/dev/null && ok "restaurar-bases.sh terminó bien" || mal "restaurar-bases.sh falló"

echo "5. Comprobar"
for base in core mercado busqueda jobs; do
  [ "$(sqlite3 "$NUEVO/$base.sqlite" 'PRAGMA integrity_check')" = ok ] && ok "$base: integrity_check ok" || mal "$base: integrity_check falla"
  [ "$(cuenta "$NUEVO/$base.sqlite" datos)" = "${ESPERADO[$base]}" ] && ok "$base: ${ESPERADO[$base]} filas, las del volcado" || mal "$base: recuento distinto"
done
[ "$(cuenta "$NUEVO/busqueda.sqlite" fts)" = "$FTS_ESPERADO" ] && ok "busqueda: la tabla FTS5 restaurada responde" || mal "busqueda: FTS5 distinto"
(cd "$NUEVO/objetos" && find . -type f -exec sha256sum {} + | sort -k2 | diff -q - "$RAIZ/objetos.sha256" >/dev/null) && ok "objetos: mismas sumas SHA-256" || mal "objetos distintos"
[ ! -e "$NUEVO/ritmo.sqlite" ] && ok "ritmo.sqlite no se restaura (se crea sola)" || mal "ritmo.sqlite no debía restaurarse"

echo "6. Una copia dañada se rechaza sin tocar el destino"
cp -a "$RAIZ/restaurado$VOLCADOS_DIR" "$RAIZ/dañado"
printf 'x' >> "$RAIZ/dañado/mercado.sqlite"
ANTES="$(sha256sum "$NUEVO/core.sqlite")"
if PROPIETARIO="$(id -u):$(id -g)" bash "$AQUI/restaurar-bases.sh" "$RAIZ/dañado" "$NUEVO" >/dev/null 2>&1; then mal "aceptó un volcado dañado"; else ok "volcado dañado rechazado"; fi
[ "$(sha256sum "$NUEVO/core.sqlite")" = "$ANTES" ] && ok "el destino quedó intacto" || mal "el destino cambió pese al rechazo"

[ "$fallos" = 0 ] && echo "TODO BIEN" || { echo "$fallos fallos"; exit 1; }
