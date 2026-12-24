# Dion — Fase 1a: servidor — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Servidor Go do Dion com contas, cadastros, tarefas em árvore (datas, progresso, recorrência), calendário e API REST documentada em OpenAPI — a base que web, desktop e Android (planos 1b, 1c) consomem.

**Architecture:** Um binário Go (`dion`), monólito modular em `servidor/internal/<modulo>`. Regras de domínio em funções puras testadas sem banco; persistência em PostgreSQL via pgx com SQL escrito à mão; derivados (período do pai, progresso) **calculados na leitura**, nunca gravados. HTTP gerado do contrato `api/openapi.yaml` por oapi-codegen (strict server sobre `net/http`).

**Tech Stack:** Go 1.26+, PostgreSQL 17, `github.com/jackc/pgx/v5` (pgxpool + stdlib para migração), `github.com/pressly/goose/v3`, `github.com/oapi-codegen/oapi-codegen/v2` (via `go tool`), `github.com/google/uuid`, `golang.org/x/crypto/argon2`, `github.com/coreos/go-oidc/v3`. Testes: `testing` padrão + Postgres real em podman.

**Spec:** `docs/superpowers/specs/2026-12-24-dion-design.md`

## Global Constraints

- Código, identificadores, mensagens de erro e commits em português; termos técnicos consagrados em inglês.
- Comentários mínimos — explicar no chat, não no código.
- Nenhuma dependência além das listadas no Tech Stack sem aprovação do Arthur.
- Todo registro pertence a um `usuario_id`; toda consulta filtra por ele.
- Datas e horas gravadas em UTC (`timestamptz`); tarefas de dia inteiro em `date`; exibição no fuso do usuário (padrão `America/Sao_Paulo`).
- Regras de domínio valem no servidor, que é a fonte da verdade.
- Binário precisa compilar para `linux/arm64` (VM Oracle Ampere A1): sem cgo.
- Nenhum segredo no repositório; configuração por variável de ambiente.
- **Commit só com pedido explícito do Arthur.** O último passo de cada tarefa é mostrar `git status` + `git diff --stat` e aguardar.
- TDD: teste falhando antes do código, em toda tarefa.

## Review Focus

1. **Fuso:** tarefa às 23:30 de São Paulo (02:30 UTC do dia seguinte) aparece no dia local, não no dia UTC → teste em Task 10.
2. **Código concorrente:** duas criações simultâneas no mesmo setor não geram `ACT-n` repetido → teste em Task 7.
3. **Reenvio da fila offline:** mesma `Idempotency-Key` com o mesmo corpo devolve a resposta original sem duplicar; com corpo diferente, 422 → teste em Task 14.
4. **Árvore funda:** 60 níveis — mover para dentro de um descendente é rejeitado e o período derivado é calculado sem erro → teste em Task 7 e Task 8.
5. **Setor arquivado:** suas tarefas somem de Hoje/calendário/Em aberto e criar tarefa nele falha → testes em Task 7 e Task 10.

---

## Estrutura de arquivos

```
.gitignore
servidor/
  go.mod                         module github.com/turos22/Dion/servidor
  cmd/dion/main.go               subcomandos: servir, migrar, conta criar
  internal/
    config/config.go             leitura de variáveis de ambiente
    banco/banco.go               Abrir, Migrar
    banco/migracoes/*.sql        goose, embutidas
    testebanco/testebanco.go     banco descartável por teste
    datas/data.go                Data civil (sem hora) e HoraDoDia
    tarefas/periodo.go           regras puras de período
    tarefas/recorrencia.go       regra e expansão de ocorrências (pura)
    tarefas/progresso.go         cálculo de progresso (puro)
    tarefas/tipos.go             Tarefa, EntradaTarefa, erros
    tarefas/repositorio.go       SQL
    tarefas/servico.go           casos de uso
    cadastros/{setores,categorias,origens}.go
    calendario/regras.go         AparecemNoDia (pura)
    calendario/consulta.go       Dia, Mes, Hoje, EmAberto
    contas/senha.go              Argon2id
    contas/sessoes.go            tokens opacos
    contas/servico.go            conta, login, senha, Google, preferências
    contas/google.go             VerificadorIDToken
    limite/limite.go             limitador de tentativas
    email/email.go               Remetente, SMTP, Falso
    http/                        gerado + handlers + middleware
scripts/banco-teste.sh
api/openapi.yaml
api/oapi-codegen.yaml
```

---

### Task 1: Esqueleto, banco e migrações

**Files:**
- Create: `.gitignore`, `servidor/go.mod`, `servidor/internal/banco/banco.go`, `servidor/internal/banco/migracoes/00001_inicio.sql`, `servidor/internal/testebanco/testebanco.go`, `scripts/banco-teste.sh`
- Test: `servidor/internal/banco/banco_test.go`

**Interfaces:**
- Produces:
  - `banco.Abrir(ctx context.Context, url string) (*pgxpool.Pool, error)`
  - `banco.Migrar(ctx context.Context, url string) error` — goose `NewProvider(goose.DialectPostgres, db, fsys)` com `embed.FS` + `fs.Sub(..., "migracoes")`, `db` via `sql.Open("pgx", url)`.
  - `testebanco.Novo(t *testing.T) *pgxpool.Pool` — lê `DION_TESTE_BANCO_URL` (URL de admin); `t.Fatal("rode scripts/banco-teste.sh e exporte DION_TESTE_BANCO_URL")` se ausente; cria banco `dion_t_<8 hex aleatórios>`, migra, registra `t.Cleanup` que fecha o pool e faz `DROP DATABASE ... WITH (FORCE)`.
  - `testebanco.URL(t *testing.T) string` — URL do banco criado (para testes que precisam da string).

- [ ] **Step 1:** `scripts/banco-teste.sh` sobe `docker.io/library/postgres:17-alpine` em podman com nome `dion-banco-teste`, porta `55432`, usuário/senha `dion`/`dion` (valores só de teste local), reutilizando o contêiner se já existir, e imprime `export DION_TESTE_BANCO_URL=postgres://dion:dion@localhost:55432/postgres?sslmode=disable`. `.gitignore`: binários (`/servidor/dion`), `.env*`, `node_modules/`.
- [ ] **Step 2: Teste falhando** `TestMigrarIdempotente`: `testebanco.Novo(t)`; chama `banco.Migrar` de novo na mesma URL → `err == nil`; consulta `SELECT count(*) FROM goose_db_version WHERE version_id = 1 AND is_applied` → `1`. A migração `00001_inicio.sql` cria `CREATE EXTENSION IF NOT EXISTS pgcrypto` (para `gen_random_uuid()`).
- [ ] **Step 3:** `cd servidor && go test ./internal/banco/...` → FAIL (pacote não existe).
- [ ] **Step 4:** implementar `banco.go` e `testebanco.go`.
- [ ] **Step 5:** `source <(scripts/banco-teste.sh) && cd servidor && go test ./internal/banco/...` → PASS.
- [ ] **Step 6:** `go vet ./... && GOOS=linux GOARCH=arm64 CGO_ENABLED=0 go build ./...` → sem saída de erro.
- [ ] **Step 7:** mostrar `git status` e `git diff --stat`; aguardar Arthur.

---

### Task 2: Datas civis e regras de período (puro)

**Files:**
- Create: `servidor/internal/datas/data.go`, `servidor/internal/tarefas/periodo.go`
- Test: `servidor/internal/datas/data_test.go`, `servidor/internal/tarefas/periodo_test.go`

