# Dion — Fase 1d: deploy na VM Oracle — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Colocar o servidor Dion (API + web) no ar na VM Oracle Ampere A1 (arm64), com HTTPS num subdomínio do Arthur, Postgres persistente com backup diário, conta criada pelo CLI, e o APK apontando para essa URL — sem tocar nos contêineres WAHA e n8n que já rodam lá.

**Architecture:**
- **Imagem:** uma imagem Docker multi-stage (build do web com pnpm, binário Go estático `linux/arm64`, imagem final mínima com o binário e o `web/dist`).
- **Orquestração:** `deploy/compose.yaml` com os serviços `dion` e `postgres` numa rede própria. O HTTPS vem de um Caddy dedicado, ou do proxy que já existir na VM; a Task 1 decide qual.
- **Envio para a VM:** a imagem é construída aqui com `docker buildx --platform linux/arm64` e enviada por `docker save | ssh <vm> docker load`, sem registry.
- **Segredos:** num `.env` só na VM.

**Tech Stack:** Docker / Docker Compose, `docker buildx` (já instalado aqui, v0.37.1), Caddy 2 (imagem oficial multi-arch) só se a VM não tiver proxy, `postgres:17-alpine`. Nenhuma dependência nova no código.

**Spec:** `docs/superpowers/specs/2026-12-24-dion-design.md` (§3 servidor e domínio, §12 segurança, §13 infra).

## Global Constraints

- **Não tocar nos contêineres existentes na VM (WAHA, n8n)** nem nas redes ou volumes deles. Antes de qualquer mudança, o levantamento é só leitura.
- **Nenhum segredo no repositório.** O repo traz só `deploy/.env.exemplo`, com nomes e comentários e sem valores. O `.env` real vive em `/srv/dion/.env` na VM, com `chmod 600` e dono `root`.
- **Imagem final:**
  - roda como usuário não-root;
  - não traz shell de build;
  - o binário é `CGO_ENABLED=0 GOOS=linux GOARCH=arm64`;
  - o fuso já vem embutido no binário (`time/tzdata`).
- **Postgres:**
  - não expõe porta para fora da rede do compose;
  - volume nomeado `dion_pg`;
  - senha aleatória gerada na VM.
- **HTTPS obrigatório:**
  - `DION_URL_PUBLICA=https://<subdominio>`;
  - `DION_ATRAS_DE_PROXY=1`;
  - `DION_ORIGENS_PERMITIDAS` inclui `wails://localhost` e `http://wails.localhost` (desktop) e, se o web for servido em outra origem, essa origem.
- **Backup:**
  - `pg_dump` diário às 03:30 (horário da VM), comprimido, em `/srv/dion/backups`;
  - mantém 14 dias;
  - o script de restauração é testado localmente.
- **Ação na VM** (copiar a imagem, subir o compose, abrir porta, mexer em DNS): é ação externa. O executor prepara tudo, mostra os comandos exatos e só executa com o "pode" explícito do Arthur naquela mensagem.
- **Commit:** por tarefa revisada, na branch `feat/fase1d-deploy`, sem push. No fim sai um PR único com a 1c e a 1d, decisão do Arthur em 2026-12-25.
- TDD onde houver lógica (scripts com comportamento testável). Para infraestrutura, a "prova" é rodar a coisa e mostrar a saída.

## Review Focus

1. **Isolamento da VM:** o compose do Dion não declara `network_mode: host` nem usa as redes, volumes ou portas do WAHA e do n8n. O `docker compose -p dion` é usado em todo comando → verificação em Task 2 e Task 5.
2. **Segredo vazando:** nenhum valor do `.env` aparece em log de build, `docker history`, saída de script ou commit → verificação em Task 1 e Task 3.
3. **Postgres exposto:** `ss -ltn` na VM depois do deploy não mostra a 5432 em `0.0.0.0` → verificação em Task 5.
4. **Backup que não restaura:** o dump gerado pelo script restaura num Postgres limpo e o `dion` sobe em cima dele com os dados → teste em Task 3.
5. **Proxy errado:** quem atende a 443 continua atendendo o WAHA e o n8n como antes, e só o subdomínio do Dion vai para o Dion → verificação em Task 5.

---

## Informações que só o Arthur tem (pedir antes da Task 5)

