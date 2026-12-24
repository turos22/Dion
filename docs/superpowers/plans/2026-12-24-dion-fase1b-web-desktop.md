# Dion — Fase 1b: web + desktop — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cliente web (React) e desktop (Wails v3, Linux/Windows) do Dion consumindo a API da fase 1a, com as telas Início, Calendário, Setores, detalhe de tarefa e Configurações na direção visual "Bússola", com leitura e captura offline (abordagem C).

**Architecture:** Monorepo pnpm. `pacotes/api` gera os tipos TS de `api/openapi.yaml` e expõe um cliente `openapi-fetch` com sessão (acesso em memória, renovação única em 401). `pacotes/offline` guarda em IndexedDB o cache das leituras e a fila de criação (com `Idempotency-Key`). `web/` é o app React (Vite); `desktop/` é um binário Wails v3 que embute o build do `web/` e guarda o token de renovação no chaveiro do SO. O servidor ganha CORS por lista de origens e serve o build web.

**Tech Stack:**
- TS/JS: TypeScript, Vite, React 19, `react-router`, `@tanstack/react-query`, `openapi-fetch`, `openapi-typescript` (dev), `idb`; testes `vitest`, `@testing-library/react`, `jsdom`, `fake-indexeddb`, `@playwright/test` (dev).
- Go (desktop): `github.com/wailsapp/wails/v3`, `github.com/zalando/go-keyring`.
- Fonte: `system-ui` (sem fonte web).

**Spec:** `docs/superpowers/specs/2026-12-24-dion-design.md` (§8 telas e direção visual "Bússola", §9 offline, §12 conta).

## Global Constraints

- Código, identificadores, textos de UI e commits em português; termos técnicos consagrados em inglês.
- Comentários mínimos.
- Nenhuma dependência além do Tech Stack sem aprovação do Arthur.
- O contrato `api/openapi.yaml` é a fonte da verdade; tipos TS sempre gerados dele, nunca escritos à mão.
- Cores da direção Bússola: primária `#1F4FE0`; atrasada `#DC2626`, fundo `#FFF5F5`, borda `#FECACA`; texto `#0F172A`, secundário `#64748B`, divisória `#EEF0F4`; paleta de setor, em ordem: `#1F4FE0`, `#EA580C`, `#0EA5A4`, `#7C3AED`, `#DB2777`, `#65A30D`. Cor do setor = `setor.cor`, ou a paleta pelo índice de criação.
- Offline (spec §9): sem conexão, lê do cache, cria tarefa rápida (nome, setor — padrão o último usado —, data opcional; sem pai) e marca ocorrência. Editar, mover, concluir e excluir ficam desabilitados com indicação visível.
- Token de acesso só em memória. Token de renovação: web → IndexedDB; desktop → chaveiro do SO. Nunca em `localStorage`, nunca em log.
- Datas na UI no fuso das preferências do usuário.
- Layout responsivo: até 768px, abas embaixo; acima disso, barra lateral.
- **Commit:** um por tarefa revisada, na branch `feat/fase1b-web` (decisão do Arthur na fase 1a: branch e commits, sem pausa). Nunca push nem merge sem pedido.
- TDD em toda tarefa.

## Review Focus

1. **Renovação concorrente:** três requisições recebem 401 ao mesmo tempo e só **uma** chamada a `/auth/renovar` acontece; as três são repetidas com o novo token → teste em Task 2.
2. **Fila offline com rejeição:** um item da fila recebe 422 (`setor_arquivado`). Ele fica na fila com o erro visível, e os itens seguintes continuam sendo enviados; 409 `idempotencia_em_andamento` é reenviado depois → teste em Task 3.
3. **Fuso na UI:** tarefa às 23:30 de São Paulo aparece no dia 23, com o navegador em UTC → teste em Task 6.
4. **Sessão expirada:** o refresh falha (401) → limpa a sessão e leva ao login sem laço de renovação → teste em Task 2.
5. **Encolher pai:** 409 `conflito_periodo` abre a confirmação listando os afetados; confirmar reenvia com `?confirmar=true` → teste em Task 8.

---

## Pré-requisitos (Arthur roda uma vez; o executor confere com `command -v` / `pkg-config`)

```bash
sudo dnf install gtk4-devel webkitgtk6.0-devel
```
```bash
go install github.com/wailsapp/wails/v3/cmd/wails3@latest
```

Sem eles, a Task 11 para em BLOCKED; as Tasks 1–10 e 12 não dependem deles.

## Estrutura de arquivos

```
package.json  pnpm-workspace.yaml  tsconfig.base.json
pacotes/api/        src/gerado.ts (openapi-typescript), src/cliente.ts, src/sessao.ts, src/erros.ts
pacotes/offline/    src/cache.ts, src/fila.ts, src/rede.ts
web/                vite.config.ts, index.html, src/
  main.tsx, App.tsx, tema/ (tokens.css, cores.ts)
  layout/Casca.tsx (abas/lateral), comum/ (Codigo, BarraProgresso, Secao, Confirmacao, AvisoOffline)
  paginas/ Entrar, DefinirSenha, EsqueciSenha, Inicio, Calendario, Setores, Setor, Tarefa, NovaTarefa, Configuracoes
  dados/ (hooks React Query por recurso)
web/e2e/            fluxo.spec.ts (Playwright)
desktop/            main.go, sessao.go (chaveiro), go.mod
servidor/internal/http/  cors.go, estatico.go
```

