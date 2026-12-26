# Dion — melhorias do app (2026-12-26) — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corrigir os bugs e aplicar as melhorias de visual e uso que o Arthur listou para o app Android (React Native Paper, abas flutuantes, Áreas em cartões, formulário único de tarefa) e alinhar o modelo de dados (Área com descrição, prioridade colorida, Início por Área) no servidor, web e desktop.

**Architecture:**
- **Servidor:** ganha `setores.descricao` (migração 00007) e o campo no contrato.
- **Web/desktop:** trocam o texto "Setor" por "Área", mostram e editam a descrição, colorem a prioridade e agrupam o Início por Área.
- **Mobile:** passa a usar `react-native-paper` sobre o tema Bússola, com uma casca nova (abas flutuantes e tela que respeita o teclado) e telas reescritas sobre os hooks de dados que já existem.

**Tech Stack (novo):** `react-native-paper`, `@react-native-community/datetimepicker` (aprovados pelo Arthur em 2026-12-26), `@expo/vector-icons` (já vem com o Expo), `react-native-safe-area-context` se ainda não estiver.

**Spec:** `docs/superpowers/specs/2026-12-26-dion-melhorias-mobile-design.md`, e a spec principal `docs/superpowers/specs/2026-12-24-dion-design.md`.

## Global Constraints

- Português; comentários mínimos; TDD com RED colado.
- Commit por tarefa revisada na branch `feat/melhorias-mobile`, sem pausa. Nunca push nem merge sem pedido. PR separado no fim.
- **Textos de interface:** "Área" no lugar de "Setor" em **todas** as telas (web, desktop, Android). Identificadores, rotas da API, tabelas e tipos continuam com "setor".
- **Cores:**
  - prioridade: `baixa #64748B`, `media #1F4FE0`, `alta #EA580C`, `urgente #DC2626`;
  - seções do Início: atrasadas `#DC2626`, para hoje `#1F4FE0`, em aberto `#64748B`;
  - essas constantes vivem em `@dion/nucleo` (`cores.ts`), usadas por web e mobile.
- **Servidor padrão do app:** `https://dion.arthuroroscodev.online`. A tela de primeira abertura do servidor deixa de existir; a troca fica em Configurações → Servidor.
- **Offline:** continua a abordagem C (sem mudança de regra).
- **Datas:** sempre no fuso das preferências. Formato de exibição e digitação `dd/mm/aaaa`; hora `HH:MM`.
- **Paridade de regras:** nenhum comportamento de dados do web pode mudar além do pedido; o e2e (`scripts/e2e.sh`) continua passando.

## Review Focus

1. **Metas:** adicionar, marcar e remover metas na edição de tarefa gravam no servidor (PATCH com a lista inteira) → teste em Task 4.
2. **Teclado:** campos no fim do formulário ficam visíveis com o teclado aberto (o wrapper de tela usa `KeyboardAvoidingView`/scroll) → teste em Task 3 e verificação visual em Task 7.
3. **Concluir pelo checkbox pede confirmação**, e cancelar não chama a API → teste em Task 4.
4. **Descrição da Área** faz a ida e volta servidor → web → mobile, e uma área antiga sem descrição continua funcionando (campo nulo) → testes em Task 1, 2 e 5.
5. **Atrasada com hora:** uma tarefa com fim hoje às 10:00, consultada às 11:00 no fuso do usuário, aparece em Atrasadas → teste em Task 1.

---

### Task 1: Servidor e contrato — descrição da Área e atrasadas com hora

**Files:** `servidor/internal/banco/migracoes/00007_setor_descricao.sql`, `servidor/internal/cadastros/setores.go`, `servidor/internal/http/cadastros.go`, `api/openapi.yaml`, gerados (`servidor/internal/http/api.gen.go`, `pacotes/api/src/gerado.ts`), testes.

- **Banco:** `ALTER TABLE setores ADD COLUMN descricao text NULL` (com `-- +goose Down` removendo a coluna).
- **Domínio:** `cadastros.Setor.Descricao *string`. `CriarSetor` e `EditarSetor` aceitam a descrição; `Listar` e `Obter` devolvem. Máximo de 280 caracteres, senão `ErrValidacao`.
- **Contrato:** `Setor.descricao` (string, nullable, maxLength 280) no schema e nos corpos de criar e editar. O PATCH parcial segue a regra de presença existente (null limpa, ausente mantém).
- **Atrasadas:** adicionar o teste `TestHojeAtrasadaComHora` (fim hoje 10:00 em SP, relógio 11:00 SP → em `Atrasadas`, fora de `DoDia`). Se falhar, corrigir na consulta do calendário.
- [ ] RED: testes de cadastros (criar e editar com descrição, limite de 280, área sem descrição), teste HTTP de ida e volta e `TestHojeAtrasadaComHora`.
- [ ] Implementar e regenerar (`cd servidor && go generate ./...` e `pnpm --filter @dion/api gerar`, deterministas).
- [ ] `source <(scripts/banco-teste.sh) && cd servidor && go vet ./... && go test -count=1 ./...` → ok; `pnpm -r test` → verde.
- [ ] Commit.

