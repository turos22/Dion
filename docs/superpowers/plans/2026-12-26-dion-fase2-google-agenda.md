# Dion fase 2 — Google Agenda — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** tarefas com data do Dion aparecem numa agenda "Dion" no Google, mantidas em dia pelo servidor.

**Architecture:** pacote novo `servidor/internal/agenda` com três partes: cliente HTTP do Google (interface fakeável), serviço da integração (OAuth, estado, desconectar) e reconciliador. O reconciliador não depende de hooks em cada escrita: calcula o conjunto desejado de eventos a partir de `calendario.Consulta` numa janela de datas, compara com a tabela local `google_eventos` (hash do conteúdo) e aplica só a diferença. Roda num worker do monólito a cada 5 min e é "cutucado" após qualquer escrita bem-sucedida em `/api/v1/tarefas*`. Falha = estado no banco + nova tentativa com backoff; a durabilidade vem do próprio estado das tarefas (decisão do Claude, refina a "fila" da spec).

**Tech Stack:** Go 1.26, pgx, goose, oapi-codegen strict, `golang.org/x/oauth2` (já indireto; vira direto), Calendar API v3 via `net/http` puro (sem `google.golang.org/api`); React web/desktop; Expo + Paper + `expo-web-browser`.

**Spec:** `docs/superpowers/specs/2026-12-26-dion-fase2-google-agenda-design.md` (e §3/§10/§11 de `2026-12-24-dion-design.md`).

## Global Constraints

- Código, identificadores e mensagens em português; comentários mínimos; TDD; commit por task na branch `feat/fase2-google-agenda`, sem push.
- Escopo OAuth único: `https://www.googleapis.com/auth/calendar.app.created`; `access_type=offline`, `prompt=consent`.
- Redirect: `${DION_URL_PUBLICA}/api/v1/integracoes/google/retorno`.
- Variáveis: `DION_GOOGLE_AGENDA_CLIENT_ID`, `DION_GOOGLE_AGENDA_CLIENT_SECRET`, `DION_CHAVE_CRIPTO` (64 hex = 32 bytes). Faltando qualquer uma → integração desligada, `GET /integracoes/google` devolve `configurada:false`; não é erro de inicialização. Chave presente mas inválida → erro de inicialização.
- Refresh token só cifrado (AES-256-GCM, nonce aleatório prefixado). Nunca logar token, code ou secret.
- Agenda criada com `summary: "Dion"`, fuso = fuso do usuário.
- Só data → evento dia inteiro (`start.date`/`end.date` exclusivo = dia+1); com hora → `dateTime` no fuso do usuário.
- Ocorrência concluída/cancelada, tarefa concluída/cancelada/excluída → sem evento.
- Lembrete com destino `google` ou `ambos` → `reminders: {useDefault:false, overrides:[{method:"popup", minutes:N}]}`; senão `useDefault:false, overrides:[]`.
- Id do evento = hex minúsculo de SHA-256(`tarefaID|AAAA-MM-DD`) (caracteres válidos no alfabeto base32hex do Google).
- Janela de reconciliação: hoje−7 dias até hoje+90 dias no fuso do usuário.
- "Setor" aparece como "Área" nos textos de UI.
- Não tocar em WAHA/n8n; nada de deploy nesta branch.

## Review Focus

- Usuário revoga o acesso pelo painel do Google → Google responde `invalid_grant`: integração vira `estado=revogada`, para de tentar, UI mostra "Reconecte". (teste na Task 5)
- Agenda "Dion" apagada manualmente no Google → 404 ao inserir: recria a agenda, limpa `google_eventos`, reenvia. (Task 5)
- `state` do OAuth reutilizado, expirado (>10 min) ou de outro usuário → 400 e nada gravado. (Task 4)
- Evento já existe no Google (reenvio após falha no meio) → 409 no insert vira update; sem duplicata. (Task 3/5)
- Duas reconciliações simultâneas (tick + cutucão) do mesmo usuário → serializadas (`pg_try_advisory_xact_lock` por usuário); a segunda sai sem fazer nada. (Task 5)