---

### Task 1: Servidor — CORS por lista e build web estático

**Files:**
- Create: `servidor/internal/http/cors.go`, `servidor/internal/http/estatico.go`
- Modify: `servidor/internal/http/servidor.go`, `servidor/internal/config/config.go`, `servidor/cmd/dion/main.go`
- Test: `servidor/internal/http/cors_test.go`, `estatico_test.go`, `servidor/internal/config/config_test.go`

**Interfaces:**
- Produces:
  - `config.Config.OrigensPermitidas []string` vindo de `DION_ORIGENS_PERMITIDAS`: separadas por vírgula, com trim; cada uma precisa ser uma origem exata (`esquema://host[:porta]`, sem caminho), senão erro que cita só o nome da variável.
  - `config.Config.WebDir string` vindo de `DION_WEB_DIR` (opcional).
  - `http.Dependencias.OrigensPermitidas []string`, `http.Dependencias.WebDir string`.
  - CORS só em `/api/`:
    - origem na lista → `Access-Control-Allow-Origin: <origem>`, `Vary: Origin`, `Access-Control-Allow-Headers: Authorization, Content-Type, Idempotency-Key`, `Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE`, `Access-Control-Max-Age: 600`;
    - `OPTIONS` com origem permitida → 204 sem passar pela autenticação;
    - origem fora da lista → sem cabeçalhos CORS (e `OPTIONS` → 403);
    - nunca `*` e nunca `Allow-Credentials`.
  - Estático: com `WebDir` definido, caminhos fora de `/api/` servem arquivos de `WebDir`. Arquivo inexistente → `index.html` (fallback de SPA). `/api/...` inexistente continua 404 da API. `index.html` com `Cache-Control: no-cache`; `/assets/*` com `Cache-Control: public, max-age=31536000, immutable`.

- [ ] **Step 1: Testes falhando:**
  - `TestCorsOrigemPermitida`: `OPTIONS /api/v1/hoje` com `Origin: wails://localhost` na lista → 204 e os cabeçalhos exatos acima.
  - `TestCorsOrigemNegada`: `Origin: https://mal.com` → `OPTIONS` 403; `GET` sem `Access-Control-Allow-Origin`.
  - `TestEstaticoFallback`: `WebDir` temporário com `index.html` e `assets/a.js`. `GET /calendario` → corpo do `index.html` + `no-cache`; `GET /assets/a.js` → `immutable`; `GET /api/v1/naoexiste` → 404 JSON.
  - `TestConfigOrigens`: `"https://a.com, wails://localhost"` → 2 origens; `"https://a.com/x"` → erro que contém `DION_ORIGENS_PERMITIDAS`.
- [ ] **Step 2:** `source <(scripts/banco-teste.sh) && cd servidor && go test ./internal/http/ ./internal/config/ -run 'Cors|Estatico|ConfigOrigens'` → FAIL.
- [ ] **Step 3:** implementar e ligar em `main.go`.
- [ ] **Step 4:** a mesma linha → PASS; depois `go vet ./... && go test -race ./...` → todos `ok`.
- [ ] **Step 5:** commit.

---

### Task 2: Monorepo e `pacotes/api` — tipos gerados, cliente e sessão

**Files:**
- Create: `package.json` (raiz, `"private": true`, scripts `gerar-api`, `test`, `build`), `pnpm-workspace.yaml` (`pacotes/*`, `web`), `tsconfig.base.json` (strict), `.gitignore` (acrescentar `node_modules/`, `dist/`, `web/test-results/`), `pacotes/api/{package.json,tsconfig.json,src/gerado.ts,src/cliente.ts,src/sessao.ts,src/erros.ts,src/index.ts}`
- Test: `pacotes/api/src/cliente.test.ts`

**Interfaces:**
- Produces (`@dion/api`):
  - `src/gerado.ts` gerado por `openapi-typescript ../../api/openapi.yaml -o src/gerado.ts` (script `gerar`). Exporta `paths`, `components`. Commitado; o teste de determinismo é regerar e ver diff vazio.
  - `type Esquemas = components["schemas"]`.
  - `interface ArmazenamentoSessao { lerRenovacao(): Promise<string | null>; gravarRenovacao(t: string): Promise<void>; limpar(): Promise<void> }`
  - `class Sessao`: `constructor(armazenamento: ArmazenamentoSessao, baseUrl: string, fetchFn?: typeof fetch)`; `entrar(email, senha): Promise<void>`; `entrarComGoogle(idToken): Promise<void>`; `sair(): Promise<void>`; `acesso(): string | null`; `renovar(): Promise<boolean>` (single-flight: chamadas concorrentes compartilham a mesma Promise); `aoExpirar(fn: () => void): void`.
  - `criarCliente(sessao: Sessao, baseUrl: string, fetchFn?: typeof fetch)` → cliente `openapi-fetch` `createClient<paths>` com middleware:
    - `onRequest`: põe `Authorization: Bearer <acesso>` se houver;
    - em 401 numa rota não `/auth/*`: `await sessao.renovar()`; se `true`, repete a requisição uma vez com o novo token; se `false`, chama os ouvintes de `aoExpirar` e devolve o 401.
  - `class ErroApi extends Error { status: number; codigo: string; detalhes?: unknown }`
  - `exigir<T>(r: { data?: T; error?: unknown; response: Response }): T` — lança `ErroApi` montado a partir de `Erro` (`codigo`, `mensagem`, `detalhes`).

