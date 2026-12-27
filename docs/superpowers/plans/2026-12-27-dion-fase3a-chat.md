# Dion — fase 3a: Chat com IA e sugestão de reflexão — plano

Spec: `docs/superpowers/specs/2026-12-27-dion-fase3a-chat-design.md`. Branch `feat/fase3a-chat`. TDD, um commit por task.
Verificação antes de cada commit: `cd servidor && go vet ./... && go test ./...` (banco de teste via `scripts/banco-teste.sh`),
`pnpm -r exec tsc --noEmit -p tsconfig.json`, `pnpm -r test` (mobile com `npx jest --maxWorkers=2`).
Nenhum teste chama a API real; nenhuma chave no repositório.

## Task 1 — migração 00012 e repositório
- `servidor/internal/banco/migracoes/00012_chat.sql`: `chat_conversas` (id, usuario_id, titulo, criada_em, alterada_em),
  `chat_mensagens` (id bigserial, conversa_id, papel `user|assistant`, `conteudo json` — `json` e não `jsonb`, para
  reenviar os bytes exatos, inclusive thinking blocks), `chat_propostas` (id, usuario_id, conversa_id, dados jsonb,
  estado `pendente|criada|descartada`, tarefa_id), `ia_uso` (usuario_id, operacao, modelo, tokens, custo_usd, em).
- `servidor/internal/ia/repositorio.go`: `Repositorio` com `CriarConversa`, `ListarConversas` (20 últimas),
  `ObterConversa`, `Mensagens`, `AcrescentarMensagem` (só INSERT), `CriarProposta`, `ObterProposta`,
  `MarcarProposta`, `PropostasDaConversa`, `RegistrarUso`, `CustoDoMes`. `ErrNaoEncontrado`.
- Testes: isolamento por usuário (outro usuário recebe `ErrNaoEncontrado`), ordem e bytes preservados do JSON, 20 últimas,
  soma do custo só no mês corrente.

## Task 2 — provedor, fake, custo e teto
- `servidor/internal/ia/provedor.go`: `Provedor` (`Gerar(ctx, Pedido, aoTexto func(string)) (Resposta, error)`),
  `Pedido{Sistema, Mensagens []json.RawMessage, Ferramentas, Formato, MaxTokens}`, `Resposta{Conteudo json.RawMessage, Texto,
  Chamadas, Parada, Uso}`. `Falso` (roteiro de respostas, grava pedidos).
- `servidor/internal/ia/claude.go`: implementação com `anthropic-sdk-go` (Beta Messages, streaming): modelo `claude-opus-5-5`,
  thinking adaptativo (sem `disabled`/`budget_tokens`), `output_config.effort` configurável (padrão `low`),
  `fallbacks: "default"` + beta `server-side-fallback-2026-07-01`, ferramentas `strict: true`, sem `tool_choice`,
  `cache_control` no system (cobre ferramentas + system), `output_config.format` para saída estruturada.
  Recusa (`stop_reason: refusal`) tratada antes de ler o conteúdo: descarta a saída parcial.
- `servidor/internal/ia/custo.go`: `Custo(Uso)` (US$ 4/M entrada, 20/M saída, 0,20/M leitura de cache; escrita de cache
  cobrada como entrada) e `ErrTeto`.
- Testes: `montarParametros` serializado tem os campos certos e nenhum proibido; round-trip do histórico preserva o JSON;
  custo; o Claude real nunca é chamado.

## Task 3 — ferramentas da IA
- `servidor/internal/ia/ferramentas.go`: `buscar_tarefas` (máx. 50), `listar_areas`, `contar_concluidas`, `agenda_do_dia`,
  `listar_rotinas`, `propor_tarefa` (não grava tarefa; cria `chat_propostas` pendente). Esquemas com
  `additionalProperties: false`. Sempre com o `usuario_id` da sessão.
- Testes: cada ferramenta com banco; usuário B não vê nada de A (tarefas, áreas, rotinas, contagem, agenda, área de outro na proposta).

## Task 4 — laço do Chat e SSE
- `servidor/internal/ia/chat.go`: `Chat.Enviar(ctx, usuario, conversa, texto, emitir)`: teto → acrescenta a mensagem →
  laço (máx. 8 voltas): gera com streaming (`texto`), registra uso, guarda o conteúdo do assistente como veio,
  executa as ferramentas, acrescenta os `tool_result`, emite `proposta`; fim com `fim`, falha com `erro`.
- `api/openapi.yaml`: `/chat/conversas`, `/chat/conversas/{id}`, `/chat/conversas/{id}/mensagens` (`text/event-stream`).
  O POST de mensagens é atendido por um handler próprio (com flush) antes do strict handler, dentro da autenticação.
- Testes: laço com o fake (thinking block reenviado igual, histórico só cresce), SSE de ponta a ponta via HTTP, 429 `teto_ia`.

## Task 5 — propostas
- `POST /chat/propostas/{id}/confirmar` cria a tarefa pelo `tarefas.Servico` (data → dia inteiro; data+hora → início no
  fuso do usuário); `POST /chat/propostas/{id}/descartar`. Proposta já resolvida → 409 `proposta_resolvida`.
- Testes HTTP: confirmar cria uma vez, descartar, outro usuário 404.

## Task 6 — sugerir reflexão
- `POST /tarefas/{id}/sugerir-reflexao` → `{motivo, como, porque}` com `output_config.format` (JSON schema); não grava.
- Testes: com o fake, outro usuário 404, teto 429.

## Task 7 — configuração e 503
- `config`: `ANTHROPIC_API_KEY`, `DION_IA_TETO_USD` (padrão 10), `DION_IA_ESFORCO` (padrão `low`, validado).
- Sem chave: endpoints de IA → 503 `ia_nao_configurada`; `GET /ia` → `{disponivel}` para o app esconder o Sugerir.
- Testes de config e do 503.

## Task 8 — Android: aba Chat com streaming
- `mobile/src/chat/sse.ts`: leitor de SSE sobre `expo/fetch` (corpo em stream, já no Expo SDK 58, sem dependência nova).
- `mobile/src/dados/chat.ts`, `mobile/app/(abas)/chat.tsx` (ícone `chat-processing`, entre Calendário e Rotinas), bolhas,
  "Nova conversa", lista de conversas, offline "Precisa de internet", 429 "Limite mensal da IA atingido".
- Testes do parser SSE e da tela.

## Task 9 — Android: cartão de proposta e Sugerir
- Cartão com Criar/Descartar; botão "✨ Sugerir" na Reflexão da tarefa preenche só os campos vazios.
- Testes de tela.

## Task 10 — deploy
- `deploy/.env.exemplo` e `deploy/README.md`: `ANTHROPIC_API_KEY`, `DION_IA_TETO_USD`, `DION_IA_ESFORCO`.