1. O alias ou host SSH da VM (ex.: `oracle` no `~/.ssh/config`). O executor nunca vê nem pede a chave.
2. O subdomínio do Dion (ex.: `dion.seudominio.com`) e se o DNS (registro A) já aponta para o IP da VM.
3. **SMTP**, necessário para o `dion conta criar`, que manda o link de definir senha: provedor e remetente. A senha do SMTP entra direto no `.env` da VM pelo Arthur, nunca pelo chat.
4. Opcional: o `DION_GOOGLE_CLIENT_IDS`, se quiser o login Google no web desde já.

## Estrutura de arquivos

```
deploy/
  Dockerfile               multi-stage: web (pnpm) → go (arm64) → final
  compose.yaml             serviços dion, postgres, (caddy opcional via profile "proxy")
  Caddyfile.exemplo        usado só se a VM não tiver proxy
  .env.exemplo             nomes das variáveis, sem valores
  backup.sh                pg_dump + rotação 14 dias
  restaurar.sh             restaura um dump num banco vazio
  levantamento.sh          só leitura: o que roda na VM, portas 80/443, proxy, redes
  enviar.sh                buildx arm64 → docker save | ssh → docker load
  README.md                passo a passo da primeira subida e das atualizações
.dockerignore
```

---

### Task 1: Imagem Docker arm64

**Files:** `deploy/Dockerfile`, `.dockerignore`

**Interfaces:**
- **Stage `web`:** `node:24-alpine` com corepack/pnpm. Faz `pnpm install --frozen-lockfile` só com os pacotes `web` e `pacotes/*` e roda `pnpm --filter web build`. Sai `web/dist`.
- **Stage `servidor`:** `golang:1.26-alpine` (ou a versão do `go.mod`). Faz `go build -trimpath -ldflags="-s -w" -o /dion ./cmd/dion` com `CGO_ENABLED=0 GOOS=linux GOARCH=$TARGETARCH`.
- **Final:** `gcr.io/distroless/static-debian12:nonroot` (ou `alpine` + usuário `dion` se o distroless não servir para algo). Contém `/dion`, `/web` (o dist) e `ENV DION_WEB_DIR=/web DION_ENDERECO=:8080`, com `EXPOSE 8080`, `USER nonroot` e `ENTRYPOINT ["/dion"]`, `CMD ["servir"]`.
- **`.dockerignore`:** exclui `node_modules`, `**/dist` (menos o que o stage gera), `mobile/`, `desktop/`, `.superpowers/`, `.git`, `*.env`, keystores.

- [ ] **Step 1:** conferir no context7 a imagem distroless static, o buildx multi-plataforma e o pnpm em Docker com workspace.
- [ ] **Step 2:** `docker buildx build --platform linux/amd64 -f deploy/Dockerfile -t dion:teste --load .` → a imagem é criada.
- [ ] **Step 3: Prova local (amd64):**
  - subir `postgres:17-alpine` e a imagem `dion:teste` numa rede temporária;
  - rodar `docker run ... dion:teste migrar`, depois `servir`;
  - `curl localhost:8080/api/v1/saude` → `{"status":"ok"}`;
  - `curl localhost:8080/` → HTML do web (`<title>`);
  - `docker run --rm --entrypoint id dion:teste`, ou `docker inspect`, para mostrar que o usuário não é root.
- [ ] **Step 4:** `docker buildx build --platform linux/arm64 ...` → build ok, então a imagem existe para arm64. Se o binfmt/qemu faltar, registrar e usar só o build cruzado do Go (o stage Go não precisa de emulação; o stage web roda em `$BUILDPLATFORM`).
- [ ] **Step 5:** `docker history dion:teste` não mostra nenhum valor de segredo, e o tamanho final da imagem vai para o relatório.
- [ ] **Step 6:** commit.

---

### Task 2: Compose, proxy e `.env.exemplo`

**Files:** `deploy/compose.yaml`, `deploy/Caddyfile.exemplo`, `deploy/.env.exemplo`

**Interfaces:**
- **`compose.yaml`:** projeto `dion`, rede `dion_rede`.
  - **`postgres`:** `postgres:17-alpine` com `POSTGRES_DB=dion`, `POSTGRES_USER=dion` e `POSTGRES_PASSWORD=${DION_PG_SENHA}`, volume `dion_pg`, healthcheck `pg_isready`, sem `ports`.
  - **`dion`:** imagem `dion:${DION_VERSAO:-latest}`, `env_file: .env`, `DION_BANCO_URL=postgres://dion:${DION_PG_SENHA}@postgres:5432/dion?sslmode=disable` e `depends_on: postgres (healthy)`, com `restart: unless-stopped`. As portas são `127.0.0.1:${DION_PORTA_LOCAL:-8090}:8080`: só no loopback, para um proxy da VM. Healthcheck chamando o binário: um subcomando `dion saude` que faz GET no `/api/v1/saude` local e sai com 0 ou 1. Se esse subcomando ainda não existir, criar no servidor com teste Go.
  - **`caddy`:** `profiles: ["proxy"]`, imagem `caddy:2`, portas `80:80` e `443:443`, volumes `caddy_dados` e `./Caddyfile:/etc/caddy/Caddyfile:ro`. Só sobe com `--profile proxy`.
