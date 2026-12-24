#!/usr/bin/env bash
set -euo pipefail
nome=dion-banco-teste
if podman container exists "$nome"; then
  podman start "$nome" >/dev/null
else
  podman run -d --name "$nome" -p 55432:5432 \
    -e POSTGRES_USER=dion -e POSTGRES_PASSWORD=dion \
    docker.io/library/postgres:17-alpine >/dev/null
fi
for _ in $(seq 1 60); do
  podman exec "$nome" pg_isready -U dion -h 127.0.0.1 >/dev/null 2>&1 && break
  sleep 1
done
echo 'export DION_TESTE_BANCO_URL=postgres://dion:dion@localhost:55432/postgres?sslmode=disable'