**Interfaces:**
- Produces:
  - `datas.Data struct{ Ano int; Mes time.Month; Dia int }`; `datas.Analisar(s string) (Data, error)` (formato `2006-01-02`); `(Data) String() string`; `(Data) Somar(dias int) Data`; `(Data) DiaDaSemana() time.Weekday`; `(Data) Antes(o Data) bool`; `(Data) InicioEm(loc *time.Location) time.Time` (00:00 local); `(Data) FimEm(loc) time.Time` (início do dia seguinte − 1ns); `datas.DeInstante(t time.Time, loc) Data`.
  - `datas.HoraDoDia struct{ Hora, Minuto int }`; `datas.AnalisarHora(s string) (HoraDoDia, error)` (`15:04`).
  - `tarefas.Periodo struct{ Inicio, Fim *time.Time }` — `nil` = ausente.
  - `tarefas.ErrPeriodoInvertido` (fim antes do início).
  - `tarefas.ErrForaDoPeriodo struct{ Limite Periodo }` (implementa `error`).
  - `tarefas.ValidarPeriodo(p Periodo) error`
  - `tarefas.PeriodoDerivado(filhos []Periodo) Periodo` — menor `Inicio` e maior `Fim` entre os não-nil.
  - `tarefas.ValidarDentro(p, limite Periodo) error` — cada limite presente de `p` precisa estar em `[limite.Inicio, limite.Fim]`; limites ausentes de `p` não violam.
  - `tarefas.Ajustar(p, limite Periodo) Periodo` — prende cada limite presente dentro de `limite`; se depois disso `Inicio > Fim`, `Inicio = Fim`.

- [ ] **Step 1: Testes falhando** (de tabela):
  - `TestDataSomarViraMesEAno`: `2026-12-31 + 1 = 2027-01-01`; `2028-02-28 + 1 = 2028-02-29`.
  - `TestDataFimEmFuso`: `2026-12-24.FimEm(São Paulo)` em UTC = `2026-12-25T02:59:59.999999999Z`.
  - `TestPeriodoDerivado`: filhos `[10–12]`, `[05–08]`, `[nil–20]` → `[05–20]`; lista vazia → `{nil,nil}`.
  - `TestValidarDentro`: limite `[01–31]`; `[05–10]` ok; `[05–nil]` ok; `[nil–nil]` ok; `[05–02/01]` → `ErrForaDoPeriodo{Limite: [01–31]}` (checar com `errors.As`).
  - `TestAjustar`: limite `[01–20]`; `[15–25]` → `[15–20]`; `[22–25]` → `[20–20]`; `[nil–25]` → `[nil–20]`.
  - `TestValidarPeriodoInvertido`: `[10–05]` → `ErrPeriodoInvertido`.
- [ ] **Step 2:** `go test ./internal/datas/... ./internal/tarefas/...` → FAIL (indefinidos).
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5:** mostrar `git status` e `git diff --stat`; aguardar Arthur.

---

### Task 3: Recorrência (puro)

**Files:**
- Create: `servidor/internal/tarefas/recorrencia.go`
- Test: `servidor/internal/tarefas/recorrencia_test.go`

**Interfaces:**
- Consumes: `datas.Data`, `datas.HoraDoDia` (Task 2).
- Produces:
  - `tarefas.Frequencia string` com `FrequenciaDiaria = "diaria"`, `FrequenciaSemanal = "semanal"`, `FrequenciaMensal = "mensal"`.
  - `tarefas.Regra struct{ Frequencia Frequencia; Intervalo int; DiasSemana []time.Weekday; DiaMes int; Inicio datas.Data; Fim *datas.Data; Hora *datas.HoraDoDia; HoraFim *datas.HoraDoDia }`
  - `(Regra) Validar() error` — `ErrRegraInvalida` (wrapped com o motivo) quando: `Intervalo < 1`; semanal sem dias; `DiaMes` fora de 1–31 em mensal; `Fim` antes de `Inicio`; `HoraFim` sem `Hora` ou antes dela.
  - `(Regra) Ocorrencias(de, ate datas.Data) []datas.Data` — em ordem, só dentro de `[max(de, Inicio), min(ate, Fim)]`.

Regras de expansão (decisões do plano):
- Diária: `Inicio`, `Inicio+Intervalo`, ...
- Semanal: semanas contadas a partir da segunda-feira da semana de `Inicio`; ocorre nos `DiasSemana` das semanas `0, Intervalo, 2·Intervalo...`, nunca antes de `Inicio`.
- Mensal: no `DiaMes` de cada `Intervalo`-ésimo mês a partir do mês de `Inicio`; mês sem esse dia → último dia do mês.

- [ ] **Step 1: Testes falhando:**
  - `TestDiariaIntervalo2`: início `2026-12-01`, intervalo 2, janela `12-01..12-07` → `01,03,05,07`.
  - `TestSemanalSegQuaQuinzenal`: início `2026-12-02` (qua), intervalo 2, dias seg+qua, janela `12-01..12-31` → `02, 14, 16, 28, 30`.
  - `TestMensalDia31`: início `2027-01-31`, mensal, dia 31, janela `2027-01-01..2027-04-30` → `01-31, 02-28, 03-31, 04-30`.
  - `TestRespeitaFim`: diária com fim `12-03`, janela até `12-10` → `01,02,03`.
  - `TestValidarRegra`: cada caso inválido listado acima → `errors.Is(err, ErrRegraInvalida)`.
- [ ] **Step 2:** `go test ./internal/tarefas/ -run 'Diaria|Semanal|Mensal|RespeitaFim|ValidarRegra'` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5:** mostrar `git status` e `git diff --stat`; aguardar Arthur.

---

### Task 4: Progresso (puro)

**Files:**
- Create: `servidor/internal/tarefas/progresso.go`
- Test: `servidor/internal/tarefas/progresso_test.go`

**Interfaces:**
- Produces:
  - `tarefas.Estado string`: `EstadoAberta = "aberta"`, `EstadoConcluida = "concluida"`, `EstadoCancelada = "cancelada"`.
  - `tarefas.NoProgresso struct{ Estado Estado; Metas []bool; Manual *int; Filhos []NoProgresso; Ocorrencias *ContagemOcorrencias }`
  - `tarefas.ContagemOcorrencias struct{ Feitas, Consideradas int }` — consideradas = ocorrências até hoje, exceto as puladas.
  - `tarefas.Progresso(n NoProgresso) int` — 0–100, arredondado **para baixo**.

Regras (spec §6, com as decisões marcadas lá): `Manual` vence tudo; `Concluida` = 100; `Cancelada` = 0; recorrente = `Feitas/Consideradas` (0 se `Consideradas == 0`); senão unidades = metas (1 se feita) + filhos não cancelados (`Progresso(filho)/100`); sem unidades = 0.

- [ ] **Step 1: Testes falhando** `TestProgresso` (tabela):
  - 2 de 4 metas → 50.
  - metas `[true]` + filhos `[concluída, aberta com 1 de 2 metas]` → `(1 + 1 + 0,5)/3` → 83.
  - filho cancelado ignorado: filhos `[concluída, cancelada]` → 100.
  - recorrente 2 feitas de 3 consideradas → 66.
  - `Manual = 30` com todas as metas feitas → 30.
  - concluída sem unidades → 100; aberta sem unidades → 0.