### Task 2: Web/desktop — Área, descrição, prioridade colorida, Início por Área

**Files:** `pacotes/nucleo/src/cores.ts` (constantes de prioridade e seção), `web/src/**` (textos, Setores, Setor, Inicio, Tarefa, LinhaItem, Configuracoes), testes do web, `web/e2e/fluxo.spec.ts` (ajuste de textos).

- **Textos:** trocar todo texto visível de "Setor"/"Setores"/"setor" por "Área"/"Áreas"/"área" (incluindo títulos, abas, mensagens de erro, placeholders e o e2e).
- **Criar e editar Área:** campo **Descrição** (multilinha, opcional, até 280). A lista mostra a descrição embaixo do nome.
- **Prioridade:** etiqueta colorida (pílula com a cor da prioridade) na linha da tarefa e no detalhe.
- **Início:** dentro de "Para hoje" e "Atrasadas", agrupar por Área (cabeçalho com o crachá na cor da área). As seções usam as cores de seção.
- [ ] RED: testes do web para o texto "Áreas" na casca, descrição salva e exibida, pílula de prioridade com a cor certa e agrupamento por área no Início.
- [ ] Implementar; `pnpm --filter web test`, `pnpm --filter web build` e `scripts/e2e.sh` → verdes.
- [ ] Commit.

### Task 3: Mobile — base Paper, abas flutuantes, tela com teclado, servidor fixo

**Files:** `mobile/package.json` (dependências), `mobile/src/tema.ts` (tema Paper `MD3LightTheme`/`MD3DarkTheme` com os tokens Bússola), `mobile/app/_layout.tsx` (`PaperProvider`), `mobile/app/(abas)/_layout.tsx` (abas), `mobile/src/comum/Tela.tsx` (novo), `mobile/src/config.ts`, `mobile/app/servidor.tsx`, `mobile/app/index.tsx`, testes.

- **Dependências:** `react-native-paper`, `@react-native-community/datetimepicker` e `react-native-safe-area-context`, nas versões que o `npx expo install` indicar para o SDK em uso (consultar o context7). `@expo/vector-icons` já vem no Expo.
- **Abas flutuantes:** `tabBar` customizado.
  - Uma pílula arredondada, centralizada e flutuando acima do conteúdo, com sombra e margem do rodapé respeitando a safe area.
  - Só ícones, sem texto; o rótulo fica em `accessibilityLabel`.
  - Ícones (MaterialCommunityIcons): Início `home-variant-outline`, Calendário `calendar-month-outline`, Áreas `view-grid-outline`, Configurações `cog-outline`.
  - A aba ativa leva destaque na cor primária, com um círculo ou fundo suave.
  - O conteúdo das telas ganha `paddingBottom` para não ficar atrás da pílula.
- **`Tela`:** wrapper com `SafeAreaView`, `KeyboardAvoidingView` (`behavior` "height" no Android) e `ScrollView` com `keyboardShouldPersistTaps="handled"`. Todas as telas com formulário passam a usá-lo.
- **Servidor fixo:**
  - `lerUrlServidor()` devolve `https://dion.arthuroroscodev.online` quando não há nada gravado;
  - a rota inicial vai direto para `/entrar`;
  - `servidor.tsx` deixa de ser a primeira tela, mas a rota continua existindo para a Configurações → Servidor da Task 6.
- [ ] RED: sem URL gravada → a primeira tela é `/entrar` e a baseUrl usa o servidor padrão; a barra de abas tem 4 botões acessíveis pelos rótulos Início, Calendário, Áreas e Configurações; `Tela` renderiza com `KeyboardAvoidingView`.
- [ ] Implementar; `pnpm --filter mobile test` e `tsc` → verdes.
- [ ] Commit.

### Task 4: Mobile — Início e formulário único de tarefa

**Files:** `mobile/app/(abas)/inicio.tsx`, `mobile/src/comum/LinhaItem.tsx`, `mobile/src/tarefa/Formulario.tsx` (novo), `mobile/app/tarefa/nova.tsx`, `mobile/app/tarefa/[id].tsx`, `mobile/src/tarefa/*`, testes.

- **Início:**
  - saudação "Bom dia, Arthur" / "Boa tarde" / "Boa noite", pelo horário no fuso das preferências e com o nome vindo de `/eu`, mais uma linha de resumo ("3 para hoje · 1 atrasada");
  - seções coloridas com as cores de seção e itens agrupados por Área (cabeçalho com o crachá na cor da área);
  - **tocar na linha abre `/tarefa/[id]`**;
  - **o checkbox abre a confirmação** ("Concluir CAS-1?"), e cancelar não chama nada.