- [ ] **Step 1:** `pnpm install` na raiz com as dependências do Tech Stack que este pacote usa (`openapi-fetch`, dev `openapi-typescript`, `vitest`, `typescript`). Antes, conferir a API atual no context7 (`/openapi-ts/openapi-typescript`).
- [ ] **Step 2: Testes falhando** (fetch falso):
  - `RenovacaoUnica`: acesso expirado, 3 GETs paralelos recebem 401 → exatamente 1 POST `/api/v1/auth/renovar`; os 3 são repetidos com o novo Bearer e resolvem 200.
  - `RenovacaoFalhaExpira`: `/auth/renovar` → 401 → `aoExpirar` chamado uma vez, `armazenamento.limpar` chamado, nenhuma nova tentativa.
  - `EntrarGuardaRenovacao`: `entrar` grava a renovação no armazenamento; o acesso fica só em memória (`acesso()` retorna; o armazenamento nunca recebe o token de acesso).
  - `ErroApiTipado`: resposta 409 `{codigo:"conflito_periodo", detalhes:{afetadas:[…]}}` → `exigir` lança `ErroApi` com `status 409`, `codigo "conflito_periodo"`, `detalhes.afetadas`.
- [ ] **Step 3:** `pnpm --filter @dion/api test` → FAIL.
- [ ] **Step 4:** implementar.
- [ ] **Step 5:** → PASS. `pnpm --filter @dion/api gerar && git diff --stat pacotes/api/src/gerado.ts` → vazio.
- [ ] **Step 6:** commit.

---

### Task 3: `pacotes/offline` — cache de leitura e fila de criação

**Files:**
- Create: `pacotes/offline/{package.json,tsconfig.json,src/cache.ts,src/fila.ts,src/rede.ts,src/index.ts}`
- Test: `pacotes/offline/src/cache.test.ts`, `fila.test.ts`

**Interfaces:**
- Consumes: `ErroApi` (Task 2).
- Produces (`@dion/offline`):
  - `abrirBanco(nome = "dion"): Promise<BancoOffline>` (`idb`), com stores `cache` (chave: string) e `fila` (chave autoincremento).
  - `class Cache { constructor(b: BancoOffline); gravar(chave: string, valor: unknown): Promise<void>; ler<T>(chave: string): Promise<{ valor: T; gravadoEm: number } | null>; limparTudo(): Promise<void> }`.
  - `type ItemFila = { id: number; tipo: "criar_tarefa" | "marcar_ocorrencia"; chave: string /* Idempotency-Key, crypto.randomUUID() */; corpo: unknown; alvo?: { tarefaId: string; data: string }; criadoEm: number; erro?: { codigo: string; mensagem: string } }`.
  - `class Fila`:
    - `constructor(b: BancoOffline, enviar: (item: ItemFila) => Promise<"ok" | "repetir" | { erro: { codigo: string; mensagem: string } }>)`
    - `adicionar(tipo, corpo, alvo?): Promise<ItemFila>`
    - `listar(): Promise<ItemFila[]>`
    - `descartar(id: number): Promise<void>`
    - `esvaziar(): Promise<{ enviados: number; comErro: number; adiados: number }>` — processa em ordem de `id`, sem dois `esvaziar` simultâneos (o segundo devolve a Promise do primeiro). `"ok"` remove o item; `"repetir"` mantém o item sem erro e segue para o próximo; `{erro}` grava o erro no item, mantém e segue. Itens que já têm erro são pulados até `descartar`, ou até `reenviar(id)` limpar o erro.
    - `reenviar(id): Promise<void>`
    - `aoMudar(fn: () => void): () => void`
  - `mapearResposta(status: number, corpo: unknown)`: `2xx` → `"ok"`; `409` com `idempotencia_em_andamento` → `"repetir"`; erro de rede → `"repetir"`; `5xx` → `"repetir"`; qualquer outro `4xx` → `{erro}`.
  - `class Rede { online(): boolean; aoMudar(fn: (online: boolean) => void): () => void }` sobre `navigator.onLine` + eventos `online`/`offline`.