- [ ] **Step 2:** `go test ./internal/tarefas/ -run Progresso` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** mostrar `git status` e `git diff --stat`; aguardar Arthur.

---

### Task 5: Usuários, senha e preferências

**Files:**
- Create: `servidor/internal/banco/migracoes/00002_usuarios.sql`, `servidor/internal/contas/senha.go`, `servidor/internal/contas/preferencias.go`
- Test: `servidor/internal/contas/senha_test.go`, `servidor/internal/contas/preferencias_test.go`

**Interfaces:**
- Produces:
  - Tabela `usuarios(id uuid pk default gen_random_uuid(), nome text not null, email text not null unique (citext ou lower() único), senha_hash text null, google_sub text null unique, fuso text not null default 'America/Sao_Paulo', resumo_ativo bool not null default true, resumo_horario time not null default '07:00', tema text not null default 'sistema' check in ('sistema','claro','escuro'), criado_em timestamptz not null default now())`.
  - `contas.GerarHash(senha string) (string, error)` — Argon2id, `m=65536 KiB, t=3, p=2`, sal 16 bytes, chave 32 bytes, formato PHC `$argon2id$v=19$m=65536,t=3,p=2$<sal b64>$<hash b64>`.
  - `contas.ConferirSenha(hash, senha string) (bool, error)` — comparação em tempo constante; lê os parâmetros do próprio hash.
  - `contas.ValidarSenhaNova(s string) error` — `ErrSenhaFraca` se `len([]rune(s)) < 10`.
  - `contas.Preferencias struct{ Fuso string; ResumoAtivo bool; ResumoHorario datas.HoraDoDia; Tema string }`
  - `contas.ObterPreferencias(ctx, pool, usuarioID uuid.UUID) (Preferencias, error)`; `contas.SalvarPreferencias(ctx, pool, usuarioID, p Preferencias) error` — `ErrPreferenciaInvalida` para fuso que `time.LoadLocation` não conhece ou tema fora da lista.
  - `contas.ErrNaoEncontrado`.

- [ ] **Step 1: Testes falhando:** `TestHashConfere` (hash de `"senha-de-teste-1"` confere; `"outra"` não; dois hashes da mesma senha diferem); `TestSenhaFraca` (`"curta"` → `ErrSenhaFraca`); `TestPreferenciasPadrao` (usuário inserido → `America/Sao_Paulo`, ativo, `07:00`, `sistema`); `TestPreferenciaFusoInvalido` (`"Marte/Olympus"` → `ErrPreferenciaInvalida`).
- [ ] **Step 2:** `go test ./internal/contas/...` → FAIL.
- [ ] **Step 3:** implementar migração, `senha.go`, `preferencias.go`.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** mostrar `git status` e `git diff --stat`; aguardar Arthur.

---

### Task 6: Cadastros — setores, categorias, origens

**Files:**
- Create: `servidor/internal/banco/migracoes/00003_cadastros.sql`, `servidor/internal/cadastros/setores.go`, `categorias.go`, `origens.go`
- Test: `servidor/internal/cadastros/cadastros_test.go`

**Interfaces:**
- Produces:
  - Tabelas `setores(id, usuario_id fk, nome, prefixo, cor null, arquivado bool default false, proximo_numero int not null default 1, criado_em)` com `unique(usuario_id, prefixo)`; `categorias(id, usuario_id, nome, cor null)` e `origens(id, usuario_id, nome)` com `unique(usuario_id, lower(nome))`.
  - `cadastros.Setor struct{ ID uuid.UUID; Nome, Prefixo string; Cor *string; Arquivado bool }`; idem `Categoria{ID, Nome, Cor}`, `Origem{ID, Nome}`.
  - `cadastros.Repositorio` com `NovoRepositorio(pool *pgxpool.Pool) *Repositorio` e métodos, todos com `(ctx, usuarioID uuid.UUID, ...)`:
    `CriarSetor(nome, prefixo string, cor *string) (Setor, error)`, `ListarSetores(incluirArquivados bool) ([]Setor, error)`, `EditarSetor(id, nome, prefixo string, cor *string) (Setor, error)`, `ArquivarSetor(id uuid.UUID, arquivado bool) error`, `ObterSetor(id) (Setor, error)`;
    `CriarCategoria/ListarCategorias/EditarCategoria/ExcluirCategoria`; `CriarOrigem/ListarOrigens/EditarOrigem/ExcluirOrigem`.
  - Prefixo: normalizado para maiúsculas, `^[A-Z]{2,5}$`, senão `ErrPrefixoInvalido`; repetido → `ErrDuplicado`. Excluir categoria remove os vínculos; excluir origem deixa `origem_id` nulo nas tarefas (FK `ON DELETE SET NULL`, criada na Task 7).
  - `cadastros.ErrNaoEncontrado` também quando o id é de outro usuário.

- [ ] **Step 1: Testes falhando:** `TestPrefixoNormalizado` (`"act"` → `"ACT"`); `TestPrefixoInvalido` (`"A"`, `"ACTIVIT"`, `"A1"`); `TestPrefixoDuplicado`; `TestSetorDeOutroUsuario` (usuário B obtém setor de A → `ErrNaoEncontrado`); `TestArquivadoForaDaLista` (`ListarSetores(false)` não traz; `true` traz); `TestOrigemNomeUnicoSemCaixa` (`"Slack"` e `"slack"` → `ErrDuplicado`).
- [ ] **Step 2:** `go test ./internal/cadastros/...` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** mostrar `git status` e `git diff --stat`; aguardar Arthur.

---

### Task 7: Tarefas — árvore, código, herança de setor

**Files:**
- Create: `servidor/internal/banco/migracoes/00004_tarefas.sql`, `servidor/internal/tarefas/tipos.go`, `repositorio.go`, `servico.go`
- Test: `servidor/internal/tarefas/servico_arvore_test.go`

