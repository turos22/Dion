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
- Google Agenda (opcional): `DION_GOOGLE_AGENDA_CLIENT_ID`, `DION_GOOGLE_AGENDA_CLIENT_SECRET` e `DION_CHAVE_CRIPTO`. Veja a seção "Google Agenda".
- IA (opcional): `ANTHROPIC_API_KEY`, `DION_IA_TETO_USD` e `DION_IA_ESFORCO`. Veja a seção "IA (Chat e Sugerir)".
- Proxy: com proxy já existente na VM, aponte-o para `127.0.0.1:${DION_PORTA_LOCAL}` (porta publicada só em 127.0.0.1). Se esse proxy roda em contêiner, `127.0.0.1` dentro dele não é o host: use o IP/gateway do host ou ligue-o à rede adequada. Com o Caddy do compose, preencha `DION_DOMINIO` (obrigatório; vazio, o Caddy não sobe), copie o `Caddyfile` e suba com `--profile proxy`.

```sh
docker compose -p dion up -d postgres
docker compose -p dion up -d dion              # `dion servir` aplica as migrações ao subir (confirmado em servidor/cmd/dion/main.go)
# com o Caddy do compose: docker compose -p dion --profile proxy up -d
docker compose -p dion exec dion /dion conta criar --nome "..." --email "..."   # manda link de senha por e-mail (SMTP)
```

Backup diário (03:30, 14 dias): instale `deploy/backup.sh` e `deploy/restaurar.sh` em `/srv/dion`, copie `systemd/dion-backup.service` e `.timer` para `/etc/systemd/system/` e rode `systemctl enable --now dion-backup.timer`.

## Google Agenda

Opcional. Sem as três variáveis, o servidor sobe normalmente e as Configurações mostram "Não configurada no servidor".

