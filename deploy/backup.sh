#!/usr/bin/env bash
# Backup do Postgres do Dion: pg_dump -Fc em <destino>/dion-AAAAMMDD-HHMMSS.dump, retenção de 14 dias.
# Uso: backup.sh [destino=/srv/dion/backups]
# Variáveis: DION_PROJETO (padrão dion), DION_COMPOSE_ARQUIVO (padrão: compose.yaml ao lado do script, se existir).
set -euo pipefail
umask 077
destino=${1:-/srv/dion/backups}
projeto=${DION_PROJETO:-dion}
aqui=$(cd "$(dirname "$0")" && pwd)
arquivo_compose=${DION_COMPOSE_ARQUIVO:-}
[ -z "$arquivo_compose" ] && [ -f "$aqui/compose.yaml" ] && arquivo_compose=$aqui/compose.yaml
compose=(docker compose -p "$projeto")
[ -n "$arquivo_compose" ] && compose+=(-f "$arquivo_compose")

mkdir -p "$destino"
final=$destino/dion-$(date +%Y%m%d-%H%M%S).dump
tmp=$final.tmp
trap 'rm -f "$tmp"' EXIT

if ! "${compose[@]}" exec -T postgres pg_dump -U dion -Fc dion >"$tmp"; then
  echo "erro: pg_dump falhou" >&2
  exit 1
fi
if [ ! -s "$tmp" ]; then
  echo "erro: dump vazio" >&2
  exit 1
fi
mv "$tmp" "$final"
find "$destino" -maxdepth 1 -name 'dion-*.dump' -type f -mtime +14 -delete
echo "backup gravado: $final"