**Interfaces:**
- Consumes: `cadastros.Repositorio.ObterSetor` (Task 6), `Periodo` (Task 2), `Regra` (Task 3), `Estado` (Task 4).
- Produces:
  - Tabelas:
    - `tarefas(id, usuario_id, setor_id fk, pai_id fk null on delete cascade, codigo text not null, nome, descricao, prioridade check in ('baixa','media','alta','urgente') default 'media', origem_id fk null on delete set null, motivo, como, porque, inicio timestamptz null, fim timestamptz null, inicio_dia date null, fim_dia date null, dia_inteiro bool, datas_fixas bool default false, progresso_manual int null check 0..100, lembrete_minutos_antes int null check >= 0, estado default 'aberta', recorrencia jsonb null, criada_em, alterada_em, concluida_em null)`, com `unique(usuario_id, codigo)` e check: `dia_inteiro` usa só as colunas `_dia`, senão só as `timestamptz`.
    - `metas(id, tarefa_id fk cascade, ordem int, texto, feita bool)`.
    - `tarefa_categorias(tarefa_id, categoria_id)` pk composta, cascade nos dois lados.
    - `janelas(id, tarefa_id fk cascade, dias_semana int[], hora_inicio time, hora_fim time)`.
    - `ocorrencias(tarefa_id fk cascade, data date, estado check in ('feita','pulada'), marcada_em, primary key(tarefa_id, data))`.
  - `tarefas.Prioridade string` (`"baixa"|"media"|"alta"|"urgente"`).
  - `tarefas.Janela struct{ DiasSemana []time.Weekday; Inicio, Fim datas.HoraDoDia }`
  - `tarefas.EntradaTarefa struct{ SetorID *uuid.UUID; PaiID *uuid.UUID; Nome, Descricao string; Prioridade Prioridade; OrigemID *uuid.UUID; CategoriaIDs []uuid.UUID; Motivo, Como, Porque string; Inicio, Fim *time.Time; InicioDia, FimDia *datas.Data; DiaInteiro bool; DatasFixas bool; Janelas []Janela; Recorrencia *Regra; Metas []Meta; ProgressoManual *int; LembreteMinutosAntes *int }` — lembrete por tarefa (spec §10); na fase 1, só o app usa (notificação local no Android)
  - `tarefas.Meta struct{ ID uuid.UUID; Texto string; Feita bool }`
  - `tarefas.Tarefa` = os campos acima + `ID uuid.UUID; Codigo string; SetorID uuid.UUID; Estado Estado; PeriodoEfetivo Periodo` (próprio se folha ou fixo, derivado se pai não fixo) `; Progresso int; TemFilhos bool; CriadaEm, AlteradaEm time.Time; ConcluidaEm *time.Time`.
  - `tarefas.NoArvore struct{ Tarefa; Filhos []NoArvore }`
  - `tarefas.Servico`: `NovoServico(pool *pgxpool.Pool, setores *cadastros.Repositorio, agora func() time.Time) *Servico`.
    - `Criar(ctx, usuarioID uuid.UUID, e EntradaTarefa) (Tarefa, error)`
    - `Obter(ctx, usuarioID, id uuid.UUID) (Tarefa, error)`
    - `Arvore(ctx, usuarioID, setorID uuid.UUID) ([]NoArvore, error)` — raízes do setor, filhos ordenados por `criada_em`.
    - `Mover(ctx, usuarioID, id uuid.UUID, novoPaiID *uuid.UUID, novoSetorID *uuid.UUID) (Tarefa, error)` — exatamente um dos dois.
    - `Excluir(ctx, usuarioID, id uuid.UUID) error` — exclui a subárvore.
  - Erros: `ErrNaoEncontrado`, `ErrCiclo`, `ErrSetorObrigatorio` (raiz sem setor), `ErrSetorArquivado`, `ErrSetorDivergente` (filho com `SetorID` diferente do pai), `ErrRecorrenteSemFilhos`, `ErrValidacao` (wrapped: nome vazio, prioridade inválida etc.).

Regras: código = `<prefixo>-<n>`, com `n` tirado de `UPDATE setores SET proximo_numero = proximo_numero + 1 ... RETURNING proximo_numero - 1` na mesma transação; o código nunca muda. Filho sem `SetorID` herda o do pai. Mover para outro pai atualiza `setor_id` da subárvore inteira. Ciclo é detectado com CTE recursiva sobre os ancestrais do novo pai. Pai recorrente não aceita filho, e tarefa com filhos não aceita recorrência.

- [ ] **Step 1: Testes falhando:**
  - `TestCodigoSequencialPorSetor`: duas em `ACT` → `ACT-1`, `ACT-2`; uma em `FAC` → `FAC-1`.
  - `TestCodigoConcorrente`: 20 goroutines criando no mesmo setor → 20 códigos distintos, de `ACT-1` a `ACT-20`.
  - `TestFilhoHerdaSetor` e `TestFilhoSetorDivergente`.
  - `TestRaizSemSetor` → `ErrSetorObrigatorio`.
  - `TestSetorArquivadoRecusaTarefa` → `ErrSetorArquivado`.
  - `TestMoverParaDescendenteEhCiclo`: cadeia de 60 níveis; mover a raiz para a folha → `ErrCiclo`.
  - `TestMoverTrocaSetorDaSubarvore`: raiz com 2 níveis movida para setor `FAC` → todos `setor_id = FAC`; os códigos continuam `ACT-*`.
  - `TestRecorrenteSemFilhos`.
  - `TestExcluirSubarvore`: excluir o pai remove os netos.
  - `TestTarefaDeOutroUsuario` → `ErrNaoEncontrado`.
- [ ] **Step 2:** `go test ./internal/tarefas/ -run 'Codigo|Herda|Divergente|SemSetor|Arquivado|Ciclo|Mover|Recorrente|Excluir|OutroUsuario'` → FAIL.
- [ ] **Step 3:** implementar migração, tipos, repositório e serviço.
- [ ] **Step 4:** → PASS. Rodar também com `-race`.
- [ ] **Step 5:** mostrar `git status` e `git diff --stat`; aguardar Arthur.

---

### Task 8: Tarefas — regras de período na árvore

**Files:**
- Modify: `servidor/internal/tarefas/servico.go`, `repositorio.go`, `tipos.go`
- Test: `servidor/internal/tarefas/servico_periodo_test.go`

**Interfaces:**
- Consumes: `ValidarDentro`, `Ajustar`, `PeriodoDerivado` (Task 2); `Servico` (Task 7).
- Produces:
  - `tarefas.EdicaoTarefa` = `EntradaTarefa` sem `SetorID`/`PaiID` (mover é na Task 7), com todos os campos como ponteiro: `nil` = não altera. Metas e janelas, quando presentes, substituem a lista inteira.
  - `(*Servico) Editar(ctx, usuarioID, id uuid.UUID, e EdicaoTarefa, confirmar bool) (Tarefa, error)`
  - `tarefas.ErrConflitoPeriodo struct{ Afetadas []Ajuste }`; `tarefas.Ajuste struct{ TarefaID uuid.UUID; Codigo, Nome string; Atual, Ajustado Periodo }`.

Regras:
- O limite de uma tarefa é o período do **ancestral fixo mais próximo**. Criar, editar e mover validam contra ele (`ErrForaDoPeriodo`). Uma recorrente sob ancestral fixo precisa de `Fim`, e `[Inicio, Fim]` entra na validação.
- Período efetivo de pai não fixo = `PeriodoDerivado` dos períodos efetivos dos filhos. Recorrente sem `Fim` contribui só com o `Inicio`. Calculado na leitura, numa consulta só da subárvore (CTE recursiva).
- Encolher um pai fixo de modo que algum descendente fique fora:
  - com `confirmar=false`, devolve `ErrConflitoPeriodo` sem gravar nada;
  - com `confirmar=true`, grava o pai e aplica `Ajustar` a cada descendente afetado (na regra da recorrente, ajusta `Inicio`/`Fim`), tudo numa transação.
- Para dia inteiro, a comparação usa `InicioEm`/`FimEm` no fuso do usuário.

- [ ] **Step 1: Testes falhando:**
  - `TestFilhoForaDoPaiFixo`: pai fixo `[01–31/12]`, filho `[05/12–05/01]` → `ErrForaDoPeriodo`.
  - `TestNetoValidaContraAvoFixo`: avô fixo, pai não fixo, neto fora do avô → `ErrForaDoPeriodo`.
  - `TestPeriodoDerivadoNaLeitura`: filhos `[10–12]` e `[05–08]` → `PeriodoEfetivo` do pai = `[05–12]`. Editar um filho para `[01–02]` → o pai passa a `[01–12]`.
  - `TestEncolherSemConfirmar`: pai fixo `[01–31]`, filho `[20–25]`; editar o pai para `[01–15]` → `ErrConflitoPeriodo` com 1 afetada, `Ajustado = [15–15]`; o pai continua `[01–31]` no banco.
  - `TestEncolherConfirmado`: mesmo cenário com `confirmar=true` → pai `[01–15]`, filho `[15–15]`.
  - `TestRecorrenteSemFimSobPaiFixo` → `ErrForaDoPeriodo`.
  - `TestDerivadoArvoreFunda`: 60 níveis, folha com `[10–12]` → o período efetivo da raiz é `[10–12]`.
