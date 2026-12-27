# Dion — fase 3b: MCP, recomendações e resumo da manhã — design curto

> Arthur pediu em 2026-12-27 para seguir as recomendações do Claude. As decisões abaixo são do Claude e Arthur pode corrigir no PR.

**Intenção:** o James, e qualquer agente MCP, consegue consultar e criar tarefas no Dion. O Início e o resumo da manhã trazem sugestões da IA para o dia.

**Escopo**
- **Servidor MCP** (`servidor/internal/mcp`, SDK oficial Go `github.com/modelcontextprotocol/go-sdk`, transporte Streamable HTTP em `POST/GET /mcp`):
  - **Autenticação:** cabeçalho `Authorization: Bearer dion_pat_<aleatório>`.
    - O token pessoal tem nome, `criado_em`, `ultimo_uso_em` e `revogado_em`.
    - O banco guarda só o SHA-256 do token. O token aparece uma única vez, na hora em que é criado.
    - Migração `00013`.
  - **Ferramentas**, sempre com o usuário do token:
    - `listar_areas`;
    - `buscar_tarefas(texto?, area?, estado?, de?, ate?)`;
    - `agenda_do_dia(data)`;
    - `listar_rotinas`;
    - `criar_tarefa(nome, area, data?, hora?, prioridade?, descricao?)`. Grava direto, porque o agente age a pedido do próprio usuário, e registra a origem "MCP".
    - Reaproveitar as consultas das ferramentas do Chat (`internal/ia`), sem duplicar.
  - "Criar sugestão" fica para a fase 4 (Caixa de entrada).
  - Limite de taxa por token (60 requisições por minuto), reaproveitando `internal/limite`.
- **API de tokens (sessão normal):** `GET /tokens`, `POST /tokens` (`{nome}`, devolve o token uma vez) e `DELETE /tokens/{id}` (revoga).
- **Recomendações do dia:**
  - Um job no monólito roda às 05:00 no fuso de cada usuário com IA configurada.
  - Ele chama o Claude (`claude-opus-5-5`, esforço low, mesmas ferramentas de consulta do Chat, saída estruturada) e gera até 3 recomendações curtas (título até 80 caracteres e motivo até 160), por exemplo "Revisar Cálculo — prova na sexta".
  - Guarda em `ia_recomendacoes(usuario_id, data, ordem, titulo, motivo, tarefa_id?, dispensada_em?)`.
  - O custo entra no `ia_uso`. Teto estourado ou falha: o dia fica sem recomendações, sem erro para o usuário.
  - `GET /recomendacoes/hoje` devolve as do dia, e se ainda não existirem e a IA estiver configurada, gera na hora uma vez.
  - `POST /recomendacoes/{id}/dispensar`.
- **Android:**
  - **Início:** cartão "Sugestões do dia" (✨) acima de "Atrasadas", recolhível, com até 3 itens. Tocar abre a tarefa ligada; o "×" dispensa. Sem IA ou sem recomendações, o cartão não aparece.
  - **Resumo da manhã** (notificação local que já existe): o corpo passa a incluir a primeira recomendação do cache, quando houver, por exemplo "3 tarefas hoje · Sugestão: Revisar Cálculo".
  - **Ajustes → Tokens de acesso:** lista os tokens (nome, criado, último uso) com "Revogar" (com confirmação). "Novo token" pede um nome e mostra o token uma vez, com botão Copiar e o aviso "guarde agora, não será mostrado de novo".
- **Documentação:** `deploy/README.md` ganha a seção "MCP / James", com a URL `https://dion.arthuroroscodev.online/mcp`, o cabeçalho e um exemplo de configuração de cliente MCP. O James em si (outro repositório) não é alterado.

**Fora:** Caixa de entrada e "criar sugestão" (fase 4); a IA ou o MCP editarem, concluírem ou excluírem tarefas; web e desktop (etapa MUI).

**Abordagens**
- *A (escolhida):* MCP dentro do monólito, Streamable HTTP e token pessoal. Um binário só, a mesma autorização por usuário e as consultas compartilhadas com o Chat.
- *B:* MCP local via stdio chamando a API REST. Exigiria rodar um processo extra na máquina do cliente e mais um componente para manter.
- *C:* OAuth 2.1 do MCP. É o padrão para clientes públicos, mas é desproporcional para um usuário só. Token pessoal com hash e revogação resolve.