- [ ] **Step 1: Testes falhando** (`fake-indexeddb/auto`):
  - `CacheIdaVolta`: gravar `"hoje"` → ler devolve o valor e o `gravadoEm`.
  - `FilaOrdemEChave`: dois `adicionar` → `listar` em ordem; chaves UUID diferentes; a chave não muda entre tentativas.
  - `FilaRejeicaoNaoBloqueia`: três itens; o `enviar` falso devolve `{erro:{codigo:"setor_arquivado"}}` no 2º → 1º e 3º removidos, 2º fica com `erro.codigo = "setor_arquivado"`; o retorno é `{enviados:2, comErro:1, adiados:0}`.
  - `FilaRepetir`: `"repetir"` no 1º → ele fica sem erro; o próximo `esvaziar` tenta de novo com a mesma chave.
  - `FilaSemConcorrencia`: dois `esvaziar()` em paralelo → `enviar` chamado uma vez por item.
  - `MapearResposta`: a tabela acima.
- [ ] **Step 2:** `pnpm --filter @dion/offline test` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** commit.

---

### Task 4: `web/` — esqueleto, tema Bússola, casca, login e senha

**Files:**
- Create: `web/{package.json,vite.config.ts,index.html,tsconfig.json}`, `web/src/{main.tsx,App.tsx}`, `web/src/tema/{tokens.css,cores.ts}`, `web/src/layout/Casca.tsx`, `web/src/comum/{Codigo.tsx,BarraProgresso.tsx,Secao.tsx,Confirmacao.tsx,AvisoOffline.tsx}`, `web/src/contexto.tsx` (provê `Sessao`, cliente, `Cache`, `Fila`, `Rede`, `QueryClient`), `web/src/paginas/{Entrar,DefinirSenha,EsqueciSenha}.tsx`, `web/src/armazenamentoWeb.ts`
- Test: `web/src/tema/cores.test.ts`, `web/src/paginas/Entrar.test.tsx`, `web/src/layout/Casca.test.tsx`

**Interfaces:**
- Consumes: `@dion/api`, `@dion/offline`.
- Produces:
  - `tokens.css`: variáveis CSS (`--cor-primaria: #1F4FE0`, `--cor-atrasada: #DC2626`, `--fundo-atrasada: #FFF5F5`, `--borda-atrasada: #FECACA`, `--texto: #0F172A`, `--texto-2: #64748B`, `--divisoria: #EEF0F4`, `--raio: 10px`), mais variantes escuras sob `[data-tema="escuro"]` e `@media (prefers-color-scheme: dark)` quando o tema for `sistema`.
  - `corDoSetor(setor: { cor?: string | null }, indice: number): string` — `setor.cor`, ou `PALETA[indice % 6]` com a paleta das Global Constraints.
  - `<Codigo codigo cor />` (etiqueta monoespaçada), `<BarraProgresso valor />`, `<Secao titulo contagem variante?: "atrasada" />`, `<Confirmacao titulo itens onConfirmar onCancelar />`, `<AvisoOffline />`.
  - `armazenamentoWeb: ArmazenamentoSessao` sobre o store `sessao` do IndexedDB.
  - Rotas (`react-router`):
    - públicas: `/entrar`, `/definir-senha?token=`, `/redefinir-senha?token=` (a mesma página, chamando `POST /auth/senha/definir`), `/esqueci-senha`;
    - protegidas: `/` (Início), `/calendario`, `/setores`, `/setores/:id`, `/tarefas/nova`, `/tarefas/:id`, `/configuracoes`.
    - Sem sessão → `/entrar`; o `aoExpirar` também leva para lá.
  - `Casca`: abas embaixo (Início, Calendário, Setores e Configurações; o Chat só entra na fase 3) até 768px; barra lateral acima disso.
  - `Entrar`: e-mail + senha; botão "Entrar com Google" (Google Identity Services carregado de `https://accounts.google.com/gsi/client`) só se `import.meta.env.VITE_GOOGLE_CLIENT_ID` estiver definido. Textos de erro em pt-BR por `codigo`: `nao_autenticado` → "E-mail ou senha incorretos."; `limite_tentativas` → "Muitas tentativas. Tente de novo em alguns minutos."; `conta_inexistente` → "Esta conta Google não está cadastrada no Dion.".
  - `vite.config.ts`: proxy de `/api` para `http://localhost:8080` no dev; `VITE_API_URL` (padrão `""`, mesma origem) como `baseUrl`.

- [ ] **Step 1:** conferir no context7 a API atual de `react-router` e `@tanstack/react-query`; instalar as dependências web do Tech Stack.
- [ ] **Step 2: Testes falhando:**
  - `corDoSetor`: sem cor e índice 6 → `#1F4FE0`; com `cor "#123456"` → `#123456`.
  - `EntrarErro`: cliente falso devolvendo 401 `nao_autenticado` → o texto "E-mail ou senha incorretos." aparece.
  - `EntrarSucesso`: o login redireciona para `/`.
  - `CascaResponsiva`: com `matchMedia` de 375px, abas embaixo com 4 itens; com 1200px, barra lateral.
  - `RotaProtegida`: sem sessão, `/calendario` redireciona para `/entrar`.
- [ ] **Step 3:** `pnpm --filter web test` → FAIL.
- [ ] **Step 4:** implementar.
- [ ] **Step 5:** → PASS. `pnpm --filter web build` → sem erro de tipo.
- [ ] **Step 6:** commit.

---

### Task 5: Início

**Files:**
- Create: `web/src/paginas/Inicio.tsx`, `web/src/dados/{hoje.ts,tarefas.ts,emAberto.ts}`
- Test: `web/src/paginas/Inicio.test.tsx`