- [ ] **Step 2:** `go test ./internal/tarefas/ -run 'PaiFixo|AvoFixo|Derivado|Encolher|RecorrenteSemFim'` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS, e a suíte inteira do pacote também.
- [ ] **Step 5:** mostrar `git status` e `git diff --stat`; aguardar Arthur.

---

### Task 9: Tarefas — estado, progresso na leitura, ocorrências

**Files:**
- Modify: `servidor/internal/tarefas/servico.go`, `repositorio.go`
- Test: `servidor/internal/tarefas/servico_estado_test.go`

**Interfaces:**
- Consumes: `Progresso`, `NoProgresso` (Task 4); `Regra.Ocorrencias` (Task 3).
- Produces:
  - `(*Servico) Concluir(ctx, usuarioID, id uuid.UUID, confirmar bool) (Tarefa, error)` — com descendentes abertos e `confirmar=false` → `ErrFilhosAbertos{Quantidade int}`; com `confirmar=true`, conclui a subárvore (as canceladas ficam canceladas).
  - `(*Servico) Cancelar(ctx, usuarioID, id) (Tarefa, error)` — só a própria tarefa.
  - `(*Servico) Reabrir(ctx, usuarioID, id) (Tarefa, error)` — só a própria tarefa; limpa `concluida_em`.
  - `tarefas.EstadoOcorrencia string`: `"feita"`, `"pulada"`, `"pendente"` (`pendente` apaga o registro).
  - `(*Servico) MarcarOcorrencia(ctx, usuarioID, id uuid.UUID, data datas.Data, estado EstadoOcorrencia) error` — `ErrNaoRecorrente`; `ErrOcorrenciaInexistente` se `data` não está em `Regra.Ocorrencias(data, data)`.
  - `Tarefa.Progresso` passa a vir de `Progresso(...)`, montado da subárvore carregada. Para a recorrente, `Consideradas` = ocorrências de `Inicio` até hoje (no fuso do usuário) − puladas.

- [ ] **Step 1: Testes falhando:**
  - `TestConcluirPaiComFilhosAbertos` → `ErrFilhosAbertos{2}`; depois, com confirmar → os 3 concluídos.
  - `TestProgressoDoPaiNaLeitura`: filho A com 1 de 2 metas, filho B concluído → pai 75.
  - `TestCanceladaSaiDoProgresso`.
  - `TestMarcarOcorrencia`: diária iniciada há 3 dias (relógio injetado), marcar 2 como feitas → progresso 50 (2 de 4, contando hoje).
  - `TestOcorrenciaInexistente`: semanal só às segundas, marcar numa terça → `ErrOcorrenciaInexistente`.
  - `TestReabrir`.
- [ ] **Step 2:** `go test ./internal/tarefas/ -run 'Concluir|ProgressoDoPai|Cancelada|Ocorrencia|Reabrir'` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** mostrar `git status` e `git diff --stat`; aguardar Arthur.

---

### Task 10: Calendário — Dia, Mês, Hoje, Em aberto

**Files:**
- Create: `servidor/internal/calendario/regras.go`, `consulta.go`
- Test: `servidor/internal/calendario/regras_test.go`, `consulta_test.go`

**Interfaces:**
- Consumes: `tarefas` (tipos, `Regra`, `Periodo`), `contas.ObterPreferencias` (fuso), `cadastros`.
- Produces:
  - `calendario.Candidata struct{ Tarefa tarefas.Tarefa; Janelas []tarefas.Janela; Ocorrencias map[datas.Data]tarefas.EstadoOcorrencia; Caminho []string; Setor cadastros.Setor }`
  - `calendario.Item struct{ TarefaID uuid.UUID; Codigo, Nome string; Caminho []string; SetorID uuid.UUID; SetorNome string; SetorCor *string; Prioridade tarefas.Prioridade; DiaInteiro bool; Hora, HoraFim *datas.HoraDoDia; DiaDoPrazo bool; Atrasada bool; Ocorrencia *tarefas.EstadoOcorrencia; Progresso int }`
  - `calendario.AparecemNoDia(c Candidata, d datas.Data, loc *time.Location) (Item, bool)` — pura.
  - `calendario.Ordenar(itens []Item)` — dia inteiro primeiro; depois por hora (sem hora por último); depois prioridade decrescente; depois código.
  - `calendario.Consulta`: `NovaConsulta(pool, tarefas *tarefas.Servico, agora func() time.Time) *Consulta`;
    - `Dia(ctx, usuarioID, d datas.Data) ([]Item, error)`
    - `Mes(ctx, usuarioID, ano int, mes time.Month) (map[datas.Data][]Item, error)`
    - `Hoje(ctx, usuarioID) (Hoje, error)`, com `Hoje struct{ Data datas.Data; Atrasadas, DoDia []Item }`
    - `EmAberto(ctx, usuarioID) ([]Item, error)`

Regras de `AparecemNoDia` (spec §7). Só entram folhas abertas de setor não arquivado; o filtro é feito na consulta, antes. `di` e `df` são as datas locais de início e fim:
- **Recorrente:** `d` está em `Ocorrencias(d, d)`. `Ocorrencia` = estado marcado, ou `pendente`. Hora vem da regra.
- **Período completo:** `di ≤ d ≤ df`; com janelas, `d.DiaDaSemana()` precisa estar em alguma janela (Hora/HoraFim vêm dela). `DiaDoPrazo = d == df`.
- **Só fim:** `data local de criada_em ≤ d ≤ df`; `DiaDoPrazo = d == df`.
- **Só início:** `d ≥ di`.
- **Sem data:** nunca (vai para `EmAberto`).
- **Hoje:** `Atrasadas` = folhas abertas, não recorrentes, com `fim < agora`, ordenadas pelo fim mais antigo. `DoDia` = `Dia(hoje)` sem as que já estão em `Atrasadas`.
- **EmAberto:** folhas abertas, sem nenhuma data e não recorrentes, de setor não arquivado, ordenadas por `criada_em` decrescente.

- [ ] **Step 1: Testes falhando** (regras puras):
  - `TestFusoSaoPaulo`: início `2026-12-24T02:30Z` (23:30 do dia 23 em SP) → aparece em `2026-12-23` e não em `2026-12-24`.
  - `TestPeriodoComJanela`: `[01–31/12]` com janela seg/qua `19:00–21:00` → aparece em `2026-12-07` (seg) com `Hora 19:00`; não aparece em `2026-12-08`.
  - `TestSoPrazo`: criada `12-20`, fim `12-24` → aparece de `20` a `24`, `DiaDoPrazo` só no `24`; não aparece em `19` nem em `25`.
  - `TestSoInicio`: aparece de `di` em diante.
  - `TestRecorrenteComMarcacao`: marcada como feita em `12-07` → `Ocorrencia = feita`.
  - `TestOrdenar`: dia inteiro, `08:00 baixa`, `08:00 urgente`, sem hora → nesta ordem: dia inteiro, `08:00 urgente`, `08:00 baixa`, sem hora.
