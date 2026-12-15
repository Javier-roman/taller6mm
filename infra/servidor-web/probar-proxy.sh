#!/usr/bin/env bash
# Prueba de humo del proxy (Caddy + web) en un compose YA levantado EN LOCAL. No toca nada remoto.
#   CADDY_PUERTO_HTTP=8088 docker compose -p t6mm-prueba up -d web caddy      (tras migrar con web-preparar)
#   CADDY_PUERTO_HTTP=8088 infra/servidor-web/probar-proxy.sh t6mm-prueba
# Comprueba: Host válido e inválido, cabeceras de seguridad sin duplicar, IP de cliente con cabeceras falsificadas y registro sin datos personales.
set -euo pipefail
PROYECTO="${1:?uso: probar-proxy.sh <proyecto-compose>}"
BASE="http://127.0.0.1:${CADDY_PUERTO_HTTP:-80}"
RED="${PROYECTO}_interna"
fallos=0
ok() { echo "  ok    $1"; }
mal() { echo "  FALLA $1"; fallos=$((fallos + 1)); }
espera() { [ "$2" = "$3" ] && ok "$1 ($2)" || mal "$1: esperado $3, recibido $2"; }
codigo() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

echo "Host"
espera "Host válido (localhost)" "$(codigo -H 'Host: localhost' "$BASE/")" 200
espera "Host válido con puerto" "$(codigo -H "Host: localhost:${CADDY_PUERTO_HTTP:-80}" "$BASE/")" 200
espera "Host desconocido" "$(codigo -H 'Host: evil.test' "$BASE/")" 421
espera "Host desconocido en /salud" "$(codigo -H 'Host: evil.test' "$BASE/salud")" 421
cuerpo="$(curl -s -H 'Host: evil.test' "$BASE/")"
[ -z "$cuerpo" ] && ok "421 sin cuerpo" || mal "421 con cuerpo: $cuerpo"

echo "API interna de jobs"
espera "/internal/ingest no sale por Caddy" "$(codigo -X POST -H 'Host: localhost' "$BASE/internal/ingest")" 404
espera "/internal/cualquiera no sale por Caddy" "$(codigo -H 'Host: localhost' "$BASE/internal/x")" 404

echo "Cabeceras"
cab="$(curl -s -o /dev/null -D - -H 'Host: localhost' "$BASE/api/buscar?q=m4")"
for h in strict-transport-security content-security-policy x-frame-options x-content-type-options referrer-policy permissions-policy; do
  n="$(printf "%s\n" "$cab" | grep -ic "^$h:" || true)"
  espera "cabecera $h una sola vez" "$n" 1
done
printf '%s\n' "$cab" | grep -qi '^server:' && mal "no debe haber Server" || ok "sin cabecera Server"
printf '%s\n' "$cab" | grep -qi '^via:' && mal "no debe haber Via" || ok "sin cabecera Via"

echo "IP del cliente (límite de ritmo de fichas: 120/min por cliente)"
codigos="$(for i in $(seq 1 125); do
  curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: localhost' -H "X-Forwarded-For: 10.1.$i.9, 8.8.$i.8" \
    -H "CF-Connecting-IP: 9.9.$i.9" -H "X-Taller6mm-IP: 7.7.$i.7" "$BASE/plataformas/m4a1"
done | sort | uniq -c | tr -s ' ' | tr '\n' ';')"
case "$codigos" in
  *" 429"*) ok "cabeceras falsificadas desde fuera ignoradas (todas cuentan como el mismo cliente): $codigos" ;;
  *) mal "no hubo 429: se aceptó una IP falsificada ($codigos)" ;;
esac
otro="$(MSYS_NO_PATHCONV=1 docker run --rm --network "$RED" curlimages/curl -s -o /dev/null -w '%{http_code}' -H 'Host: localhost' http://172.29.80.2/plataformas/m4a1)"
# Lo que importa es que NO reciba 429: sin semilla la ficha da 404 y con semilla 200, y ambos prueban que su cuenta es aparte.
[ "$otro" != 429 ] && [ -n "$otro" ] && [ "$otro" != 000 ] && ok "otro cliente (otra IP) no comparte la cuenta del bloqueado ($otro)" \
  || mal "otro cliente (otra IP) comparte la cuenta del bloqueado: recibido $otro"

echo "Registro (sin datos personales)"
log="$(docker compose -p "$PROYECTO" logs caddy --no-log-prefix --since 2m 2>&1 | grep 'handled request' | tail -50)"
[ -n "$log" ] || mal "no hay líneas de registro"
printf '%s\n' "$log" | grep -q 'q=m4' && mal "el registro contiene la cadena de consulta" || ok "sin cadena de consulta"
printf '%s\n' "$log" | grep -qiE '"(headers|resp_headers)"|user-agent|cookie' && mal "el registro contiene cabeceras" || ok "sin cabeceras"
printf '%s\n' "$log" | grep -qE '"remote_ip":"[0-9.]+\.[1-9][0-9]*"' && mal "IP sin truncar" || ok "IP truncada a /24"

[ "$fallos" = 0 ] && echo "TODO BIEN" || { echo "$fallos fallos"; exit 1; }