**Interfaces:**
- Consumes: `GET /hoje`, `GET /em-aberto`, `POST /tarefas/{id}/concluir`, `PUT /tarefas/{id}/ocorrencias/{data}`; `Cache` (chaves `hoje`, `em-aberto`); `Fila` (`marcar_ocorrencia`); `Rede`.
- Produces:
  - `useHoje()` e `useEmAberto()` (React Query). Cada resposta bem-sucedida é gravada no `Cache`; offline, ou com erro de rede, lê do `Cache` e marca `desatualizado: true` com o horário do cache.
  - Tela (mockup aprovado):
    - Cabeçalho azul "Hoje", data longa em pt-BR e três contadores: **para hoje**, **atrasadas** e **em aberto** (a caixa de entrada é da fase 4; o terceiro contador mostra Em aberto).
    - Seção **Atrasadas** em bloco vermelho claro, com contagem. Cada item mostra `venceu ontem` ou `venceu há N dias`, contados no fuso do usuário a partir do fim da tarefa.
    - Seção **Para hoje**: itens com `<Codigo>` na cor do setor, hora (`HH:MM`, ou nada se for dia inteiro), nome do pai imediato (último item de `caminho`) e `<BarraProgresso>` quando `progresso > 0`.
    - Atalho para **Em aberto** (a lista em si fica na página Setores, ou num painel no próprio Início — escolha do executor, mas acessível a partir do Início).
    - Botão flutuante "+" → `/tarefas/nova`.
  - Marcar item:
    - tarefa normal → concluir (exige online; se houver `filhos_abertos`, abre a `Confirmação` e repete com `confirmar=true`);
    - ocorrência → `PUT .../ocorrencias/{data}` `{estado:"feita"}`; offline, entra na `Fila` e o item aparece como "pendente de envio".

- [ ] **Step 1: Testes falhando** (cliente falso + `fake-indexeddb`):
  - `SecaoAtrasadas`: resposta com 2 atrasadas e 3 do dia → seção "Atrasadas" com contagem 2 antes da "Para hoje" com contagem 3; o texto "venceu ontem" aparece no item que venceu ontem.
  - `OfflineLeCache`: uma primeira carga online grava o cache; com `Rede` offline, o remount mostra os mesmos itens e o aviso "sem conexão".
  - `OcorrenciaOffline`: offline, marcar uma recorrente → `Fila.listar()` tem 1 item `marcar_ocorrencia`; o item mostra "pendente de envio".
  - `ConcluirComFilhos`: 409 `filhos_abertos` com `quantidade 2` → a confirmação mostra "2 subtarefas abertas"; confirmar → POST com `confirmar=true`.
- [ ] **Step 2:** `pnpm --filter web test -- Inicio` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** commit.

---

### Task 6: Calendário

**Files:**
- Create: `web/src/paginas/Calendario.tsx`, `web/src/dados/calendario.ts`, `web/src/datas.ts`
- Test: `web/src/paginas/Calendario.test.tsx`, `web/src/datas.test.ts`

**Interfaces:**
- Consumes: `GET /calendario/mes/{ano}/{mes}`, `GET /calendario/dia/{data}`, `GET /preferencias` (fuso); `Cache` (chave `mes:AAAA-MM`).
- Produces:
  - `datas.ts`: `hojeNoFuso(fuso: string, agora?: Date): string` (`YYYY-MM-DD`); `formatarDiaLongo(data: string): string` (ex. "quinta, 24 de dezembro"); `diasDoMes(ano, mes): { data: string; doMes: boolean }[]` (grade de segunda a domingo, completando com dias vizinhos); `diasDesde(data: string, hoje: string): number`. Tudo com `Intl.DateTimeFormat` e `timeZone` explícito; nunca o fuso do navegador.
  - Tela: cabeçalho "Dezembro 2026" com setas de mês; grade com iniciais `S T Q Q S S D`; cada dia com até 3 pontinhos na cor do setor dos itens daquele dia (mais de 3 → `+`); hoje destacado em azul; abaixo, a lista do dia selecionado (padrão: hoje), no mesmo formato de linha do Início.

- [ ] **Step 1: Testes falhando:**
  - `HojeNoFuso`: `agora = 2026-12-24T02:30:00Z`, fuso `America/Sao_Paulo` → `"2026-12-23"`, mesmo com `process.env.TZ = "UTC"`.
  - `GradeDezembro2026`: o primeiro item é `2026-11-30` (segunda), e `2026-12-01` está na 2ª coluna.
  - `PontosPorSetor`: mês com dia 7 tendo itens de ACT e FAC → 2 pontos com as cores dos setores.
  - `SelecionarDia`: clicar no dia 7 → aparece a lista do dia 7.
- [ ] **Step 2:** `pnpm --filter web test -- Calendario datas` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** commit.

---

### Task 7: Setores e árvore

**Files:**
- Create: `web/src/paginas/{Setores.tsx,Setor.tsx}`, `web/src/dados/setores.ts`
- Test: `web/src/paginas/Setores.test.tsx`