- [ ] **Step 2: Testes falhando** (consulta com banco):
  - `TestHojeAtrasadaNoTopo`: tarefa com fim ontem → em `Atrasadas`, ausente de `DoDia`.
  - `TestPaiNaoApareceSoFolhas`: pai com 2 filhos datados → só os filhos, com `Caminho = ["Pai"]`.
  - `TestSetorArquivadoSome`: arquivar o setor → `Dia`, `Hoje` e `EmAberto` vazios.
  - `TestEmAberto`: folha sem data aparece; com data, não.
  - `TestMesAgrupaPorDia`: tarefa de `[30/11–02/12]` → em `Mes(2026, 12)`, nos dias 1 e 2.
- [ ] **Step 3:** `go test ./internal/calendario/...` → FAIL.
- [ ] **Step 4:** implementar.
- [ ] **Step 5:** → PASS.
- [ ] **Step 6:** mostrar `git status` e `git diff --stat`; aguardar Arthur.

---

### Task 11: Sessões, login, senha e e-mail

**Files:**
- Create: `servidor/internal/banco/migracoes/00005_sessoes.sql`, `servidor/internal/contas/sessoes.go`, `servidor/internal/contas/servico.go`, `servidor/internal/limite/limite.go`, `servidor/internal/email/email.go`
- Test: `servidor/internal/contas/servico_test.go`, `servidor/internal/limite/limite_test.go`

**Interfaces:**
- Consumes: `GerarHash`, `ConferirSenha`, `ValidarSenhaNova` (Task 5).
- Produces:
  - Tabelas:
    - `sessoes(id, usuario_id, familia uuid, acesso_hash bytea unique, acesso_expira, renovacao_hash bytea unique, renovacao_expira, substituida_em null, revogada_em null, criada_em)`.
    - `tokens_senha(hash bytea pk, usuario_id, finalidade check in ('definir','redefinir'), expira, usado_em null)`.
  - Tokens: 32 bytes aleatórios em base64url, guardados como SHA-256. Acesso vale 15 min, renovação 30 dias.
  - `email.Mensagem struct{ Para, Assunto, Corpo string }`
  - `email.Remetente interface{ Enviar(ctx context.Context, m Mensagem) error }`
  - `email.NovoSMTP(host string, porta int, usuario, senha, de string) Remetente` (STARTTLS, `net/smtp`)
  - `email.Falso struct{ Enviadas []Mensagem }` (com mutex)
  - `limite.Limitador`: `limite.Novo(max int, janela time.Duration, agora func() time.Time) *Limitador`; `(l *Limitador) Permitir(chave string) bool`.
  - `contas.Sessao struct{ Acesso, Renovacao string; AcessoExpira time.Time }`
  - `contas.Servico`: `NovoServico(pool, remetente email.Remetente, urlPublica string, agora func() time.Time) *Servico` — instancia dois limitadores: por e-mail (5 / 15 min) e por IP (20 / 15 min).
    - `CriarConta(ctx, nome, email string) (uuid.UUID, error)` — usuário sem senha; token `definir` válido por 24 h; envia boas-vindas. `ErrDuplicado` se o e-mail já existe.
    - `Entrar(ctx, email, senha, ip string) (Sessao, error)` — `ErrCredenciais` (mesmo erro para e-mail inexistente, usuário sem senha ou senha errada) ou `ErrLimiteTentativas`.
    - `Renovar(ctx, renovacao string) (Sessao, error)` — rotaciona. Um token de renovação já substituído revoga a família inteira e devolve `ErrSessaoInvalida`.
    - `Sair(ctx, renovacao string) error`
    - `Autenticar(ctx, acesso string) (uuid.UUID, error)` — `ErrSessaoInvalida`.
    - `EsqueciSenha(ctx, email, ip string) error` — sempre `nil` para e-mail desconhecido (não revela quem tem conta); se existir, token `redefinir` válido por 1 h e e-mail. Passa pelo mesmo limitador.
    - `DefinirSenha(ctx, token, nova string) error` — vale para `definir` e `redefinir`; uso único; revoga todas as sessões do usuário. `ErrTokenInvalido`, `ErrSenhaFraca`.
    - `TrocarSenha(ctx, usuarioID uuid.UUID, atual, nova string) error` — `ErrCredenciais`, `ErrSenhaFraca`; revoga as outras sessões.

Textos fixos dos e-mails (`{nome}` e `{link}` substituídos):
- **Boas-vindas.**
  - Assunto: `Bem-vindo ao Dion`
  - Corpo: `Olá, {nome}.\n\nSua conta no Dion foi criada. Defina sua senha por este link, válido por 24 horas:\n{link}\n`
  - Link: `{urlPublica}/definir-senha?token=<token>`
- **Redefinição.**
  - Assunto: `Redefinição de senha do Dion`
  - Corpo: `Olá, {nome}.\n\nRecebemos um pedido para redefinir sua senha. Use este link, válido por 1 hora:\n{link}\n\nSe não foi você, ignore este e-mail.\n`
  - Link: `{urlPublica}/redefinir-senha?token=<token>`

- [ ] **Step 1: Testes falhando:**
  - `TestLimitador`: 5 permitidos, o 6º negado; avançando o relógio 15 min, volta a permitir.
  - `TestCriarContaEnviaBoasVindas`: `email.Falso` recebe 1 mensagem com o assunto exato; o link começa com `{urlPublica}/definir-senha?token=`.
  - `TestDefinirSenhaEEntrar`: token extraído do e-mail falso → `DefinirSenha` → `Entrar` ok; reusar o token → `ErrTokenInvalido`.
  - `TestEntrarErrado`: as três situações devolvem `ErrCredenciais`.
  - `TestLimiteLogin`: 6ª tentativa com senha errada → `ErrLimiteTentativas`.
  - `TestRenovarRotaciona`: a nova renovação funciona; reusar a antiga → `ErrSessaoInvalida` e a nova também deixa de funcionar.
  - `TestAcessoExpira`: relógio +16 min → `Autenticar` devolve `ErrSessaoInvalida`.
  - `TestEsqueciEmailDesconhecido`: `nil` e nenhuma mensagem enviada.
  - `TestTrocarSenhaRevogaOutras`.
- [ ] **Step 2:** `go test ./internal/contas/... ./internal/limite/...` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** mostrar `git status` e `git diff --stat`; aguardar Arthur.

---

### Task 12: Login com Google

**Files:**
- Create: `servidor/internal/contas/google.go`
- Modify: `servidor/internal/contas/servico.go`
- Test: `servidor/internal/contas/google_test.go`

**Interfaces:**
- Produces:
  - `contas.IdentidadeGoogle struct{ Sub, Email string; EmailVerificado bool }`
  - `contas.VerificadorIDToken interface{ Verificar(ctx context.Context, idToken string) (IdentidadeGoogle, error) }`
  - `contas.NovoVerificadorGoogle(ctx context.Context, clientIDs []string) (VerificadorIDToken, error)` — go-oidc com o issuer `https://accounts.google.com`; `audience` precisa ser um dos `clientIDs` (web, Android, desktop). Confirmar a API atual do go-oidc no context7 antes de implementar.
  - `(*Servico) EntrarComGoogle(ctx, v VerificadorIDToken, idToken, ip string) (Sessao, error)`:
    - `google_sub` conhecido → entra;
    - senão, e-mail verificado igual ao de um usuário sem `google_sub` → vincula e entra;
    - senão → `ErrContaInexistente` (o cadastro é fechado, spec §12).
    - Token inválido → `ErrCredenciais`. Passa pelo limitador de IP.

