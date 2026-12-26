# Dion — visual do Android inspirado no app de referência — design curto

> Aprovado por Arthur em 2026-12-26. Origem: prints de um app de to-do baixado por ele + ajustes pedidos sobre o APK atual.

**Intenção:** deixar o Android bonito e limpo, o mais próximo possível da referência (cartões brancos em fundo claro, azul vivo, barra inferior com rótulos), sem mudar funcionalidade.

**Escopo (só Android; web/desktop ficam para a etapa MUI)**
- **Tema:** acompanha o celular (claro/escuro), mantendo a preferência "sistema/claro/escuro" existente.
  - Claro: fundo `#F1F4F8`, cartão `#FFFFFF`, texto `#0F172A`, texto secundário `#64748B`, destaque `#1E8CFA`.
  - Escuro: fundo `#0B1220`, cartão `#1A2332`, texto `#E2E8F0`, secundário `#94A3B8`, destaque `#3B9BFF`.
  - Cartões com raio 16, sem contorno, sombra leve no claro.
- **Cabeçalhos:** sai o bloco azul cheio; título grande sobre o fundo (saudação no Início, "Calendário", "Áreas", "Ajustes").
- **Barra inferior:** flutuante (destacada do rodapé, cantos arredondados, sombra), ~90% da largura e centralizada, ícone + rótulo em cada aba (Início, Calendário, Áreas, Ajustes), ativa em azul; o FAB "+" fica acima da barra à direita, sem sobrepor (corrige o bug atual).
- **Início:** seções recolhíveis "Atrasadas (n) ˄" e "Hoje (n) ˄", agrupadas por Área; tarefa = cartão com círculo de concluir, nome, contador de subtarefas `⊑ a/b` quando houver, marcador de prioridade (bandeira na cor da prioridade) à direita, barra lateral na cor da Área. **Sem "Em aberto".**
- **Calendário:** mês no topo, dia selecionado em círculo azul, pontos nos dias com tarefa; lista do dia em cartões como no Início.
- **Áreas:** grade de cartões com a faixa de cor **dentro** da borda arredondada; "+ Nova área" vira FAB "+"; **sem "Em aberto"**.
- **Tarefa:** cartões agrupados — (1) nome + subtarefas + "+ Adicionar subtarefa"; (2) linhas com valor e `›`: Área, Data, Hora & lembrete, Repetir, Prioridade; (3) Descrição e Reflexão. Concluir/Reabrir continuam no rodapé.
- **Códigos (`ACT-4`) somem da exibição** em listas, cartões e diálogos (diálogos usam o nome: "Concluir Teste?"). Continuam no banco/API.

**Fora:** humor/símbolos, estatísticas ("Meus"), hábitos prontos, seção "Sem data" (tarefas sem data ficam só dentro da Área — decisão do Claude, pedido de Arthur por tela limpa).

**Abordagens:** um caminho só — refazer o tema (tokens em `mobile/src/tema.ts`) e os componentes comuns (`LinhaItem`, `Secao`, `BarraAbas`, `Tela`) e então as telas; os testes existentes guiam o comportamento.

**Decisões do Claude:** cores acima; ícones `@expo/vector-icons` (MaterialCommunityIcons); prioridade: bandeira só para alta e urgente, para não poluir.
