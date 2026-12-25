# Deploy do Dion na VM

Arquivos que ficam juntos em `/srv/dion` na VM: `compose.yaml`, `.env` e, se usar o Caddy do compose, `Caddyfile`. Todo comando usa `docker compose -p dion`, sem tocar nos contêineres WAHA e n8n.

## Antes de tudo (aqui)

1. `deploy/levantamento.sh <host-ssh>`: só leitura. Mostra arquitetura, contêineres, redes, volumes, portas 80/443/5432/8080/8090, proxies e firewall. Decide se há proxy existente ou se usa o Caddy do compose.
2. `deploy/enviar.sh <host-ssh> [versao]`: build `linux/arm64` local, `docker save | gzip | ssh <host> 'gunzip | docker load'`. Na VM roda só o `docker load`. No fim imprime o comando de troca de versão.

## Primeira subida

Rode todo este bloco como root (`sudo -i` antes): `/srv/dion` é root 700 e o `docker compose` também roda como root. Antes, copie para a VM (com `scp`, para um diretório temporário) estes arquivos: `compose.yaml`, `.env.exemplo`, `backup.sh`, `restaurar.sh`, `systemd/dion-backup.service`, `systemd/dion-backup.timer` e, se usar o Caddy do compose, `Caddyfile.exemplo`.

```sh
sudo -i
install -d -m 700 /srv/dion && cd /srv/dion
# mova para cá os arquivos copiados
cp .env.exemplo .env && chmod 600 .env
chmod 700 backup.sh restaurar.sh
# com o Caddy do compose: cp Caddyfile.exemplo Caddyfile
```

Preencha o `.env`:

- `DION_PG_SENHA`: só hex, porque entra na URL de conexão. Gere com `openssl rand -hex 24` (não use base64: `+`, `/` e `=` quebram a URL).
- `DION_URL_PUBLICA=https://<subdominio>`, `DION_ATRAS_DE_PROXY=1`, `DION_ORIGENS_PERMITIDAS` (mantém as do desktop).
- SMTP (`DION_SMTP_*`): a senha o Arthur digita direto na VM. O SMTP é necessário para criar a conta.
- `DION_VERSAO`: a versão enviada por `enviar.sh`.
- Proxy: com proxy já existente na VM, aponte-o para `127.0.0.1:${DION_PORTA_LOCAL}` (porta publicada só em 127.0.0.1). Se esse proxy roda em contêiner, `127.0.0.1` dentro dele não é o host: use o IP/gateway do host ou ligue-o à rede adequada. Com o Caddy do compose, preencha `DION_DOMINIO` (obrigatório; vazio, o Caddy não sobe), copie o `Caddyfile` e suba com `--profile proxy`.

```sh
docker compose -p dion up -d postgres
docker compose -p dion up -d dion              # `dion servir` aplica as migrações ao subir (confirmado em servidor/cmd/dion/main.go)
# com o Caddy do compose: docker compose -p dion --profile proxy up -d
docker compose -p dion exec dion /dion conta criar --nome "..." --email "..."   # manda link de senha por e-mail (SMTP)
```

Backup diário (03:30, 14 dias): instale `deploy/backup.sh` e `deploy/restaurar.sh` em `/srv/dion`, copie `systemd/dion-backup.service` e `.timer` para `/etc/systemd/system/` e rode `systemctl enable --now dion-backup.timer`.

## Atualizar

```sh
deploy/enviar.sh <host-ssh> <versao>          # aqui
cd /srv/dion && sed -i "s/^DION_VERSAO=.*/DION_VERSAO=<versao>/" .env && docker compose -p dion up -d   # na VM
```

## Restaurar

1. Pare o dion: `docker compose -p dion stop dion`. O script recusa se ele estiver rodando.
2. `./restaurar.sh <arquivo.dump>`: recusa se o banco já tiver tabelas. A restauração roda em uma transação só.
3. `./restaurar.sh --forcar <arquivo.dump>` sobrescreve: `--clean` apaga apenas objetos que constam no dump; tabelas que não estão no dump permanecem.
4. `docker compose -p dion up -d dion`.

## Oracle Linux (VM OCI, 9.x)

- Usuário padrão: `opc` (use `sudo` para o bloco de root acima).
- SELinux em Enforcing: bind mounts precisam do rótulo `:Z`. O `compose.yaml` já usa `./Caddyfile:/etc/caddy/Caddyfile:ro,Z`; sem ele, o Caddy não lê o arquivo e falha ao subir. Não adicione outro bind mount sem `Z`.
- firewalld ativo: libere a porta com `sudo firewall-cmd --permanent --add-service=http --add-service=https && sudo firewall-cmd --reload`.
- OCI VCN Security List: a regra de ingress precisa liberar TCP 80 e 443 (o firewalld sozinho não basta).
- Disco: se o boot volume não usou todo o espaço, cresça com `sudo /usr/libexec/oci-growfs -y`.