- **Formulário único (`Formulario.tsx`):** usado por `nova.tsx` (modo criação) e por `[id].tsx` (modo edição), com componentes Paper (`TextInput`, `SegmentedButtons`, `Chip`, `Button`):
  - nome;
  - descrição multilinha (mínimo de 4 linhas);
  - Área;
  - prioridade colorida, com `SegmentedButtons` ou chips nas cores de prioridade;
  - datas pelo seletor nativo ou digitadas `dd/mm/aaaa` com máscara, mais hora `HH:MM`;
  - metas, com adicionar, marcar e remover: o bug atual entra aqui, e as metas vão na lista inteira do PATCH ou da criação;
  - lembrete.

  A seção "Reflexão" (Motivo/Como/Porque) fica recolhida atrás de um botão "Adicionar reflexão" ou "Reflexão". Recorrência, janelas e mover seguem só leitura com "Edite no computador".
- **Detalhe:** barra de ações fixa no rodapé, acima das abas: Concluir (ou Reabrir), Cancelar e Excluir (este com confirmação).
- [ ] RED: tocar na linha navega; checkbox → confirmação → cancelar não chama a API e confirmar chama; adicionar meta e salvar manda `metas` com o item novo; data digitada `12/12/2026` vira o dia certo no fuso; prioridade urgente aparece na cor `#DC2626`; a Reflexão fica escondida até tocar no botão; nova e edição renderizam o mesmo formulário.
- [ ] Implementar; `pnpm --filter mobile test` e `tsc` → verdes.
- [ ] Commit.

### Task 5: Mobile — Áreas em cartões e tarefas-pai com contorno

**Files:** `mobile/app/(abas)/setores.tsx` (título "Áreas"), `mobile/app/setor/[id].tsx`, `mobile/src/dados/setores.ts`, testes.

- **Lista:**
  - grade de 2 colunas de `Card` do Paper com faixa ou crachá na cor da área, nome, descrição (até 3 linhas) e a contagem "N abertas · M atrasadas";
  - um cartão "+ Nova área" abre um formulário com nome, prefixo, cor e **descrição**;
  - os arquivados ficam recolhidos no fim.
- **Detalhe da área:**
  - cabeçalho com nome e descrição;
  - cada tarefa-pai (raiz) é um `Card` com contorno na cor da área;
  - dentro dele, as subtarefas aparecem como tópicos (`•`) indentados por nível, com código, nome e um checkbox de concluir (com confirmação);
  - tocar no nome abre `/tarefa/[id]`;
  - tarefa raiz sem filhos é um cartão simples;
  - ações de editar e arquivar a área (online).
- [ ] RED: a grade mostra a descrição; criar área envia `descricao`; o detalhe renderiza um cartão por raiz, com subtarefas em tópicos dentro do cartão da raiz; tocar no nome navega.
- [ ] Implementar; testes e `tsc` → verdes.
- [ ] Commit.

### Task 6: Mobile — Configurações em telas

**Files:** `mobile/app/(abas)/configuracoes.tsx`, `mobile/app/configuracoes/{senha,preferencias,servidor}.tsx` (novas), testes.

- **Tela principal:** usa `Tela` com espaçamento do topo, cartão de perfil (nome, e-mail) e uma lista (`List.Item` do Paper) com **Trocar senha**, **Preferências** e **Servidor**, cada um abrindo a sua tela; o painel da fila aparece quando houver itens; **Sair** em vermelho (`#DC2626`), com a confirmação atual.
- **Telas:** cada formulário existente (senha, preferências com tema, fuso e resumo, servidor com validação de URL) muda para a sua rota, com as mesmas regras e testes.
- [ ] RED: a tela principal mostra os 3 itens e Sair na cor `#DC2626`; tocar em Preferências navega; trocar o servidor continua deslogando.
- [ ] Implementar; testes e `tsc` → verdes.
- [ ] Commit.

### Task 7: Ícone, APK e verificação visual

**Files:** `scripts/icone.py`, `mobile/assets/*`, `mobile/app.json`.

- **Ícone:** fundo `#1F4FE0`; desenho em traço branco de um caderno (com espiral ou linhas) e uma bússola em diagonal fazendo papel de lápis (corpo da bússola mais a agulha como ponta). Gerado pelo próprio script (stdlib) nas resoluções que o Expo pede, mais o ícone adaptativo.
- **APK:** rodar `timeout 1500 scripts/apk.sh` em primeiro plano e verificar com `apksigner`.
- **Emulador** (receita do `task-10-smoke2`: AVD feito à mão a partir do Medium_Phone, `-gpu guest -wipe-data -no-window`; um `dion servir` local com conta de teste; URL `http://10.0.2.2:8080` informada em Configurações → Servidor, porque o padrão agora é produção):
  - capturas do Início (saudação, cores, agrupamento), da edição com o teclado aberto num campo baixo, das Áreas em cartões e da área aberta, e das Configurações;
  - limpar tudo no fim.
- [ ] `pnpm -r test`, `scripts/e2e.sh` e `go test ./...` → verdes.
- [ ] Commit.
