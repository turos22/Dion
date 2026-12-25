#!/usr/bin/env bash
# Testa enviar.sh e levantamento.sh com um ssh falso no PATH (nunca toca em host real) e um docker falso.
set -euo pipefail
raiz=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bin"
cat >"$tmp/bin/ssh" <<'S'
#!/usr/bin/env bash
echo "ssh $*" >>"$STUB_LOG"
cat >>"$STUB_LOG.stdin"
S
cat >"$tmp/bin/docker" <<'S'
#!/usr/bin/env bash
echo "docker $*" >>"$STUB_LOG.docker"
[ "$1" = save ] && echo dados-falsos
exit 0
S
chmod +x "$tmp/bin/"*
export STUB_LOG=$tmp/log PATH="$tmp/bin:$PATH"
falha() { echo "FALHOU: $*" >&2; exit 1; }

saida=$(bash "$raiz/deploy/enviar.sh" vm-falsa v123)
[ "$(cat "$STUB_LOG")" = "ssh vm-falsa gunzip | docker load" ] || falha "comando ssh inesperado: $(cat "$STUB_LOG")"
grep -q -- '--platform linux/arm64' "$STUB_LOG.docker" || falha "buildx sem arm64"
grep -q 'dion:v123' "$STUB_LOG.docker" || falha "tag ausente"
case "$saida" in *'DION_VERSAO=v123'*'up -d'*) ;; *) falha "comando de troca não impresso" ;; esac
echo "ok: enviar.sh envia só 'gunzip | docker load'"

if bash "$raiz/deploy/enviar.sh" vm-falsa 'a;b' >/dev/null 2>&1; then falha "versão inválida aceita"; fi
echo "ok: versão inválida recusada"

: >"$STUB_LOG"; rm -f "$STUB_LOG.stdin"
bash "$raiz/deploy/levantamento.sh" vm-falsa >/dev/null
[ "$(cat "$STUB_LOG")" = "ssh vm-falsa bash -s" ] || falha "levantamento: ssh inesperado"
if grep -qE '(^|[^a-z])(rm|mv|docker (run|stop|rm|compose)|systemctl (start|stop|restart)|cat .*\.env)' "$STUB_LOG.stdin"; then falha "levantamento tem comando que altera ou lê segredo"; fi
echo "ok: levantamento.sh só lê"
echo "TUDO OK"