- [ ] **Step 1: Testes falhando** (com verificador falso):
  - `TestGoogleVinculaPorEmail`: usuário `a@x.com` sem sub, identidade `{sub1, a@x.com, true}` → sessão emitida e `google_sub = sub1`.
  - `TestGoogleEmailNaoVerificado` → `ErrContaInexistente`.
  - `TestGoogleSemConta` → `ErrContaInexistente`.
  - `TestGoogleSubConhecido`: mesmo depois de trocar o e-mail da conta, entra.
- [ ] **Step 2:** `go test ./internal/contas/ -run Google` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** mostrar `git status` e `git diff --stat`; aguardar Arthur.

---

### Task 13: Contrato OpenAPI, infraestrutura HTTP e rotas de conta

**Files:**
- Create: `api/openapi.yaml`, `api/oapi-codegen.yaml`, `servidor/internal/http/gerar.go`, `servidor/internal/http/servidor.go`, `servidor/internal/http/erros.go`, `servidor/internal/http/autenticacao.go`, `servidor/internal/http/contas.go`
- Modify: `servidor/go.mod` (diretiva `tool github.com/oapi-codegen/oapi-codegen/v2/cmd/oapi-codegen`)
- Test: `servidor/internal/http/contas_test.go`

**Interfaces:**
- Consumes: `contas.Servico` (Tasks 11–12), `contas.Preferencias` (Task 5).
- Produces:
  - `api/openapi.yaml` (OpenAPI 3.0.3), com prefixo `/api/v1` e esquema de segurança `bearerAuth`. **O contrato inteiro é escrito nesta task** (inclusive as rotas da Task 14), porque é a fonte de verdade dos clientes:

    | Rota | Auth |
    |---|---|
    | `GET /saude` | não |
    | `POST /auth/entrar` `{email, senha}` → `Sessao` | não |
    | `POST /auth/renovar` `{renovacao}` → `Sessao` | não |
    | `POST /auth/sair` `{renovacao}` → 204 | não |
    | `POST /auth/google` `{id_token}` → `Sessao` | não |
    | `POST /auth/senha/esqueci` `{email}` → 204 | não |
    | `POST /auth/senha/definir` `{token, senha}` → 204 | não |
    | `POST /auth/senha/trocar` `{atual, nova}` → 204 | sim |
    | `GET /eu` → `{id, nome, email, tem_senha, google_vinculado}` | sim |
    | `GET /preferencias`, `PUT /preferencias` | sim |
    | `GET /setores?arquivados=bool`, `POST /setores`, `PATCH /setores/{id}`, `POST /setores/{id}/arquivar`, `POST /setores/{id}/desarquivar` | sim |
    | `GET /setores/{id}/arvore` | sim |
    | `GET /categorias`, `POST /categorias`, `PATCH /categorias/{id}`, `DELETE /categorias/{id}`; idem `/origens` | sim |
    | `POST /tarefas` (aceita `Idempotency-Key`), `GET /tarefas/{id}`, `PATCH /tarefas/{id}?confirmar=bool`, `DELETE /tarefas/{id}` | sim |
    | `POST /tarefas/{id}/mover` `{pai_id?, setor_id?}`, `POST /tarefas/{id}/concluir?confirmar=bool`, `POST /tarefas/{id}/cancelar`, `POST /tarefas/{id}/reabrir` | sim |
    | `PUT /tarefas/{id}/ocorrencias/{data}` `{estado}` (aceita `Idempotency-Key`) | sim |
    | `GET /hoje`, `GET /calendario/dia/{data}`, `GET /calendario/mes/{ano}/{mes}`, `GET /em-aberto` | sim |

  - Corpo de erro: `Erro {codigo: string, mensagem: string, detalhes?: object}`.
  - `api/oapi-codegen.yaml`: `package: http`, `generate: {std-http-server: true, strict-server: true, models: true, embedded-spec: true}`, `output: ../servidor/internal/http/api.gen.go`. `gerar.go` contém `//go:generate go tool oapi-codegen -config ../../../api/oapi-codegen.yaml ../../../api/openapi.yaml`.
  - `http.Dependencias struct{ Contas *contas.Servico; Google contas.VerificadorIDToken; Cadastros *cadastros.Repositorio; Tarefas *tarefas.Servico; Calendario *calendario.Consulta; Pool *pgxpool.Pool }`
  - `http.Montar(d Dependencias) http.Handler` — middleware de autenticação (Bearer → `contas.Autenticar` → `usuarioID` no contexto; rotas públicas conforme a tabela), IP do cliente vindo de `X-Forwarded-For` só quando a variável `DION_ATRAS_DE_PROXY=1`, e limite de corpo de 1 MiB.
  - `http.UsuarioDe(ctx) uuid.UUID`
  - Mapa de erros em `erros.go` (códigos estáveis, que os clientes usam):

    | Erro | HTTP | `codigo` |
    |---|---|---|
    | `ErrValidacao`, `ErrSenhaFraca`, `ErrPrefixoInvalido`, `ErrRegraInvalida`, `ErrPeriodoInvertido`, `ErrPreferenciaInvalida` | 400 | `validacao` |
    | `ErrCredenciais`, `ErrSessaoInvalida`, `ErrTokenInvalido` | 401 | `nao_autenticado` |
    | `ErrContaInexistente` | 403 | `conta_inexistente` |
    | `ErrNaoEncontrado` (todos os pacotes) | 404 | `nao_encontrado` |
    | `ErrDuplicado` | 409 | `duplicado` |
    | `ErrConflitoPeriodo` | 409 | `conflito_periodo` (`detalhes.afetadas`) |
    | `ErrFilhosAbertos` | 409 | `filhos_abertos` (`detalhes.quantidade`) |
    | `ErrForaDoPeriodo` | 422 | `fora_do_periodo` (`detalhes.limite`) |
    | `ErrCiclo` | 422 | `ciclo` |
    | `ErrSetorArquivado` | 422 | `setor_arquivado` |
    | `ErrSetorObrigatorio`, `ErrSetorDivergente`, `ErrRecorrenteSemFilhos`, `ErrNaoRecorrente`, `ErrOcorrenciaInexistente` | 422 | `regra_violada` |
    | `ErrLimiteTentativas` | 429 | `limite_tentativas` |
    | mesma `Idempotency-Key` ainda em andamento (reenviar mais tarde) | 409 | `idempotencia_em_andamento` |
    | mesma `Idempotency-Key` com corpo diferente (não reenviar) | 422 | `idempotencia_divergente` |
    | qualquer outro | 500 | `interno` (nunca vaza a mensagem interna; loga com `slog`) |

  - Nesta task: handlers de `/saude`, `/auth/*`, `/eu` e `/preferencias`. As demais rotas devolvem 501 até a Task 14.

- [ ] **Step 1: Testes falhando** (`httptest` + `testebanco` + `email.Falso` + verificador Google falso):
  - `TestSaudeSemAuth` → 200.
  - `TestRotaProtegidaSemToken`: `GET /api/v1/eu` → 401, `codigo = nao_autenticado`.
  - `TestFluxoLogin`: criar conta pelo serviço → definir senha pela rota → `entrar` → `GET /eu` com Bearer → 200, `tem_senha = true`.
  - `TestErroInternoNaoVaza`: um handler que falha com erro genérico → 500 e `mensagem` sem o texto do erro.
  - `TestLimite429`.
  - `TestPreferenciasIdaEVolta`: `PUT` com fuso `America/Manaus`, depois `GET` → `America/Manaus`.