**Interfaces:**
- Consumes: `GET/POST/PATCH /setores`, `POST /setores/{id}/arquivar|desarquivar`, `GET /setores/{id}/arvore`, `GET /em-aberto`; `Cache` (`setores`, `arvore:<id>`).
- Produces:
  - `Setores`: lista com crachá (prefixo na cor do setor), nome e "N abertas · M atrasadas" (contados a partir da árvore em cache, quando houver). Mais: criar setor (nome, prefixo de 2–5 letras, cor opcional da paleta), arquivar e desarquivar (os arquivados ficam numa seção recolhida) e a lista **Em aberto**.
  - `Setor`: árvore indentada (borda à esquerda por nível); cada nó mostra `<Codigo>`, nome, período efetivo (`dd/mm – dd/mm`), barra de progresso e a contagem de subtarefas. Os nós recolhem e expandem (padrão: os dois primeiros níveis abertos). Tocar no nome abre `/tarefas/:id`.
  - Erros do formulário em pt-BR: `duplicado` → "Já existe um setor com esse prefixo."; `validacao` → a mensagem do servidor.

- [ ] **Step 1: Testes falhando:**
  - `ArvoreIndentada`: 3 níveis → 3 profundidades de indentação; o progresso do pai aparece.
  - `CriarSetorDuplicado`: 409 `duplicado` → a mensagem acima.
  - `ArquivadosRecolhidos`: setor arquivado não aparece na lista principal; aparece ao expandir "Arquivados".
  - `ArvoreOffline`: offline, depois de uma visita → a árvore vem do cache e os botões de edição ficam desabilitados.
- [ ] **Step 2:** `pnpm --filter web test -- Setores` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** commit.

---

### Task 8: Tarefa — criação rápida, detalhe e edição

**Files:**
- Create: `web/src/paginas/{NovaTarefa.tsx,Tarefa.tsx}`, `web/src/tarefa/{CamposDatas.tsx,CamposRecorrencia.tsx,CamposJanelas.tsx,Metas.tsx,Reflexao.tsx}`
- Test: `web/src/paginas/Tarefa.test.tsx`, `NovaTarefa.test.tsx`

**Interfaces:**
- Consumes: `POST /tarefas` (`Idempotency-Key`), `GET/PATCH/DELETE /tarefas/{id}`, `POST /tarefas/{id}/mover|concluir|cancelar|reabrir`, `GET /categorias`, `GET /origens`, `GET /setores`; `Fila` (`criar_tarefa`); o último setor usado (`Cache`, chave `ultimo-setor`).
- Produces:
  - `NovaTarefa` (criação rápida): nome, setor (padrão: o último usado), data opcional e pai opcional. O pai só pode ser escolhido online; offline o campo some.
    - online → `POST /tarefas` com `Idempotency-Key`;
    - offline → `Fila.adicionar("criar_tarefa", corpo)` e volta ao Início com o item marcado "pendente";
    - "mais detalhes" leva à página completa depois de criar (só online).
  - `Tarefa` (detalhe e edição, só online; offline fica só leitura, com o aviso):
    - **Campos simples:** nome, descrição, prioridade (Baixa, Média, Alta, Urgente), origem, categorias (multisseleção) e lembrete em minutos.
    - **Datas** (`CamposDatas`): dia inteiro × com hora, início e fim. Em pai, o seletor "datas fixas" alterna entre "período definido por você" e "calculado pelas subtarefas"; quando calculado, mostra o período efetivo e não deixa editar.
    - **Recorrência** (`CamposRecorrencia`): diária, semanal (dias da semana) ou mensal (dia do mês); intervalo, início, fim opcional e hora opcional. É escondida quando a tarefa tem filhos.
    - **Janelas** (`CamposJanelas`).
    - **Metas** (`Metas`): lista editável com marcar, adicionar, remover e reordenar.
    - **Reflexão** (`Reflexao`): Motivo, Como e Porque, em destaque.
    - **Ações:** concluir, cancelar, reabrir, mover (escolher novo pai ou setor), excluir (com confirmação) e "+ subtarefa".
    - **Salvar:** `PATCH` só com os campos alterados; campos limpos vão em `limpar`.
  - Tratamento de erro:
    - `conflito_periodo` → `Confirmacao` listando cada afetada (`código · nome: dd/mm–dd/mm → dd/mm–dd/mm`); confirmar repete com `?confirmar=true`.
    - `fora_do_periodo` → "Fora do período do pai (dd/mm – dd/mm)", com o limite vindo de `detalhes.limite`.
    - `ciclo` → "Não dá para mover uma tarefa para dentro dela mesma."
    - `setor_arquivado` → "Este setor está arquivado."

- [ ] **Step 1: Testes falhando:**
  - `EncolherPaiConfirma`: o PATCH devolve 409 `conflito_periodo` com 1 afetada → a confirmação lista `ACT-2 · Filho: 20/12–25/12 → 15/12–15/12`; confirmar → PATCH com `confirmar=true`.
  - `PatchSoAlterados`: mudar só o nome → o corpo do PATCH tem exatamente `{nome}`.
  - `LimparCampo`: apagar a descrição → `limpar` contém `"descricao"`.
  - `NovaTarefaOffline`: offline → `Fila` com 1 `criar_tarefa` cujo `corpo.setor_id` é o último setor usado; não há campo de pai.
  - `NovaTarefaOnlineIdempotente`: o POST leva o cabeçalho `Idempotency-Key` (UUID).
  - `EdicaoOfflineSoLeitura`: offline, os inputs ficam desabilitados e o aviso aparece.