- **`Caddyfile.exemplo`:** `{$DION_DOMINIO} { reverse_proxy dion:8080 }`, com cabeçalhos HSTS.
- **`.env.exemplo`:** `DION_PG_SENHA=`, `DION_URL_PUBLICA=`, `DION_DOMINIO=`, `DION_ORIGENS_PERMITIDAS=wails://localhost,http://wails.localhost`, `DION_ATRAS_DE_PROXY=1`, `DION_SMTP_HOST=`, `DION_SMTP_PORTA=587`, `DION_SMTP_USUARIO=`, `DION_SMTP_SENHA=`, `DION_SMTP_DE=`, `DION_GOOGLE_CLIENT_IDS=`, `DION_VERSAO=`, `DION_PORTA_LOCAL=8090`, cada um com uma linha de comentário.

- [ ] **Step 1: Teste Go (TDD) do `dion saude`:** servidor de teste no ar → código 0; porta fechada → código 1.
- [ ] **Step 2:** `docker compose -p dion-teste -f deploy/compose.yaml --env-file <env de teste temporário fora do repo> config` → válido, e sem `ports` no postgres.
- [ ] **Step 3: Subida local completa:**
  - `docker compose -p dion-teste up -d` (sem o profile proxy);
  - `docker compose exec dion /dion migrar`;
  - healthcheck `healthy`;
  - `curl 127.0.0.1:8090/api/v1/saude` ok.
- [ ] **Step 4: Subida com `--profile proxy`:** o Caddy com `DION_DOMINIO=localhost` (usa a CA interna dele) responde em `curl -k https://localhost/api/v1/saude`. Depois, `docker compose -p dion-teste down -v`.
- [ ] **Step 5:** commit.

---

### Task 3: Backup e restauração

**Files:** `deploy/backup.sh`, `deploy/restaurar.sh`, `deploy/systemd/dion-backup.{service,timer}` (ou uma linha de cron documentada, conforme o que a VM usar; o levantamento diz)

**Interfaces:**
- **`backup.sh [destino=/srv/dion/backups]`:**
  - roda `docker compose -p dion exec -T postgres pg_dump -U dion -Fc dion > dion-AAAAMMDD-HHMMSS.dump`, gravando primeiro num `.tmp` e depois movendo;
  - apaga os `.dump` com mais de 14 dias;
  - sai com código ≠ 0 se o dump vier vazio;
  - não imprime nenhuma variável de ambiente.
- **`restaurar.sh <arquivo.dump>`:**
  - recusa rodar se o banco já tiver tabelas, a menos que receba `--forcar`;
  - restaura com `pg_restore -U dion -d dion --no-owner`.
- **systemd timer:** diário às `03:30`, `Persistent=true`.

- [ ] **Step 1: Teste do backup** (script de teste `deploy/testes/backup_teste.sh`, roda com o compose local `dion-teste`):
  1. criar conta, setor e tarefa via API;
  2. `backup.sh /tmp/...` → arquivo `.dump` não vazio;
  3. `down -v`, subir de novo um banco vazio;
  4. `restaurar.sh` → `dion servir` → login funciona e a tarefa existe (GET via API).
- [ ] **Step 2: Rotação:** criar arquivos falsos com `touch -d '20 days ago'` → `backup.sh` apaga só os velhos.
- [ ] **Step 3:** `restaurar.sh` num banco com dados, sem `--forcar` → sai ≠ 0 com mensagem clara.
- [ ] **Step 4:** commit.

---

### Task 4: Scripts de levantamento, envio e README

**Files:** `deploy/levantamento.sh`, `deploy/enviar.sh`, `deploy/README.md`