- [ ] **Step 2:** `cd servidor && go generate ./... && go test ./internal/http/...` → FAIL.
- [ ] **Step 3:** escrever o contrato, gerar e implementar.
- [ ] **Step 4:** → PASS. Rodar `go generate ./...` de novo → `git diff --stat servidor/internal/http/api.gen.go` vazio (geração determinística).
- [ ] **Step 5:** mostrar `git status` e `git diff --stat`; aguardar Arthur.

---

### Task 14: Rotas de cadastros, tarefas e calendário, com idempotência

**Files:**
- Create: `servidor/internal/banco/migracoes/00006_idempotencia.sql`, `servidor/internal/http/cadastros.go`, `tarefas.go`, `calendario.go`, `idempotencia.go`
- Test: `servidor/internal/http/tarefas_test.go`, `idempotencia_test.go`

**Interfaces:**
- Consumes: contrato e `Montar` (Task 13); serviços das Tasks 6–10.
- Produces:
  - Tabela `idempotencia(usuario_id, chave text, hash_corpo bytea, status int, resposta jsonb, criada_em, primary key(usuario_id, chave))`.
  - Middleware de idempotência aplicado só a `POST /tarefas` e `PUT /tarefas/{id}/ocorrencias/{data}`:
    - chave nova → executa e grava status + corpo (somente respostas 2xx e 4xx);
    - mesma chave, mesmo SHA-256 do corpo → devolve a resposta gravada sem executar;
    - mesma chave, corpo diferente → 422 `idempotencia_divergente`;
    - chave com mais de 100 caracteres → 400 `validacao`.
  - Handlers de todas as rotas restantes da tabela da Task 13, convertendo entre os modelos gerados e os tipos de domínio.

- [ ] **Step 1: Testes falhando:**
  - `TestCriarTarefaEObter`: `POST /setores` (`ACT`) → `POST /tarefas` → 201 com `codigo = "ACT-1"` → `GET /tarefas/{id}` igual.
  - `TestIdempotenciaRepete`: dois `POST /tarefas` com a mesma chave e o mesmo corpo → mesma resposta, e `GET /setores/{id}/arvore` com 1 tarefa.
  - `TestIdempotenciaDivergente` → 422 `idempotencia_divergente`.
  - `TestConflitoPeriodoHTTP`: cenário de encolher → 409 `conflito_periodo` com `detalhes.afetadas[0].ajustado`; repetir com `?confirmar=true` → 200.
  - `TestHojeHTTP`: tarefa de hoje → `GET /hoje` traz em `do_dia`.
  - `TestOcorrenciaHTTP`: `PUT .../ocorrencias/2026-12-07` `{estado: "feita"}` → 204, e `GET /calendario/dia/2026-12-07` mostra `ocorrencia = feita`.
  - `TestIsolamentoUsuarios`: o usuário B faz `GET /tarefas/{id de A}` → 404.
- [ ] **Step 2:** `go test ./internal/http/...` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS. Depois a suíte toda: `go test -race ./...`.
- [ ] **Step 5:** mostrar `git status` e `git diff --stat`; aguardar Arthur.

---

### Task 15: Binário `dion` — configuração, subcomandos e fumaça ponta a ponta

**Files:**
- Create: `servidor/internal/config/config.go`, `servidor/cmd/dion/main.go`
- Test: `servidor/internal/config/config_test.go`, `servidor/cmd/dion/main_test.go`

**Interfaces:**
- Consumes: tudo o que veio antes.
- Produces:
  - `config.Config struct{ BancoURL, Endereco, URLPublica string; SMTPHost string; SMTPPorta int; SMTPUsuario, SMTPSenha, SMTPDe string; GoogleClientIDs []string; AtrasDeProxy bool }`
  - `config.Carregar(getenv func(string) string) (Config, error)`:

    | Variável | Regra |
    |---|---|
    | `DION_BANCO_URL` | obrigatória |
    | `DION_ENDERECO` | padrão `:8080` |
    | `DION_URL_PUBLICA` | obrigatória, `https://` (aceita `http://localhost`) |
    | `DION_SMTP_HOST`, `DION_SMTP_PORTA` (padrão `587`), `DION_SMTP_USUARIO`, `DION_SMTP_SENHA`, `DION_SMTP_DE` | — |
    | `DION_GOOGLE_CLIENT_IDS` | separados por vírgula; vazio desliga o login Google (`POST /auth/google` → 403 `conta_inexistente`) |
    | `DION_ATRAS_DE_PROXY` | — |

    A mensagem de erro cita o nome da variável e **nunca** o valor.
  - Subcomandos:
    - `dion servir` — migra e serve, com shutdown gracioso em SIGINT/SIGTERM (10 s).
    - `dion migrar`.
    - `dion conta criar --nome "<nome>" --email <email>` — exige SMTP configurado (falha antes de criar a conta, se não estiver) e imprime só `conta criada; e-mail de boas-vindas enviado para <email>`.
  - `func executar(args []string, getenv func(string) string, saida io.Writer) int` em `main.go`, testável.

- [ ] **Step 1: Testes falhando:**
  - `TestConfigObrigatorias`: sem `DION_BANCO_URL` → erro com `"DION_BANCO_URL"`.
  - `TestConfigNaoVazaSegredo`: com `DION_SMTP_SENHA=segredo-de-teste` e URL pública inválida → a mensagem de erro não contém `segredo-de-teste`.
  - `TestConfigGoogleIDs`: `"a, b"` → `["a", "b"]`.
  - `TestContaCriarSemSMTP`: `executar(["conta", "criar", ...])` → código ≠ 0 e nenhuma linha nova em `usuarios`.
  - `TestComandoDesconhecido` → código 2 com uso impresso.
- [ ] **Step 2:** `go test ./internal/config/... ./cmd/...` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5: Fumaça manual:**
  - subir `dion servir` com o banco de teste e `DION_URL_PUBLICA=http://localhost:8080`;
  - rodar `curl -s localhost:8080/api/v1/saude` → `{"status":"ok"}`;
  - mandar SIGINT → o processo sai com código 0 em até 10 s.
- [ ] **Step 6: Verificação final:**
  - `go vet ./...` → sem saída;
  - `go test -race ./...` → todos `ok`;
  - `GOOS=linux GOARCH=arm64 CGO_ENABLED=0 go build -o /tmp/claude-1000/dion-arm64 ./cmd/dion && file /tmp/claude-1000/dion-arm64` → `ARM aarch64`, `statically linked`.
- [ ] **Step 7:** mostrar `git status` e `git diff --stat`; aguardar Arthur.

---

## Próximos planos da fase 1

- **1b — web + desktop:** React, Wails v3, pacote TS com o cliente gerado de `api/openapi.yaml`, cache IndexedDB e fila offline (abordagem C).
- **1c — Android:** Expo, SQLite, fila offline, resumo da manhã agendado localmente, APK.
- **1d — deploy:** VM Oracle arm64, contêiner ao lado de WAHA/n8n sem tocar neles, subdomínio + HTTPS, backup do Postgres.
