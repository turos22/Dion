# Dion — melhorias do app (rodada 2026-12-26) — design curto

> Aprovado por Arthur em 2026-12-26. Origem: lista de melhorias dele depois de usar o APK em produção.

**Intenção:** deixar o app Android agradável e completo para o uso diário (hoje "seco" e com lacunas de edição), e alinhar o modelo de dados em todas as plataformas.

**Escopo**
- **Bugs:** metas não cadastram; tocar na tarefa no Início não abre a edição; concluir pelo checkbox sem confirmação; o teclado cobre o campo em edição; Configurações colada no topo; conferir atrasadas com hora marcada.
- **Android, com React Native Paper:**
  - **Navegação:** barra de abas **flutuante** só com ícones (Início, Calendário, Áreas, Configurações; o Chat entra na fase 3). Servidor fixo `https://dion.arthuroroscodev.online`, com troca só nas Configurações.
  - **Início:** saudação pelo horário ("Bom dia, Arthur" mais um resumo); seções coloridas (Atrasadas vermelho, Para hoje azul, Em aberto cinza); tarefas agrupadas por Área, na cor dela.
  - **Tarefa:** um único formulário para criação e edição; descrição multilinha; data por seletor nativo ou digitada `dd/mm/aaaa`; prioridade colorida; Reflexão recolhida atrás de um botão; Concluir e Reabrir numa barra de ações no rodapé.
  - **Áreas:** grade de cartões (nome e descrição). Dentro da área, cada tarefa-pai é um cartão com contorno e as subtarefas aparecem em tópicos dentro dele.
  - **Configurações:** Trocar senha, Preferências e Servidor abrem telas próprias; Sair em vermelho.
  - **Ícone:** caderno com a bússola como lápis, traço branco sobre fundo azul `#1F4FE0`, gerado em código.
- **Todas as plataformas:**
  - "Setor" vira **"Área"** nos textos; o código e o banco seguem com "setor".
  - Área com **descrição** (servidor, API, web, desktop, Android).
  - Prioridade colorida.
  - Início agrupado por Área.

**Fora:** troca dos componentes do web e do desktop para MUI (etapa seguinte); CRUD offline completo (decidido manter a abordagem C).

**Abordagens:** um caminho só fazia sentido. Os componentes do Android usam React Native Paper, porque o MUI não roda em React Native e o Paper dá a mesma linguagem Material. Ícones do `@expo/vector-icons`, que já vem no Expo. Seletor de data com `@react-native-community/datetimepicker`, dependência aprovada.

**Decisões do Claude**
- A saudação varia só pelo horário, sem frase motivacional.
- Cores de prioridade: baixa `#64748B`, média `#1F4FE0`, alta `#EA580C`, urgente `#DC2626`.
- Cores das seções: atrasadas `#DC2626`, para hoje `#1F4FE0`, em aberto `#64748B`.
- O tema do Paper deriva dos tokens Bússola existentes.
