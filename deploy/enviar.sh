#!/usr/bin/env bash
# Constrói a imagem arm64 aqui e a envia à VM (docker save | gzip | ssh docker load). Na VM roda só `docker load`.
# Uso: enviar.sh <host-ssh> [versao=$(git rev-parse --short HEAD)]
set -euo pipefail
if [ $# -lt 1 ] || [ $# -gt 2 ]; then
  echo "uso: enviar.sh <host-ssh> [versao]" >&2
  exit 2
fi
host=$1
raiz=$(cd "$(dirname "$0")/.." && pwd)
versao=${2:-$(git -C "$raiz" rev-parse --short HEAD)}
[[ $versao =~ ^[A-Za-z0-9._-]+$ ]] || { echo "erro: versão inválida: $versao" >&2; exit 2; }
docker buildx build --platform linux/arm64 -f "$raiz/deploy/Dockerfile" -t "dion:$versao" --load "$raiz"
docker save "dion:$versao" | gzip | ssh "$host" 'gunzip | docker load'
echo "imagem dion:$versao enviada. Para trocar a versão, rode na VM:"
echo "cd /srv/dion && sed -i \"s/^DION_VERSAO=.*/DION_VERSAO=$versao/\" .env && docker compose -p dion up -d"
