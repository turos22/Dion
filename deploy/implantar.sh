#!/usr/bin/env bash
# Implanta ghcr.io/turos22/dion:<versao> no compose do Dion, com backup e volta automática.
# Chamado pela esteira via SSH (usuário dion-deploy, comando forçado):
#   sudo /usr/bin/bash /srv/dion/implantar.sh "$SSH_ORIGINAL_COMMAND"
set -euo pipefail
versao=${1:-}
[[ $versao =~ ^[0-9a-f]{7,40}$ ]] || { echo "erro: versão inválida" >&2; exit 2; }
aqui=$(cd "$(dirname "$0")" && pwd)
cd "$aqui"
compose=(docker compose -p dion -f "$aqui/compose.yaml")

saudavel() {
  for _ in $(seq 1 30); do
    curl -fs http://127.0.0.1:8090/api/v1/saude >/dev/null && return 0
    sleep 2
  done
  return 1
}

trocar() {
  sed -i "s/^DION_VERSAO=.*/DION_VERSAO=$1/" .env
  "${compose[@]}" up -d dion
}

anterior=$(sed -n 's/^DION_VERSAO=//p' .env)
if [ "$anterior" = "$versao" ]; then
  echo "dion:$versao já está no ar"
  exit 0
fi

docker pull "ghcr.io/turos22/dion:$versao"
docker tag "ghcr.io/turos22/dion:$versao" "dion:$versao"
/usr/bin/bash "$aqui/backup.sh" "$aqui/backups"

trocar "$versao"
if saudavel; then
  echo "dion:$versao no ar (antes: $anterior)"
  exit 0
fi

echo "erro: dion:$versao não ficou saudável; voltando para $anterior" >&2
trocar "$anterior"
saudavel || echo "erro: a versão anterior também não respondeu" >&2
exit 1
