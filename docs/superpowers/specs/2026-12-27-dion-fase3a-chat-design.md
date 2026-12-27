# Dion — fase 3a: Chat e sugestão na tarefa — design curto

> Aprovado por Arthur em 2026-12-27 ("seguir todas as recomendações"). A fase 3b (MCP, recomendações, resumo da manhã com IA) fica para depois.

**Intenção:** perguntar ao Dion sobre o próprio histórico e pedir ajuda para planejar, sem abrir lista por lista; e ter Motivo/Como/Porque sugeridos.

**Escopo**
- **Servidor (`servidor/internal/ia`):**
  - Interface `Provedor`, no padrão `agente.Provider` do James.
  - Implementação Claude com o SDK oficial Go (`github.com/anthropics/anthropic-sdk-go`), modelo `claude-opus-5-5`, pensamento adaptativo, `output_config.effort` em `low` no Chat e na sugestão (dá para ajustar por variável).
  - `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`) para recusas.
  - Sem `tool_choice` forçado (o Opus 5.5 rejeita); ferramentas com `strict: true`.
  - Streaming.
- **Ferramentas da IA**, executadas no servidor sempre com o `usuario_id` da sessão:
  - `buscar_tarefas(texto?, area?, estado?, de?, ate?)`, que devolve no máximo 50;
  - `listar_areas()`;
  - `contar_concluidas(de, ate, area?)`;
  - `agenda_do_dia(data)`;
  - `listar_rotinas()`;
  - `propor_tarefa(nome, area, data?, hora?, prioridade?, descricao?)`: **não grava nada**. Devolve uma proposta com id, que o cliente mostra como cartão com "Criar" e "Descartar". Só `POST /chat/propostas/{id}/confirmar` cria a tarefa, pelo serviço normal de tarefas.
- **Conversas:**
  - tabelas `chat_conversas` e `chat_mensagens` (com o conteúdo do Claude em JSON, para reenviar o histórico sem alterar) e `chat_propostas`;
  - migração `00012`;
  - "Nova conversa" começa outra; a lista mostra as 20 últimas.
- **API:**
  - `GET /chat/conversas`, `POST /chat/conversas`, `GET /chat/conversas/{id}`;
  - `POST /chat/conversas/{id}/mensagens` com resposta em **SSE** (eventos `texto`, `proposta`, `fim`, `erro`);
  - `POST /chat/propostas/{id}/confirmar` e `POST /chat/propostas/{id}/descartar`;
  - `POST /tarefas/{id}/sugerir-reflexao`, que devolve `{motivo, como, porque}` como rascunho (saída estruturada).
- **Custo:**
  - a tabela `ia_uso` registra os tokens e o custo estimado de cada chamada (preço do Opus 5.5: US$ 4 por milhão de tokens de entrada, US$ 20 de saída, US$ 0,20 de leitura de cache);
  - teto mensal em `DION_IA_TETO_USD` (padrão 10). Passou do teto, a API responde 429 `teto_ia` e o app mostra "Limite mensal da IA atingido";
  - cache de prompt no system e nas ferramentas.
- **Configuração:**
  - `ANTHROPIC_API_KEY` só no `.env` da VM, gravada por Arthur;
  - sem a chave, os endpoints respondem 503 `ia_nao_configurada` e o app esconde o Chat e o "Sugerir".
- **Privacidade:** nada vai para a IA sem uma ação explícita, que é mandar mensagem no Chat ou tocar em "Sugerir".

**Android**
- **Aba Chat:**
  - a barra fica com 6 ícones: Início, Calendário, Chat (`chat-processing`), Rotinas, Áreas e Ajustes;
  - conversa em bolhas, com o texto aparecendo enquanto o servidor transmite;
  - a proposta de tarefa vira um cartão com Criar e Descartar;
  - menu com "Nova conversa" e lista de conversas.
- **Sugerir:** na tarefa, o botão "✨ Sugerir" ao lado de Reflexão preenche Motivo/Como/Porque vazios como rascunho, que você edita e salva normalmente.
- **Offline:** o Chat mostra "Precisa de internet". Nada entra na fila.

**Fora:** MCP, recomendações e resumo com IA (3b); voz (fase 4); web e desktop (etapa MUI); a IA editar, concluir ou excluir tarefas.

**Abordagens**
- *A (escolhida):* um laço de ferramentas próprio no servidor, com SDK oficial, streaming SSE e propostas confirmadas pelo usuário. Controle total de custo, isolamento por usuário e confirmação antes de gravar.
- *B:* Managed Agents. Infraestrutura gerenciada, mas o acesso ao banco passaria por ferramentas personalizadas do mesmo jeito, com mais latência e menos controle de custo.
- *C:* IA rodando no aparelho. Exigiria a chave no app, o que é inaceitável.