---

### Task 1: Configuração e cifra

**Files:**
- Modify: `servidor/internal/config/config.go`, `servidor/internal/config/config_test.go`
- Create: `servidor/internal/cripto/cripto.go`, `servidor/internal/cripto/cripto_test.go`

**Interfaces:**
- Produces: `Config.GoogleAgenda *GoogleAgenda` (nil = desligada), `type GoogleAgenda struct{ ClientID, ClientSecret string; Chave []byte }`; `cripto.Novo(chave []byte) (*Cifra, error)`, `(*Cifra).Cifrar([]byte) ([]byte, error)`, `(*Cifra).Decifrar([]byte) ([]byte, error)`.

- [ ] Testes de config: as três variáveis → `GoogleAgenda` preenchido; faltando uma → nil; `DION_CHAVE_CRIPTO` com tamanho ≠ 64 hex ou não-hex → erro "DION_CHAVE_CRIPTO deve ter 64 caracteres hexadecimais".
- [ ] Testes de cripto: ida e volta; dois cifrados do mesmo texto diferem; texto adulterado → erro; chave ≠ 32 bytes → erro.
- [ ] Rodar `cd servidor && go test ./internal/config ./internal/cripto` → FAIL; implementar; → PASS.
- [ ] Commit `feat(servidor): configuração da integração Google Agenda e cifra AES-GCM`.

### Task 2: Banco e destino do lembrete

**Files:**
- Create: `servidor/internal/banco/migracoes/00008_google_agenda.sql`
- Modify: `servidor/internal/tarefas/{tipos.go,repositorio.go,servico.go}` + testes; `api/openapi.yaml`; regenerar `servidor/internal/http/api.gen.go` (`go generate ./internal/http`); `servidor/internal/http/tarefas.go`; `servidor/internal/calendario/regras.go` (Item ganha `LembreteDestino`); `pacotes/api` tipos gerados (seguir o script existente de geração do pacote).

**Interfaces:**
- Produces: tabelas
  - `integracoes_google(usuario_id uuid PK FK usuarios ON DELETE CASCADE, token_cifrado bytea NOT NULL, agenda_id text, estado text NOT NULL CHECK (estado IN ('ativa','revogada')), ultimo_envio timestamptz, ultimo_erro text, falhas int NOT NULL DEFAULT 0, proxima_tentativa timestamptz, criada_em timestamptz NOT NULL DEFAULT now())`
  - `google_estados_oauth(estado text PK, usuario_id uuid NOT NULL FK ON DELETE CASCADE, volta text NOT NULL, expira_em timestamptz NOT NULL)`
  - `google_eventos(usuario_id uuid FK ON DELETE CASCADE, evento_id text, hash text NOT NULL, PRIMARY KEY (usuario_id, evento_id))`
  - `tarefas.lembrete_destino text NOT NULL DEFAULT 'app' CHECK (IN ('app','google','ambos'))`
- Produces: `tarefas.DestinoLembrete` (`"app"|"google"|"ambos"`) em `Tarefa`, `EntradaTarefa`, `EdicaoTarefa`; campo `lembrete_destino` (enum) na API de tarefa (leitura, criação, edição) e em `ItemCalendario`.

- [ ] Teste de serviço: criar com `google`, ler de volta; editar para `ambos`; omitido → `app`; valor inválido rejeitado pela API (400).
- [ ] Rodar testes de `./internal/tarefas ./internal/http` → FAIL; migração + campos; → PASS; `go test ./...` verde.
- [ ] Commit `feat(servidor): tabelas da integração Google e destino do lembrete`.

### Task 3: Cliente da Calendar API

**Files:**
- Create: `servidor/internal/agenda/google.go`, `servidor/internal/agenda/google_test.go`