- [ ] **Step 2:** `pnpm --filter web test -- Tarefa NovaTarefa` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** commit.

---

### Task 9: Configurações, tema e cadastros

**Files:**
- Create: `web/src/paginas/Configuracoes.tsx`, `web/src/dados/{preferencias.ts,cadastros.ts}`
- Test: `web/src/paginas/Configuracoes.test.tsx`

**Interfaces:**
- Consumes: `GET /eu`, `GET/PUT /preferencias`, `POST /auth/senha/trocar`, `POST /auth/sair`, CRUD de `/categorias` e `/origens`.
- Produces:
  - **Perfil:** nome, e-mail, indicação "Google vinculado".
  - **Trocar senha:** atual + nova, com o mínimo de 10 caracteres validado no cliente também.
  - **Preferências:**
    - fuso: lista de `Intl.supportedValuesOf("timeZone")`, padrão `America/Sao_Paulo`;
    - tema: Sistema, Claro ou Escuro; aplicado em `document.documentElement.dataset.tema` na hora;
    - resumo da manhã: ativo e horário. Rotulado "no celular (fase 1c)", mas salvo desde já.
  - **Categorias e origens:** listar, criar, renomear e excluir (excluir com confirmação).
  - **Sair:** `POST /auth/sair`, limpa a sessão e o cache (`Cache.limparTudo`) e vai para `/entrar`.

- [ ] **Step 1: Testes falhando:**
  - `TemaAplicado`: escolher Escuro → `data-tema="escuro"` e PUT com `tema:"escuro"`.
  - `SenhaCurta`: nova senha com 9 caracteres → erro no cliente, sem requisição.
  - `SairLimpa`: após sair, o `Cache` está vazio, o armazenamento da sessão foi limpo e a rota é `/entrar`.
- [ ] **Step 2:** `pnpm --filter web test -- Configuracoes` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** commit.

---

### Task 10: Fila offline na UI e reconexão

**Files:**
- Create: `web/src/comum/PainelFila.tsx`, `web/src/offline/sincronizar.ts`
- Modify: `web/src/contexto.tsx`, `web/src/layout/Casca.tsx`
- Test: `web/src/offline/sincronizar.test.ts`, `web/src/comum/PainelFila.test.tsx`

**Interfaces:**
- Consumes: `Fila`, `Rede`, `mapearResposta` (Task 3); cliente (Task 2).
- Produces:
  - `criarEnviar(cliente): (item: ItemFila) => Promise<...>`:
    - `criar_tarefa` → `POST /tarefas` com `Idempotency-Key: item.chave`;
    - `marcar_ocorrencia` → `PUT /tarefas/{tarefaId}/ocorrencias/{data}` com a mesma chave;
    - a resposta passa por `mapearResposta`.
  - Sincronização:
    - `Fila.esvaziar()` roda ao voltar a conexão (`Rede.aoMudar(true)`), na abertura do app e a cada 60 s se houver itens;
    - depois de qualquer `enviados > 0`, invalida as queries `hoje`, `em-aberto`, `mes:*` e `arvore:*`.
  - `PainelFila`, um indicador na `Casca`:
    - mostra "N pendentes" quando há itens, e "N com erro" em vermelho quando algum tem erro;
    - ao abrir, lista os itens com tipo, nome e erro em pt-BR, e os botões "Tentar de novo" (`reenviar`) e "Descartar".

- [ ] **Step 1: Testes falhando:**
  - `ReconectarEsvazia`: 2 itens na fila, `Rede` vai a online → 2 POSTs, cada um com sua `Idempotency-Key`; depois a fila fica vazia e a query `hoje` é invalidada.
  - `ErroVisivel`: um item com `erro.codigo = "setor_arquivado"` → o painel mostra "1 com erro" e o texto "Este setor está arquivado."; "Descartar" o remove.
  - `MesmaChaveNoReenvio`: a 1ª tentativa dá erro de rede, a 2ª dá 201 → as duas requisições usam a mesma `Idempotency-Key`.
- [ ] **Step 2:** `pnpm --filter web test -- sincronizar PainelFila` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** commit.

---

### Task 11: Desktop — Wails v3

**Files:**
- Create: `desktop/go.mod` (module `github.com/turos22/Dion/desktop`, `go 1.26`), `desktop/main.go`, `desktop/sessao.go`, `desktop/config.go`, `desktop/Taskfile.yml` ou o que o `wails3 init` gerar (manter só o necessário), `web/src/armazenamentoDesktop.ts`
- Test: `desktop/sessao_test.go`, `desktop/config_test.go`