No [Google Cloud Console](https://console.cloud.google.com/):

1. Crie um projeto (ou use um existente) só para o Dion.
2. APIs e serviços → Biblioteca → ative a **Google Calendar API**.
3. Google Auth Platform → **Branding**: nome do app, e-mail de suporte e domínio autorizado (o de `DION_URL_PUBLICA`).
4. **Audience**: tipo *Externo* e publique em **In production**. Em *Testing* o refresh token expira em 7 dias e a integração cai sozinha.
5. **Data access**: adicione só o escopo `https://www.googleapis.com/auth/calendar.app.created` (agendas criadas pelo app). Escopo não sensível: não exige verificação do Google.
6. **Clients** → criar cliente OAuth do tipo **Aplicativo da Web**, com URI de redirecionamento autorizado `${DION_URL_PUBLICA}/api/v1/integracoes/google/retorno` (ex.: `https://dion.arthuroroscodev.online/api/v1/integracoes/google/retorno`). Origens JavaScript não são necessárias.
7. Copie o Client ID para `DION_GOOGLE_AGENDA_CLIENT_ID` e o segredo para `DION_GOOGLE_AGENDA_CLIENT_SECRET` (digitado direto na VM).
8. Gere a chave: `openssl rand -hex 32` → `DION_CHAVE_CRIPTO`. Ela cifra os refresh tokens no banco; perdê-la ou trocá-la exige reconectar em Configurações → Integrações.
9. `docker compose -p dion up -d dion` e conecte pelo web ou Android.

O cliente de login (`DION_GOOGLE_CLIENT_IDS`) é outro; não reutilize o mesmo cliente para as duas coisas.

## IA (Chat e Sugerir)

Opcional. Sem `ANTHROPIC_API_KEY`, o servidor sobe normalmente, os endpoints de IA respondem 503 `ia_nao_configurada` e o app mostra o aviso no Chat e esconde o "✨ Sugerir".

1. Crie uma chave em [platform.claude.com](https://platform.claude.com/) → API keys.
2. Grave-a direto no `.env` da VM em `ANTHROPIC_API_KEY=` (Arthur digita; nunca versionar nem colar em log).
3. `DION_IA_TETO_USD` (padrão 10): teto mensal estimado, em dólares, somando todos os usuários. Passou dele, Chat e Sugerir respondem 429 `teto_ia` até virar o mês (UTC). O custo de cada chamada fica na tabela `ia_uso`.
4. `DION_IA_ESFORCO` (padrão `low`): `low`, `medium`, `high`, `xhigh` ou `max`; mais esforço, respostas mais pensadas e mais caras.
5. `docker compose -p dion up -d dion`.

Modelo `claude-opus-5-5`, com reserva automática do servidor da Anthropic em caso de recusa. Além do Chat e do Sugerir, as **sugestões do dia** mandam à IA, uma vez por dia por usuário (a partir das 05:00 no fuso dele, ou ao abrir o Início antes disso), as consultas de agenda, tarefas e rotinas; o esforço delas é sempre `low` e o custo entra no mesmo teto. Teto estourado ou falha: o dia fica sem sugestões. Atrás de proxy, o SSE do Chat precisa de resposta sem buffer (o Caddy já faz flush de `text/event-stream`; o servidor manda `X-Accel-Buffering: no` para o nginx).

## MCP / James

O servidor expõe um endpoint [MCP](https://modelcontextprotocol.io/) (Streamable HTTP) em `https://dion.arthuroroscodev.online/mcp`, fora de `/api/v1`. Funciona com ou sem `ANTHROPIC_API_KEY`.

1. No app: Ajustes → Tokens de acesso → Novo token. O token (`dion_pat_…`) aparece uma vez só; o banco guarda só o SHA-256.
2. No cliente MCP, use o cabeçalho `Authorization: Bearer dion_pat_…`. Exemplo de configuração (formato `mcpServers` aceito pela maioria dos clientes):

```json
{
  "mcpServers": {
    "dion": {
      "type": "http",
      "url": "https://dion.arthuroroscodev.online/mcp",
      "headers": { "Authorization": "Bearer ${DION_TOKEN}" }
    }
  }
}
```

Ferramentas, sempre com o usuário do token: `listar_areas`, `buscar_tarefas`, `agenda_do_dia`, `listar_rotinas` e `criar_tarefa` (grava direto, com a origem "MCP"). Limite de 60 requisições por minuto por token (429). Revogar o token em Ajustes corta o acesso na hora (401). O proxy só precisa repassar `/mcp` como o resto do site (o `Caddyfile.exemplo` já faz isso); respostas em `text/event-stream` não podem ter buffer.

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

## Esteira (GitHub Actions)

`.github/workflows/esteira.yml` roda em todo PR: testes do servidor (com Postgres), build e testes dos clientes, varredura de segredos e build da imagem arm64. Em push na `main`, publica `ghcr.io/turos22/dion:<sha>` e implanta sozinho.

Implantação: o job `implantar` (environment `producao`) entra na VM como `dion-deploy`, cuja chave só executa `sudo /usr/bin/bash /srv/dion/implantar.sh <sha>`. O script faz backup, troca a versão e, se a saúde não responder em 60 s, volta para a anterior.

Preparação única na VM (como root):

```bash
useradd --system --create-home --shell /bin/bash dion-deploy
install -d -m 700 -o dion-deploy -g dion-deploy /home/dion-deploy/.ssh
echo 'restrict,command="sudo /usr/bin/bash /srv/dion/implantar.sh \"$SSH_ORIGINAL_COMMAND\"" <chave pública>' > /home/dion-deploy/.ssh/authorized_keys
chown dion-deploy: /home/dion-deploy/.ssh/authorized_keys && chmod 600 /home/dion-deploy/.ssh/authorized_keys
echo 'dion-deploy ALL=(root) NOPASSWD: /usr/bin/bash /srv/dion/implantar.sh *' > /etc/sudoers.d/dion-deploy && chmod 440 /etc/sudoers.d/dion-deploy
install -m 700 deploy/implantar.sh /srv/dion/implantar.sh
```

Segredos no environment `producao` do GitHub: `VM_HOST`, `VM_KNOWN_HOSTS` (saída de `ssh-keyscan -t ed25519 <host>`), `VM_DEPLOY_KEY` (chave privada Ed25519 dedicada). O pacote `dion` no GHCR precisa estar público.