**Interfaces:**
- Produces:
  ```go
  type Evento struct {
      ID, Titulo, Descricao string
      DiaInteiro bool
      Data, DataFim datas.Data      // dia inteiro: fim inclusivo; o cliente soma 1
      Inicio, Fim time.Time         // com hora
      Fuso string
      LembreteMin *int
  }
  type ClienteAgenda interface {
      CriarAgenda(ctx context.Context, tok *oauth2.Token, nome, fuso string) (agendaID string, err error)
      SalvarEvento(ctx context.Context, tok *oauth2.Token, agendaID string, e Evento) error // insert; 409 → PUT update
      ExcluirEvento(ctx context.Context, tok *oauth2.Token, agendaID, eventoID string) error // 404/410 = sucesso
      Revogar(ctx context.Context, tok *oauth2.Token) error
  }
  var ErrAgendaSumiu = errors.New("agenda não encontrada")   // 404 em operações da agenda
  var ErrAcessoRevogado = errors.New("acesso revogado")      // invalid_grant / 401 após refresh
  func NovoClienteGoogle(cfg *oauth2.Config, base string) ClienteAgenda // base = "https://www.googleapis.com/calendar/v3"; testes passam httptest
  ```
- [ ] Testes com `httptest.Server`: corpo JSON do insert (dia inteiro: `end.date` = dia+1; com hora: `dateTime` RFC3339 e `timeZone`; reminders conforme Global Constraints); 409 → segunda chamada PUT em `/calendars/{a}/events/{id}`; delete 404 → nil; 404 em agenda → `ErrAgendaSumiu`; token endpoint devolvendo `invalid_grant` → `errors.Is(err, ErrAcessoRevogado)`.
- [ ] FAIL → implementar (cliente HTTP de `cfg.Client(ctx, tok)`) → PASS.
- [ ] Commit `feat(servidor): cliente da Google Calendar API`.

### Task 4: Serviço da integração e endpoints

**Files:**
- Create: `servidor/internal/agenda/integracao.go`, `servidor/internal/agenda/integracao_test.go`, `servidor/internal/http/integracoes.go`, `servidor/internal/http/integracoes_test.go`
- Modify: `api/openapi.yaml`, gerados, `servidor/internal/http/servidor.go`, `servidor/cmd/dion/main.go`

**Interfaces:**
- Consumes: Task 1 (`Cifra`, `GoogleAgenda`), Task 2 (tabelas), Task 3 (`ClienteAgenda`).
- Produces:
  ```go
  type Integracao struct{ /* pool, cifra, oauth cfg, cliente, agora, cutucar func(uuid.UUID) */ }
  func NovaIntegracao(pool *pgxpool.Pool, cfg *config.GoogleAgenda, urlPublica string, cliente ClienteAgenda, agora func() time.Time) *Integracao
  func (i *Integracao) URLAutorizacao(ctx, usuarioID uuid.UUID, volta string) (string, error)
  func (i *Integracao) Retorno(ctx, code, estado string) (volta string, err error)
  func (i *Integracao) Situacao(ctx, usuarioID uuid.UUID) (Situacao, error)
  func (i *Integracao) Desconectar(ctx, usuarioID uuid.UUID) error
  type Situacao struct{ Configurada, Conectada, Revogada bool; UltimoEnvio *time.Time; UltimoErro *string }
  var ErrEstadoInvalido = errors.New("estado OAuth inválido ou expirado")
  ```
  `volta` aceita só `${URLPublica}/configuracoes` ou `dion://integracoes`; outro valor → erro de validação. `estado` = 32 bytes aleatórios base64url, uso único (DELETE … RETURNING), expira em 10 min. `Retorno` troca o code, cifra o refresh token, cria a agenda "Dion" no fuso do usuário, grava `estado='ativa'` (upsert, limpando `google_eventos` do usuário) e chama `cutucar`. Retorno com `error` na query (usuário negou) → redireciona para `volta?google=negado`; sucesso → `volta?google=conectado`. `Desconectar` chama `Revogar` (falha ignorada), apaga a linha e `google_eventos`.