**Interfaces:**
- Consumes: o build de `web/` (`web/dist`), copiado ou embutido em `desktop/frontend/dist` no build.
- Produces:
  - `SessaoServico` (serviço Wails exposto ao JS): `LerRenovacao() (string, error)`, `GravarRenovacao(t string) error`, `Limpar() error`, sobre o `go-keyring` com serviço `"dion"` e usuário `"renovacao"`. Interface `chaveiro` com `Get/Set/Delete` para injetar um falso nos testes.
  - `ConfigServico`: `URLServidor() string` lido de `$XDG_CONFIG_HOME/dion/desktop.json` (`{"url_servidor":"https://..."}`), ou `%AppData%\dion\desktop.json` no Windows; se faltar, `""` e a UI pede a URL na primeira abertura e grava com `GravarURLServidor(url string) error` (só `https://`, ou `http://localhost`).
  - `armazenamentoDesktop: ArmazenamentoSessao` chamando o `SessaoServico` pelos bindings gerados. O `web/` escolhe entre o armazenamento web e o desktop pela presença do runtime Wails (`window.wails` ou a checagem documentada).
  - Janela: título "Dion", 1200×800, mínimo 380×600.
  - O desktop não tem login Google na 1b (o fluxo OAuth fora do navegador fica para depois) → o botão Google fica escondido no desktop.
  - A origem do webview (conferir no context7/doc do Wails v3 qual é; ex. `wails://localhost`) precisa estar documentada no README do `desktop/` para pôr em `DION_ORIGENS_PERMITIDAS`.

- [ ] **Step 0:** conferir os pré-requisitos (`command -v wails3`, `pkg-config --exists webkitgtk-6.0 gtk4`). Se faltarem → BLOCKED, citando os comandos da seção Pré-requisitos.
- [ ] **Step 1:** conferir no context7 (`/llmstxt/v3_wails_io_llms_txt`) serviços, bindings e AssetOptions do v3.
- [ ] **Step 2: Testes falhando:**
  - `TestSessaoChaveiro`: o chaveiro falso faz a ida e volta de grava/lê/limpa; `Limpar` sem nada gravado → `nil`.
  - `TestConfigURL`: grava e lê; `http://exemplo.com` → erro; arquivo ausente → `""`.
- [ ] **Step 3:** `cd desktop && go test ./...` → FAIL.
- [ ] **Step 4:** implementar.
- [ ] **Step 5:** → PASS; `pnpm --filter web build && cd desktop && wails3 build` (ou a task equivalente) → binário Linux gerado; `file` no binário → `ELF 64-bit ... x86-64`.
- [ ] **Step 6:** abrir o binário apontando para um `dion servir` local (com `DION_ORIGENS_PERMITIDAS` contendo a origem do webview), entrar e ver o Início; registrar no relatório o que se viu, com captura de tela, se possível.
- [ ] **Step 7:** commit.

---

### Task 12: Ponta a ponta com navegador real

**Files:**
- Create: `web/playwright.config.ts`, `web/e2e/fluxo.spec.ts`, `scripts/e2e.sh`
- Test: os próprios arquivos

**Interfaces:**
- Consumes: tudo o que veio antes.
- Produces:
  - `scripts/e2e.sh`, que:
    1. sobe o banco de teste;
    2. cria o banco `dion_e2e` do zero;
    3. compila `dion` e roda `dion migrar`;
    4. cria a conta `e2e@dion.test` por SQL direto, com hash gerado por um helper Go de teste. Valor só de teste, gravado no próprio script como fixture;
    5. sobe `dion servir` com `DION_WEB_DIR=web/dist` e `DION_URL_PUBLICA=http://localhost:8080`;
    6. roda o Playwright contra `http://localhost:8080`;
    7. derruba tudo.

    Usar a skill `webapp-testing` como referência.
  - `fluxo.spec.ts`:
    1. Entrar → Início vazio.
    2. Criar o setor `ACT` → criar a tarefa "Pai" com datas fixas 01–31/12 e a subtarefa "Filho" 20–25/12 → editar o pai para 01–15/12 → a confirmação lista o Filho → confirmar → o Filho passa a 15/12.
    3. Criar uma tarefa para hoje → ela aparece em "Para hoje" com `ACT-n`.
    4. Offline (`context.setOffline(true)`): criar tarefa rápida → "1 pendente" → online → o pendente some e a tarefa aparece.
    5. Calendário: o dia de hoje tem um ponto na cor do ACT.

- [ ] **Step 1:** `pnpm --filter web exec playwright install chromium` (download de navegador de teste; avisar o tamanho no relatório).
- [ ] **Step 2:** escrever o spec; `scripts/e2e.sh` → FAIL no primeiro passo ainda não satisfeito (ou PASS direto, se as tasks anteriores já cobrirem; registrar).
- [ ] **Step 3:** corrigir o que o e2e revelar, com um teste unitário quando o defeito for de unidade.
- [ ] **Step 4:** `scripts/e2e.sh` → todos os testes passam. Rodar também `pnpm -r test` e `cd servidor && go test -race ./...` → tudo verde.
- [ ] **Step 5:** commit.

---

## Fora desta fase

- Android (1c), deploy na VM (1d), Chat e sugestões da IA (fase 3), caixa de entrada (fase 4), login Google no desktop.
