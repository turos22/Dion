# Dion — esteira de CI/CD — design curto

> Aprovado por Arthur em 2026-12-26.

**Intenção:** nenhum merge quebrado chega à main nem à produção; merge na main publica sozinho.

**Escopo**
- **CI (todo PR e todo push na main), GitHub Actions:**
  - servidor: `go vet` + `go test -race` com Postgres 17 como service;
  - pacotes + web: `pnpm build` (tsc + vite) e `pnpm test`;
  - mobile: `tsc --noEmit` + jest (sem APK);
  - imagem: build da imagem do `deploy/Dockerfile` para `linux/arm64`;
  - segredos: gitleaks no histórico do PR.
- **CD (só push na main, depois do CI verde):**
  - publica `ghcr.io/turos22/dion:<sha curto>` (imagem pública: só binário + web, sem segredo);
  - SSH para a VM com um usuário `dion-deploy` cuja chave só executa `/srv/dion/implantar.sh <sha>`;
  - `implantar.sh` (root via sudo restrito): valida o sha, backup, `docker pull` + `docker tag` para `dion:<sha>`, troca `DION_VERSAO`, `docker compose -p dion up -d dion`, espera `/api/v1/saude`; se falhar em 60 s, volta para a versão anterior e sai com erro.
- **Proteção da main:** merge só com o CI verde (configuração do GitHub).

**Fora:** APK no CI; ambiente de staging.

**Abordagens**
- *A (escolhida):* push automático por SSH com chave restrita a um comando. Simples, sem agente na VM.
- *B:* VM puxa sozinha (watchtower/cron consultando o GHCR). Sem chave no GitHub, mas deploy sem feedback no Actions e sem rollback claro.
- *C:* runner self-hosted na VM. Executa código do repositório como usuário com Docker na mesma VM do WAHA/n8n — risco maior.

**Decisões do Claude**
- Deploy só em `push` na `main`, no environment `producao` do GitHub; PRs (inclusive de forks, repo é público) nunca recebem o segredo.
- Chave Ed25519 dedicada; `authorized_keys` com `restrict,command=...`; sudoers só para `/usr/bin/bash /srv/dion/implantar.sh *`; host key da VM fixada no segredo `VM_KNOWN_HOSTS`.
- Segredos do GitHub: `VM_HOST`, `VM_KNOWN_HOSTS`, `VM_DEPLOY_KEY`.
- Actions de terceiros fixadas por versão.