- Endpoints (prefixo `/api/v1`):
  - `GET /integracoes/google` (autenticado) → `{configurada, conectada, revogada, ultimo_envio, ultimo_erro}`
  - `POST /integracoes/google/conectar` (autenticado) body `{volta}` → `{url}`
  - `GET /integracoes/google/retorno` (público) → 302 para `volta?google=...`; estado inválido → 400 HTML simples "Link expirado. Volte ao Dion e tente de novo."
  - `DELETE /integracoes/google` (autenticado) → 204
  - Desligada (`cfg == nil`): `conectar`/`retorno` → 503 `integracao_nao_configurada`.
- [ ] Testes (banco de teste + fake `ClienteAgenda` + `httptest` para o token endpoint): URL contém escopo, `access_type=offline`, redirect correto; estado reutilizado → `ErrEstadoInvalido`; expirado → idem; volta inválida rejeitada; retorno grava token cifrado (≠ texto) e agenda_id; desconectar apaga; endpoints com e sem configuração.
- [ ] FAIL → implementar → PASS; `go test ./...` verde.
- [ ] Commit `feat(servidor): conexão OAuth com Google Agenda`.

### Task 5: Reconciliador e worker

**Files:**
- Create: `servidor/internal/agenda/reconciliar.go`, `servidor/internal/agenda/reconciliar_test.go`, `servidor/internal/agenda/worker.go`
- Modify: `servidor/internal/http/servidor.go` (middleware de cutucão), `servidor/cmd/dion/main.go`

**Interfaces:**
- Consumes: `calendario.Consulta.Dia` (ou um novo `Consulta.Intervalo(ctx, usuarioID, de, ate datas.Data) (map[datas.Data][]Item, error)` extraído de `Mes`, preferível), Task 3, Task 4.
- Produces:
  ```go
  func NovoReconciliador(pool *pgxpool.Pool, cons *calendario.Consulta, integ *Integracao, cliente ClienteAgenda, agora func() time.Time) *Reconciliador
  func (r *Reconciliador) Reconciliar(ctx context.Context, usuarioID uuid.UUID) error
  func (r *Reconciliador) Rodar(ctx context.Context, intervalo time.Duration) // loop; termina com ctx
  func (r *Reconciliador) Cutucar(usuarioID uuid.UUID)                  // não bloqueia; coalesce
  func eventosDesejados(itens map[datas.Data][]calendario.Item, fuso string) map[string]Evento // pura
  ```
  Regras: título = nome da tarefa; descrição = caminho ("Área › Pai › …") + código; item com `Ocorrencia` concluída/cancelada não entra; tarefa com período de vários dias com hora vira um evento por dia em que aparece (é o que o calendário mostra). Hash = SHA-256 do JSON do `Evento`. Para cada id desejado com hash diferente ou ausente → `SalvarEvento` e upsert do hash; id local fora do desejado e dentro da janela → `ExcluirEvento` e delete. Sucesso → `ultimo_envio=agora, falhas=0, ultimo_erro=NULL`. Erro → `falhas+1`, `ultimo_erro` (mensagem curta, sem token), `proxima_tentativa = agora + min(2^falhas min, 60 min)`; `Rodar` pula usuários com `proxima_tentativa > agora` (o cutucão ignora o backoff). `ErrAcessoRevogado` → `estado='revogada'`, sem retry. `ErrAgendaSumiu` → recria agenda, limpa `google_eventos`, reconcilia de novo uma vez. Lock: `pg_try_advisory_xact_lock(hashtext('dion-agenda:'||usuario_id))` numa tx curta que envolve a reconciliação; sem lock → retorna nil.
  Middleware: resposta 2xx em método ≠ GET sob `/api/v1/tarefas` → `Cutucar(usuario)`. `main.go`: se configurada, `go rec.Rodar(ctx, 5*time.Minute)`.