**Interfaces:**
- **`levantamento.sh <host-ssh>`:** só leitura, via `ssh <host> '...'`. Coleta:
  - `uname -m`, `docker version --format`, `docker ps --format '{{.Names}} {{.Image}} {{.Ports}}'`, `docker network ls`, `docker volume ls`;
  - `ss -ltnp` filtrado para as portas 80, 443, 5432, 8080 e 8090;
  - `systemctl list-units --type=service | grep -iE 'nginx|caddy|traefik|apache'`;
  - `df -h /`;
  - firewall: `sudo -n iptables -S` se estiver disponível sem senha, senão avisa.

  Não muda nada e não lê o conteúdo de nenhum `.env` nem de segredos.
- **`enviar.sh <host-ssh> [versao=$(git rev-parse --short HEAD)]`:**
  1. `docker buildx build --platform linux/arm64 -t dion:<versao> --load` (ou `-o type=docker,dest=-`);
  2. `docker save dion:<versao> | gzip | ssh <host> 'gunzip | docker load'`;
  3. imprime o comando a rodar na VM para trocar a versão: `cd /srv/dion && sed -i "s/^DION_VERSAO=.*/DION_VERSAO=<versao>/" .env && docker compose -p dion up -d`.

  Não executa nada na VM além do `docker load`.
- **`README.md`:**
  - **primeira subida:** criar `/srv/dion` com permissão 700; copiar `compose.yaml` e o `.env.exemplo` como `.env`; gerar a senha do Postgres com `openssl rand -base64 32`; preencher o SMTP; definir o proxy; rodar `migrar`; criar a conta com `docker compose -p dion exec dion /dion conta criar --nome ... --email ...`; instalar o timer de backup;
  - **atualizar:** `enviar.sh`, depois `up -d`;
  - **restaurar.**

- [ ] **Step 1:** `shellcheck` nos scripts (se não estiver instalado, avisar e pular; não instalar sem aprovação).
- [ ] **Step 2:** `enviar.sh` testado contra um "host" falso: um teste que troca `ssh` por um stub no PATH e confere que o comando recebido é só `docker load`.
- [ ] **Step 3:** commit.

---

### Task 5: Primeira subida na VM (com o Arthur)

**Pré-condição:** as informações da seção "Informações que só o Arthur tem", e o "pode" do Arthur para cada passo externo.

- [ ] **Step 1:** `deploy/levantamento.sh <host>` (só leitura) e mostrar o resultado ao Arthur. Decidir: proxy existente (adicionar um site para o subdomínio, `reverse_proxy 127.0.0.1:8090`) ou Caddy do compose (só se 80/443 estiverem livres). **Parar e pedir o ok.**
- [ ] **Step 2:** com o ok, rodar `enviar.sh <host>` e mostrar o `docker images dion` da VM.
- [ ] **Step 3:** mostrar ao Arthur os comandos exatos da primeira subida (README). Ele preenche o SMTP no `.env` da VM. Com o ok, executar via ssh: `up -d`, `migrar`, healthcheck.
- [ ] **Step 4:** configurar o proxy escolhido. Se for o proxy existente: mostrar o diff da configuração e esperar o ok antes do reload.
- [ ] **Step 5: Verificações:**
  - `curl https://<subdominio>/api/v1/saude` → ok, com certificado válido;
  - WAHA e n8n respondem como antes (mesmas portas e hosts);
  - `ss -ltn` na VM sem 5432 em `0.0.0.0`.
- [ ] **Step 6:** `dion conta criar` para o e-mail do Arthur → chega o e-mail de boas-vindas → ele define a senha → entra no web `https://<subdominio>`.
- [ ] **Step 7:** instalar o timer de backup e rodar `backup.sh` uma vez manualmente → arquivo criado.
- [ ] **Step 8:** registrar no README a URL e o host usados (sem segredos). Commit.

---

### Task 6: Desktop e Android apontando para produção

- [ ] **Step 1:** desktop: abrir, informar `https://<subdominio>` na primeira abertura e entrar → Início. É o Arthur quem faz, ou o executor com captura de tela.
- [ ] **Step 2:** Android: instalar o APK no celular do Arthur (`adb install -r mobile/dist/dion-0.1.0.apk`, se o celular estiver no cabo, ou copiando o arquivo), informar a URL HTTPS e entrar → Início.
- [ ] **Step 3:** criar uma tarefa no celular sem internet → reconectar → ela aparece no web. A abordagem C funcionando ponta a ponta em produção.
- [ ] **Step 4:** atualizar a memória do projeto e o README. Commit.

---

## Fora desta fase

- CI/CD e registry.
- Monitoramento e alertas.
- Backup fora da VM (Object Storage da Oracle).
- Ícones definitivos das abas do Android.
- Login Google no desktop e no Android.
