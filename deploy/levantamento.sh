#!/usr/bin/env bash
# Levantamento SOMENTE LEITURA da VM, via ssh. Não altera nada e não lê .env nem segredos.
# Uso: levantamento.sh <host-ssh>
set -euo pipefail
if [ $# -ne 1 ]; then
  echo "uso: levantamento.sh <host-ssh>" >&2
  exit 2
fi
host=$1
ssh "$host" 'bash -s' <<'REMOTO'
sec() { printf '\n== %s ==\n' "$1"; }
sec "arquitetura";  uname -m
sec "docker";       docker version --format 'cliente {{.Client.Version}} / servidor {{.Server.Version}}' 2>&1
sec "contêineres";  docker ps --format '{{.Names}} {{.Image}} {{.Ports}}' 2>&1
sec "redes";        docker network ls 2>&1
sec "volumes";      docker volume ls 2>&1
sec "portas 80 443 5432 8080 8090"
ss -ltnp 2>/dev/null | awk 'NR==1 || $4 ~ /:(80|443|5432|8080|8090)$/'
sec "proxies (systemd)"
systemctl list-units --type=service 2>/dev/null | grep -iE 'nginx|caddy|traefik|apache' || echo "nenhum encontrado"
sec "disco /";      df -h /
sec "firewall"
if sudo -n true 2>/dev/null; then sudo -n iptables -S 2>&1; else echo "sudo sem senha indisponível: firewall não consultado"; fi
REMOTO
