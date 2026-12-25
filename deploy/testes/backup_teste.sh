#!/usr/bin/env bash
# Teste de backup/restauração contra o compose local (projeto dion-teste, imagem dion:teste).
# Pré-requisito: docker build -f deploy/Dockerfile -t dion:teste .
set -euo pipefail
raiz=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
export DION_PROJETO=dion-teste
export DION_COMPOSE_ARQUIVO=$tmp/compose.yaml
porta=18090
base=http://127.0.0.1:$porta/api/v1
# Fixture só de teste: existe apenas no banco efêmero deste script.
email=backup@dion.test
senha=senha-backup-somente-teste

cp "$raiz/deploy/compose.yaml" "$tmp/compose.yaml"
cat >"$tmp/.env" <<ENV
DION_PG_SENHA=$(openssl rand -hex 24)
DION_URL_PUBLICA=http://127.0.0.1:$porta
DION_ORIGENS_PERMITIDAS=http://127.0.0.1:$porta
DION_ATRAS_DE_PROXY=0
DION_DOMINIO=localhost
DION_VERSAO=teste
DION_PORTA_LOCAL=$porta
ENV
c() { docker compose -p dion-teste -f "$tmp/compose.yaml" "$@"; }
derrubar() { c down -v >/dev/null 2>&1 || true; rm -rf "$tmp"; }
trap derrubar EXIT
falha() { echo "FALHOU: $*" >&2; exit 1; }
ok() { echo "ok: $*"; }

aguardar_api() {
  for _ in $(seq 1 60); do
    curl -sf "$base/saude" >/dev/null && return 0
    sleep 1
  done
  c logs --tail 30 dion >&2; falha "api não subiu em 60s"
}
aguardar_pg() {
  for _ in $(seq 1 60); do
    c exec -T postgres pg_isready -U dion -d dion >/dev/null 2>&1 && return 0
    sleep 1
  done
  falha "postgres não subiu em 60s"
}
json() { python3 -c "import sys,json; print(json.load(sys.stdin)$1)"; }
entrar() {
  curl -sf -X POST "$base/auth/entrar" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$email\",\"senha\":\"$senha\"}" | json "['acesso']"
}

echo "== Passo 1: dados, backup, down -v, restauração =="
hash=$(cd "$raiz/servidor" && go run ./cmd/hash-senha-teste "$senha")
c up -d --wait --timeout 90 >/dev/null
aguardar_api
c exec -T postgres psql -v ON_ERROR_STOP=1 -q -U dion -d dion -v email="$email" -v hash="$hash" <<'SQL'
INSERT INTO usuarios (nome, email, senha_hash) VALUES ('Backup', :'email', :'hash');
SQL
tok=$(entrar)
aut=(-H "Authorization: Bearer $tok" -H 'Content-Type: application/json')
setor=$(curl -sf -X POST "$base/setores" "${aut[@]}" -d '{"nome":"Casa","prefixo":"CAS","cor":null}' | json "['id']")
tarefa=$(curl -sf -X POST "$base/tarefas" "${aut[@]}" -d "{\"nome\":\"tarefa do backup\",\"setor_id\":\"$setor\"}" | json "['id']")
ok "conta, setor $setor e tarefa $tarefa criados"

dest=$tmp/backups
bash "$raiz/deploy/backup.sh" "$dest"
dump=$(ls "$dest"/dion-*.dump)
[ -s "$dump" ] || falha "dump vazio"
ok "dump $(stat -c %s "$dump") bytes"

c down -v >/dev/null
c up -d --wait --timeout 60 postgres >/dev/null
aguardar_pg
bash "$raiz/deploy/restaurar.sh" "$dump"
c up -d --wait --timeout 90 dion >/dev/null
aguardar_api
tok=$(entrar) || falha "login após restauração"
nome=$(curl -sf "$base/tarefas/$tarefa" -H "Authorization: Bearer $tok" | json "['nome']")
[ "$nome" = "tarefa do backup" ] || falha "tarefa não restaurada: $nome"
ok "login e tarefa existem após a restauração"

echo "== Passo 2: rotação =="
rm -f "$dest"/dion-*.dump
touch -d '20 days ago' "$dest/dion-20000101-000000.dump"
touch -d '13 days ago' "$dest/dion-20000102-000000.dump"
touch -d '20 days ago' "$dest/outro-arquivo.txt"
bash "$raiz/deploy/backup.sh" "$dest" >/dev/null
[ ! -e "$dest/dion-20000101-000000.dump" ] || falha "dump de 20 dias não foi apagado"
[ -e "$dest/dion-20000102-000000.dump" ] || falha "dump de 13 dias foi apagado"
[ -e "$dest/outro-arquivo.txt" ] || falha "arquivo estranho foi apagado"
[ "$(ls "$dest"/dion-*.dump | wc -l)" = 2 ] || falha "esperado 2 dumps"
ok "só o dump velho foi apagado"

echo "== Passo 3: recusa sem --forcar =="
dump=$(ls -t "$dest"/dion-*.dump | head -1)
if saida=$(bash "$raiz/deploy/restaurar.sh" --forcar "$dump" 2>&1); then falha "restaurou com o dion rodando"; fi
case "$saida" in *"serviço dion está rodando"*) ;; *) falha "mensagem de recusa (dion rodando) inesperada: $saida" ;; esac
ok "recusado com o dion rodando, mensagem confere"
c stop dion >/dev/null
if saida=$(bash "$raiz/deploy/restaurar.sh" "$dump" 2>&1); then falha "restaurou sobre banco com dados sem --forcar"; fi
case "$saida" in *"o banco já tem"*"Use --forcar"*) ;; *) falha "mensagem de recusa (banco com dados) inesperada: $saida" ;; esac
n=$(c exec -T postgres psql -U dion -d dion -tA -c 'SELECT count(*) FROM tarefas')
[ "$n" = 1 ] || falha "banco foi alterado pela recusa"
ok "recusado com saída diferente de 0 e banco intacto"
bash "$raiz/deploy/restaurar.sh" --forcar "$dump"
ok "--forcar restaurou sobre banco existente"
echo "TUDO OK"
