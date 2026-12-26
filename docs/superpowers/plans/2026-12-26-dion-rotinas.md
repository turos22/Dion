# Dion — Rotinas — plano

Spec: `docs/superpowers/specs/2026-12-26-dion-rotinas-design.md`. Branch `feat/rotinas` (a partir de `feat/foto-area`). TDD, um commit por task.
Verificação antes de cada commit: `go vet ./... && go test ./...` (banco de teste), `pnpm -r exec tsc --noEmit -p tsconfig.json`, `pnpm -r test` (mobile com `npx jest --maxWorkers=1`).

## Task 1 — servidor: tabelas, repositório e sequência
- `servidor/internal/banco/migracoes/00011_rotinas.sql`: `rotinas` e `rotina_marcas` como no design (CHECKs de tamanho, `dias_semana` não vazio com valores 0–6, até 6 horários).
- `servidor/internal/rotinas/`: `Repositorio` com `Listar(ctx, usuario, hoje) ([]Rotina, error)`, `Criar`, `Editar`, `Excluir`, `Marcar(ctx, usuario, id, data)`, `Desmarcar`. Validação (`ErrValidacao`), `ErrNaoEncontrado`. `Sequencia(dias []int, marcas map[datas.Data]bool, hoje datas.Data) int` pura.
- Testes: sequência (hoje sem marca não quebra, dias fora da semana pulados, buraco quebra), validação, isolamento entre usuários, marcar/desmarcar idempotentes, excluir leva as marcas.

## Task 2 — servidor: contrato e endpoints
- `api/openapi.yaml`: `Rotina`, `EntradaRotina`, `EdicaoRotina`; `GET|POST /rotinas`, `PATCH|DELETE /rotinas/{id}`, `PUT|DELETE /rotinas/{id}/marcas/{data}` com `Idempotency-Key`. Regenerar Go e TS.
- `servidor/internal/http/rotinas.go`; `hoje` no fuso do usuário (`contas.Fuso`). `idempotencia.go` passa a cobrir as marcas.
- Testes HTTP: ciclo completo, `feita_hoje`/`prevista_hoje`/`sequencia`, 400 de validação, 404 de outro usuário, reenvio com a mesma chave.

## Task 3 — fila offline
- `pacotes/offline/src/fila.ts`: tipos `marcar_rotina` e `desmarcar_rotina`, `alvo.rotinaId`.
- `pacotes/nucleo/src/sincronizar.ts`: `criarEnviar` manda `PUT|DELETE /rotinas/{id}/marcas/{data}` com a chave.
- Testes em `sincronizar.test.ts`.

## Task 4 — mobile: dados, catálogo e modelos
- `mobile/src/rotinas/catalogo.ts` (≈40 ícones → MaterialCommunityIcons), `modelos.ts` (Saúde, Mente, Vida).
- `mobile/src/dados/rotinas.ts`: `useRotinas()` com cache `rotinas`, `useAcoesRotina()` (criar/editar/excluir online; `alternar(rotina, hoje)` online com queda para a fila, atualização otimista no cache).
- Testes de catálogo/modelos e de `alternar` offline.

## Task 5 — mobile: aba e formulário
- Aba Rotinas (`app/(abas)/rotinas.tsx`, ícone `sprout`) entre Calendário e Áreas; seções Hoje e Outros dias, cartão com ícone, horários, foguinho e círculo de marcar; FAB "Nova rotina".
- `app/rotina/nova.tsx`, `app/rotina/[id].tsx`, `app/rotina/modelos.tsx`, componente `mobile/src/rotinas/FormularioRotina.tsx` (ícone em grade, paleta de Área, nome, frase, dias, horários com o seletor nativo; Ativa e Excluir com confirmação na edição).
- Testes de tela em `mobile/app/__tests__/rotinas.test.tsx`.

## Task 6 — mobile: Início
- Seção recolhida "Rotinas (n)" com as previstas para hoje ainda não feitas; marcar usa `alternar`.
- Teste em `mobile/app/__tests__/`.

## Task 7 — mobile: avisos
- `planejar.ts`: rotinas ativas do cache geram `rotina:<id>:<dia>:<HH:MM>` nos próximos 7 dias, só nos dias previstos; título = nome, corpo = frase. `agendar.ts` reconhece o prefixo; `replanejar.ts` escuta a chave `rotinas`.
- Testes em `planejar.test.ts`/`agendar.test.ts`.
