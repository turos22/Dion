# Dion — fase 3b (MCP, recomendações, tokens) — plano

Design: `docs/superpowers/specs/2026-12-27-dion-fase3b-mcp-design.md`. TDD, um commit por task.
Verificação antes de cada commit: `go vet ./... && go test ./...` (banco de teste), `pnpm -r exec tsc --noEmit -p tsconfig.json`, `pnpm -r test`.

## Task 1 — Migração 00013 e tokens pessoais (`internal/tokens`)
- Tabelas `tokens_acesso` (id, usuario_id, nome, hash bytea único, criado_em, ultimo_uso_em, revogado_em),
  `ia_recomendacoes` (id, usuario_id, data, ordem, titulo, motivo, tarefa_id?, dispensada_em?) e
  `ia_recomendacoes_dias` (usuario_id, data) — a reivindicação "gerar uma vez por dia".
- `Repositorio`: `Criar(usuario, nome)` devolve o token `dion_pat_<aleatório>` uma vez e grava só o SHA-256;
  `Listar`, `Revogar` (só do dono), `Autenticar(segredo)` → usuário, atualiza `ultimo_uso_em`; revogado → `ErrInvalido`.
- Testes: criar/autenticar, hash guardado ≠ token, revogado falha, revogar de outro usuário → não encontrado.

## Task 2 — `internal/ia`: validação de tarefa compartilhada
- Extrair de `proporTarefa` a função `(*Ferramentas).DadosDaTarefa(ctx, usuario, entrada)` e mover
  `entradaDaProposta` de `internal/http` para `ia.EntradaDeDados(d, loc)`. `Consultar(ctx, usuario, nome, entrada)`
  executa só as ferramentas de leitura (sem `propor_tarefa`), e `DefinicoesConsulta()` lista-as.
- Testes existentes continuam passando; teste novo de `Consultar` recusando `propor_tarefa`.

## Task 3 — Servidor MCP (`internal/mcp`)
- go-sdk v1.9.1: `mcp.NewServer`, `Server.AddTool` com o JSON Schema das ferramentas do Chat,
  `NewStreamableHTTPHandler`, `auth.RequireBearerToken` com verificador do `tokens.Repositorio`
  (`TokenInfo.UserID` amarra a sessão ao usuário), limite de 60 req/min por token (`internal/limite`, 429).
- Ferramentas: `listar_areas`, `buscar_tarefas`, `agenda_do_dia`, `listar_rotinas`, `criar_tarefa`
  (grava com a origem "MCP", criada se não existir).
- Testes com o cliente do SDK contra `httptest`: listar ferramentas, criar tarefa, token revogado → 401,
  isolamento entre usuários, 429.

## Task 4 — Recomendações do dia (`ia.Recomendador`)
- Laço de ferramentas de consulta + saída estruturada `{recomendacoes:[{titulo, motivo, codigo}]}` (até 3; títulos
  ≤ 80, motivos ≤ 160, cortados se vierem maiores). Custo no `ia_uso` (operação `recomendacoes`).
- Teto ou falha: dia fica sem recomendações (reivindicação já gravada, sem nova tentativa).
- `Hoje(usuario)`: lista; se o dia ainda não foi reivindicado, gera na hora. `Dispensar`. `RodarPendentes` gera para
  quem já passou das 05:00 no seu fuso; `Rodar(ctx, intervalo)` no monólito.
- Testes com `ia.Falso`.

## Task 5 — API (contrato + handlers) e montagem
- `openapi.yaml`: `GET/POST /tokens`, `DELETE /tokens/{id}`, `GET /recomendacoes/hoje`,
  `POST /recomendacoes/{id}/dispensar`; regenerar Go e TS.
- `/mcp` montado em `Montar`, fora de `/api/v1` e do fallback de SPA; `main` liga tokens, MCP e o job.
- Testes HTTP.

## Task 6 — Android
- `src/dados/tokens.ts`, `src/dados/recomendacoes.ts`; tela `app/configuracoes/tokens.tsx`; cartão
  "Sugestões do dia" no Início acima de Atrasadas; resumo da manhã com a primeira sugestão do cache.
- Testes jest.

## Task 7 — Documentação
- `deploy/README.md`: seção "MCP / James".
