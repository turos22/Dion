#!/usr/bin/env bash
# Ponta a ponta: banco dion_e2e novo, servidor real servindo web/dist, Playwright.
set -euo pipefail
raiz=$(cd "$(dirname "$0")/.." && pwd)
banco=dion-banco-teste
# Fixture só de teste: conta e senha existem apenas no banco efêmero dion_e2e.
export DION_E2E_EMAIL=e2e@dion.test
export DION_E2E_SENHA=senha-e2e-somente-teste
porta=8080
if (exec 3<>"/dev/tcp/127.0.0.1/$porta") 2>/dev/null; then
  echo "erro: a porta $porta já está em uso; libere-a antes de rodar o e2e" >&2
  exit 1
fi
tmp=$(mktemp -d)
pid=""

psql_admin() { podman exec -i "$banco" psql -v ON_ERROR_STOP=1 -q -U dion -d postgres "$@"; }

derrubar() {
  if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  fi
  psql_admin -c 'DROP DATABASE IF EXISTS dion_e2e WITH (FORCE)' >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap derrubar EXIT

source <("$raiz/scripts/banco-teste.sh")
psql_admin -c 'DROP DATABASE IF EXISTS dion_e2e WITH (FORCE)' -c 'CREATE DATABASE dion_e2e'
export DION_BANCO_URL=postgres://dion:dion@localhost:55432/dion_e2e?sslmode=disable
export DION_URL_PUBLICA=http://localhost:$porta
export DION_ENDERECO=127.0.0.1:$porta
export DION_WEB_DIR=$raiz/web/dist

(cd "$raiz" && pnpm --filter web build >/dev/null)
(cd "$raiz/servidor" && go build -o "$tmp/dion" ./cmd/dion && go build -o "$tmp/hash" ./cmd/hash-senha-teste)
"$tmp/dion" migrar
hash=$("$tmp/hash" "$DION_E2E_SENHA")
podman exec -i "$banco" psql -v ON_ERROR_STOP=1 -q -U dion -d dion_e2e \
  -v email="$DION_E2E_EMAIL" -v hash="$hash" <<'SQL'
INSERT INTO usuarios (nome, email, senha_hash) VALUES ('E2E', :'email', :'hash');
SQL

"$tmp/dion" servir >"$tmp/servidor.log" 2>&1 &
pid=$!
pronto=0
for _ in $(seq 1 50); do
  if curl -sf "http://localhost:$porta/" >/dev/null; then pronto=1; break; fi
  kill -0 "$pid" 2>/dev/null || { cat "$tmp/servidor.log"; exit 1; }
  sleep 0.2
done
if [ "$pronto" -ne 1 ]; then
  echo "erro: servidor não respondeu em 10s" >&2
  cat "$tmp/servidor.log"
  exit 1
fi

export E2E_URL=http://localhost:$porta
if ! (cd "$raiz/web" && pnpm exec playwright test "$@"); then
  echo "--- log do servidor ---"; tail -n 50 "$tmp/servidor.log"
  exit 1
fi
