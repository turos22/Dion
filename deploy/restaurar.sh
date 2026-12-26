#!/usr/bin/env bash
# Restaura um dump do Dion no Postgres do compose.
# Uso: restaurar.sh [--forcar] <arquivo.dump>
# O serviço dion precisa estar parado (o script recusa se estiver rodando; ele aplica migrações ao subir):
#   docker compose -p dion stop dion
# Sem --forcar, recusa se o banco já tiver tabelas. Com --forcar, apaga antes os objetos que constam no dump (--clean); tabelas fora do dump permanecem.
# Variáveis: DION_PROJETO (padrão dion), DION_COMPOSE_ARQUIVO (padrão: compose.yaml ao lado do script, se existir).
set -euo pipefail
forcar=0
arquivo=""
for a in "$@"; do
  case "$a" in
    --forcar) forcar=1 ;;
    -*) echo "erro: opção desconhecida: $a" >&2; exit 2 ;;
    *) [ -z "$arquivo" ] || { echo "erro: informe um só arquivo" >&2; exit 2; }; arquivo=$a ;;
  esac
done
if [ -z "$arquivo" ]; then
  echo "uso: restaurar.sh [--forcar] <arquivo.dump>" >&2
  exit 2
fi
if [ ! -s "$arquivo" ]; then
  echo "erro: arquivo inexistente ou vazio: $arquivo" >&2
  exit 2
fi
projeto=${DION_PROJETO:-dion}
aqui=$(cd "$(dirname "$0")" && pwd)
arquivo_compose=${DION_COMPOSE_ARQUIVO:-}
[ -z "$arquivo_compose" ] && [ -f "$aqui/compose.yaml" ] && arquivo_compose=$aqui/compose.yaml
compose=(docker compose -p "$projeto")
[ -n "$arquivo_compose" ] && compose+=(-f "$arquivo_compose")

if "${compose[@]}" ps --status running --services | grep -qx dion; then
  echo "erro: o serviço dion está rodando; pare-o antes (docker compose -p $projeto stop dion). Nada foi alterado." >&2
  exit 1
fi

tabelas=$("${compose[@]}" exec -T postgres psql -U dion -d dion -tA \
  -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")
if [ "$tabelas" != "0" ] && [ "$forcar" -ne 1 ]; then
  echo "erro: o banco já tem $tabelas tabela(s); nada foi alterado. Use --forcar para sobrescrever." >&2
  exit 1
fi
opcoes=(--no-owner --single-transaction)
[ "$forcar" -eq 1 ] && opcoes+=(--clean --if-exists)
"${compose[@]}" exec -T postgres pg_restore -U dion -d dion "${opcoes[@]}" --exit-on-error <"$arquivo"
echo "restauração concluída: $arquivo"