- [ ] Testes de `eventosDesejados` (puro): dia inteiro, com hora, ocorrência concluída fora, lembrete google/ambos/app.
- [ ] Testes de `Reconciliar` com banco de teste e fake: primeira vez envia tudo; segunda sem mudança → zero chamadas; editar nome → 1 `SalvarEvento`; concluir → 1 `ExcluirEvento`; `ErrAcessoRevogado` → revogada; `ErrAgendaSumiu` → `CriarAgenda` + reenvio; erro genérico → falhas=1 e `proxima_tentativa` ≈ agora+2min; duas chamadas concorrentes → fake vê um único lote.
- [ ] Teste do middleware: POST /tarefas 201 cutuca; GET não; 4xx não.
- [ ] FAIL → implementar → PASS; `go test -race ./...` verde.
- [ ] Commit `feat(servidor): reconciliação das tarefas com a Google Agenda`.

### Task 6: Web e desktop

**Files:**
- Modify: `web/src/paginas/Configuracoes.tsx` (+ teste), `web/src/dados/` (novo `integracoes.ts`), formulário de tarefa em `web/src/tarefa/` (+ teste), desktop só se houver shell próprio de Configurações.

**Interfaces:**
- Consumes: endpoints da Task 4; `lembrete_destino` da Task 2 via `@dion/api`.
- [ ] Testes: seção "Integrações" mostra "Não configurada" (configurada=false), botão "Conectar Google Agenda" chama `conectar` com `volta = ${origin}/configuracoes` e navega para `url`; conectada mostra "Conectado · último envio dd/mm hh:mm" e "Desconectar" (com confirmação); revogada mostra "Acesso revogado — reconecte"; `?google=conectado` exibe aviso de sucesso, `?google=negado` aviso neutro. Formulário: com lembrete definido aparece o seletor "Avisar no: App / Google / Ambos" (Google desabilitado com dica se não conectado); envia `lembrete_destino`.
- [ ] Desktop (Wails): o botão abre a URL no navegador do sistema (API do Wails já usada no projeto para links externos, ou `window.open`) e a tela re-consulta a situação ao ganhar foco.
- [ ] FAIL → implementar → PASS (`pnpm -r test`, `pnpm -r typecheck` ou os scripts equivalentes do repo).
- [ ] Commit `feat(web): integração com Google Agenda nas Configurações`.

### Task 7: Android

**Files:**
- Create: `mobile/app/configuracoes/integracoes.tsx` (+ teste em `mobile/app/__tests__/`)
- Modify: `mobile/app/(abas)/configuracoes.tsx` (item "Integrações"), `mobile/app/configuracoes/_layout.tsx`, `mobile/src/tarefa/Formulario.tsx` + `campos.ts` (+ testes), `mobile/package.json` (`expo-web-browser`, versão compatível com o SDK via `npx expo install`)

**Interfaces:**
- Consumes: mesmos da Task 6.
- [ ] Testes: mesma matriz de estados da Task 6 com Paper; conectar chama `WebBrowser.openAuthSessionAsync(url, "dion://integracoes")` (mock) e, ao voltar, re-consulta a situação; formulário com o seletor de destino (SegmentedButtons).
- [ ] FAIL → implementar → PASS (`pnpm --filter mobile test`, typecheck).
- [ ] Build `scripts/apk.sh` gera `mobile/dist/dion-0.1.0.apk` sem erro.
- [ ] Commit `feat(mobile): integração com Google Agenda`.

### Task 8: Deploy e documentação

**Files:**
- Modify: `deploy/.env.exemplo`, `deploy/README.md`, `deploy/compose.yaml` (repassar as três variáveis ao serviço `dion`)
- [ ] `.env.exemplo` com as três variáveis vazias e o comentário de como gerar a chave (`openssl rand -hex 32`) e aviso de que perdê-la exige reconectar.
- [ ] README: seção "Google Agenda" com o passo a passo do Cloud Console (projeto, Calendar API, Branding, Audience *In production*, escopo `calendar.app.created`, cliente Web e redirect).
- [ ] `docker compose -f deploy/compose.yaml config` sem erro (com `.env.exemplo` copiado para um diretório temporário).
- [ ] Commit `docs(deploy): variáveis e passo a passo do Google Agenda`.
