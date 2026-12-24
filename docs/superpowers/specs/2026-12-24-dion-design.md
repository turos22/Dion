# Dion — design

> Data: 2026-12-24 · Autor: Arthur (com Claude) · Status: rascunho para aprovação
> Nome: **Dion** (sigla em aberto, ex.: *Discipline Is Our North*). Cor base: azul. Identidade visual na fase de telas.

## 1. Intenção

Arthur toca frentes paralelas — faculdade, projetos pessoais, Activit, SYSOP e, em breve, BTG — e precisa de um lugar só para organizar a rotina, separado por frente, nos SOs que usa (Linux e Windows hoje; Android no bolso).

O Dion é um to-do de rotina com três diferenças:

1. **Tarefas em árvore**, sem limite de profundidade, com datas que se propagam entre pai e filhos.
2. **Reflexão obrigatória de propósito**: cada tarefa carrega Motivo, Como e Porque. Não é enfeite — é o que faz pensar se a ação vale a pena. A IA pode sugerir o texto; o usuário confirma ou escreve.
3. **IA proativa** sobre o próprio histórico: responde perguntas sobre o que foi e será feito, sugere o que estudar/revisar, captura pendências de Slack, Gmail e mensagens compartilhadas.

Uso: pessoal, um usuário (Arthur). Não é produto público.

## 2. Objetivos, não-objetivos, anti-objetivos

**Objetivos**
- Rodar em web, desktop (Linux, Windows, macOS) e Android, com o mesmo dado.
- Abrir o celular de manhã e saber o que fazer hoje, em cada frente.
- Consultar e capturar tarefa sem internet.
- Integrar com Google Agenda, Slack, Gmail e com agentes externos via MCP (incluindo o James).

**Não-objetivos (agora)**
- iOS: código RN já compatível, mas build e distribuição ficam para depois (exige Apple Developer, US$ 99/ano).
- Microsserviços.
- Google Tarefas (a Agenda basta).
- Treinar modelo próprio. A IA usa API externa atrás de uma interface trocável; RAG sobre o histórico resolve a consulta.
- Multiusuário colaborativo (compartilhar tarefa com outra pessoa).

**Anti-objetivos** (se acontecer, falhou mesmo funcionando)
- Virar fonte de ruído: mais de uma notificação proativa por dia por padrão; e-mail além do transacional.
- A IA criar ou alterar tarefa sem aprovação do usuário.
- Ler WhatsApp/Viber por biblioteca não oficial (risco de banimento do número).
- Edição offline gerando conflito ou quebrando as regras de data da árvore.

## 3. Restrições

- **Backend:** Go (1.26), monólito modular.
- **Frontend:** React (web). **Desktop:** Wails v3 (estável, Go + React, Linux/Windows/macOS). **Mobile:** React Native com Expo.
- **Servidor:** VM Oracle Cloud, provavelmente Ampere A1 (**ARM64** — confirmar com `uname -m`), ~12 GB RAM (~3,8 GB em uso), ~100 GB disco. Todo artefato e imagem precisa existir para `arm64`. Já tem **Docker** com contêineres de **WAHA** e **n8n** rodando: o Dion entra como novos contêineres sem tocar nos existentes; levantar em modo só leitura o que já ocupa portas 80/443 antes do deploy.
- **Domínio:** Arthur tem domínio próprio; o Dion usa um subdomínio com HTTPS (exigido pelo OAuth do Google).
- **Banco:** PostgreSQL.
- **IA:** API do Claude, atrás de uma interface de provedor (mesmo padrão do `agente.Provider` do James: `internal/agente/` em `meu-app-ts`).
- **Processo:** TDD; commit só com permissão do Arthur; comentários mínimos no código; código e identificadores em português.
- **Google OAuth (verificado em 2026-12-24):**
  - Projeto em *Testing*: autorizações de usuário de teste expiram em **7 dias**, incluindo refresh token. Limite de 100 usuários de teste.
  - Projeto *In production* sem verificação: sem a expiração de 7 dias, com tela de "app não verificado" e limite de 100 usuários. Serve para escopos **sensíveis** (Agenda, `gmail.send`).
  - Escopos **restritos** (`gmail.readonly`) exigem verificação para app em produção. Para uso pessoal, o caminho viável é ficar em Testing e reautorizar semanalmente, ou outro acesso ao e-mail. Decisão adiada para a fase 4.
  - Fontes: [Manage App Audience](https://support.google.com/cloud/answer/15549945), [OAuth production readiness](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview).
  - Consequência: pedir escopos de forma **incremental** — login só com perfil; Agenda quando a integração for ligada; Gmail só na fase 4.

## 4. Abordagens (comportamento sem internet)

| | Abordagem | Troca |
|---|---|---|
| A | Online puro: servidor é a única verdade, cliente só consulta | Mais simples; sem sinal não mostra nem o dia |
| B | Offline completo: SQLite em cada aparelho, sync bidirecional | Funciona sempre; conflito entre aparelhos e regras de data da árvore quebrando após merge — o sync vira a maior peça do projeto |
| **C** | **Online com leitura e captura offline** | Lê tudo que já viu e cria tarefa rápida offline; editar existente exige conexão. Praticamente sem conflito |

**Escolhida: C** (Arthur, 2026-12-24). Motivo: app de rotina — no celular se consulta o dia e anota rápido; edição pesada é no PC. A fila de criação offline é o embrião de um sync caso um dia se queira B.

## 5. Modelo de domínio

Todo registro pertence a um `usuario_id` (isolamento por usuário desde o início, mesmo com um usuário só). IDs internos: UUID. Datas e horas gravadas em UTC; exibidas no fuso do usuário (padrão `America/Sao_Paulo`).

### Usuario
Nome, e-mail, senha (hash Argon2id, opcional se entrou só pelo Google), vínculo Google (opcional), preferências.

### Setor
Frente de vida: Activit, SYSOP, Faculdade, Projetos pessoais, BTG...
- Criável, renomeável, **arquivável** (some das telas, histórico preservado).
- **Prefixo** curto e único por usuário (ex.: `ACT`, `SYS`, `FAC`), usado no código legível da tarefa.
- Cor (opcional).

### Categoria
Etiqueta. Cadastro do usuário. Tarefa ↔ Categoria é N:N.

### Origem
De onde a tarefa veio (Reunião, Slack, E-mail, WhatsApp, Ideia própria...). Cadastro do usuário. Tarefa tem **uma** origem (opcional). A captura automática preenche a origem correspondente.

### Tarefa
| Campo | Regra |
|---|---|
| código | `<prefixo do setor>-<n>`, `n` sequencial por setor, nunca reutilizado. Imutável — se a tarefa mudar de setor, mantém o código antigo (*decisão do Claude*) |
| nome | obrigatório |
| descrição | texto livre |
| setor | obrigatório na raiz; **filho herda o do pai** e não pode divergir. Mover uma raiz de setor move a subárvore |
| pai | opcional; árvore sem limite de profundidade; sem ciclos |
| metas | lista ordenada de itens `{texto, feita}` — o objetivo de cada ação |
| início / fim | data+hora, opcionais (ver §6) |
| datas fixas | booleano: o usuário definiu o período do pai (ver §6) |
| dia inteiro | booleano: início/fim são só datas, sem hora |
| janelas de exibição | opcional: dias da semana + faixa de horário em que a tarefa aparece (ver §7). Não se aplica a tarefa recorrente |
| recorrência | opcional (ver §6.1) |
| prioridade | Baixa, Média, Alta, Urgente (*decisão do Claude*) |
| origem | ref. Origem |
| categorias | N:N |
| motivo, como, porque | texto livre; IA pode sugerir (fase 3), usuário aceita/edita |
| progresso | 0–100, calculado (ver §6); sobrescrita manual opcional |
| estado | Aberta, Concluída, Cancelada (*decisão do Claude*) |
| criada/alterada/concluída em | auditoria; base do histórico para a IA |

**Estado** (*decisão do Claude*): concluir é ação explícita do usuário. Progresso 100% não conclui sozinho; o app sugere concluir. Concluir um pai com filhos abertos pede confirmação e conclui a subárvore. Cancelada sai do cálculo de progresso do pai.

### Ocorrência
Instância de uma tarefa recorrente num dia: data/hora, estado (Pendente, Feita, Pulada), feita em. Gerada sob demanda a partir da regra (não se materializam ocorrências futuras infinitas); só se grava a ocorrência que o usuário marcou (*decisão do Claude*).

### Sugestão (caixa de entrada) — fase 4
Tarefa proposta pela IA a partir de captura: texto original, fonte, tarefa sugerida (campos pré-preenchidos, possível vínculo a tarefa existente), estado (pendente, aceita, descartada).

## 6. Regras de datas e progresso

### Datas
- Tarefa **sem filhos**: início e fim são o que o usuário definir (ambos opcionais; fim ≥ início).
- **Pai com `datas fixas = falso`** (padrão): início = menor início entre os filhos; fim = maior fim entre os filhos. Recalcula sozinho a cada mudança abaixo dele. Filhos sem data não entram.
- **Pai com `datas fixas = verdadeiro`**: o período é do usuário e limita a subárvore.
  - Criar/editar filho com data fora do período: **bloqueado**, com mensagem dizendo o período permitido.
  - Encolher o período do pai: o app lista os descendentes que ficariam de fora e pede confirmação. Confirmando, as datas deles são **ajustadas para dentro** do novo período (*decisão do Claude*); cancelando, nada muda.
- Regras valem no servidor (fonte da verdade). Clientes validam antes para dar resposta rápida, mas o servidor decide.

### 6.1 Recorrência
Decidida por Arthur (2026-12-24): existe na fase 1, com conclusão **por ocorrência**.
- Regra: diária, semanal (dias da semana), mensal (dia do mês), a cada N dias/semanas; horário opcional; início obrigatório; fim opcional (sem fim = rotina contínua).
- Cada ocorrência é marcada Feita ou Pulada individualmente; a tarefa em si continua Aberta até ser concluída ou cancelada.
- Tarefa recorrente **não tem filhos** e não pode ser pai fixo (*decisão do Claude*: evita árvore duplicada por ocorrência). Pode ser filha; para o pai, conta como unidade de progresso = ocorrências feitas ÷ ocorrências passadas não puladas (Concluída = 1).
- Edição da regra vale dali em diante; ocorrências já marcadas ficam como estão.
- Para as regras de data do pai, o período da recorrente é [início, fim]; sem fim, ela não estende o fim calculado do pai.

### Progresso
Unidades de uma tarefa = suas metas + seus filhos diretos não cancelados.
- Meta conta 1 se feita, 0 se não.
- Filho conta a fração do próprio progresso (Concluída = 1) — *decisão do Claude*, para que avanço parcial de um filho apareça no pai. Arthur disse "checklist nos filhos + filhos concluídos"; se preferir que filho só conte quando concluído, troca-se uma linha.
- Sem unidades: 0%, ou 100% se Concluída.
- Sobrescrita manual: vale até o usuário limpar.

## 7. Calendário

Decidido por Arthur (2026-12-24):
- Só **folhas** (tarefas sem filhos) aparecem no calendário e em Hoje, com o caminho do pai ao lado (`ACT › Projeto X › ...`). Pais aparecem na aba Setores.
- Tarefa com período completo aparece **em todos os dias** do período.
- Com **janelas de exibição**, aparece só nos dias da semana e horários definidos dentro do período (ex.: seg/qua 19h–21h).
- **Só prazo** (fim sem início): aparece todo dia até o prazo, com destaque no dia do prazo.
- **Só início** (sem fim): aparece a partir do início, todo dia, até ser concluída (*decisão do Claude*, por simetria).
- **Atrasada** (fim passou, ainda Aberta): aparece no topo de Hoje, destacada em vermelho, até ser concluída ou remarcada. No calendário, fica no dia do prazo.
- **Recorrente**: aparece nos dias das ocorrências, com a marcação Feita/Pulada daquela ocorrência.
- **Dia inteiro**: aparece no topo do dia, sem horário.
- Tarefa **sem data** não vai para o calendário: fica na lista **Em aberto**.
- Ao tocar num dia: tarefas abertas naquele dia, agrupadas por setor, ordenadas por horário e prioridade.

## 8. Telas

Quatro abas fixas em todos os clientes:

```
[ Início ]      recomendações da IA + tarefas de hoje + atalho para Em aberto e Caixa de entrada
[ Calendário ]  mês → dia → tarefas abertas
[ Setores ]     lista de setores → setor → árvore de tarefas, navegando em profundidade
[ Chat ]        conversa com a IA, texto ou voz
```

Mais: detalhe/edição de tarefa, Configurações (perfil, senha, conta Google, setores, categorias, origens, notificações, integrações).

Fase 1 entrega Início (sem recomendações), Calendário e Setores; Chat aparece na fase 3. Layout, tipografia e paleta (base azul) decididos com mockups antes de codar a UI.

**Direção visual — "Bússola"** (decidida por Arthur em 2026-12-24, por mockup):
- Claro, fonte do sistema (`system-ui`), cabeçalho azul-royal `#1F4FE0` com contadores do dia (para hoje, atrasadas, caixa de entrada).
- Cada setor tem uma cor; o código da tarefa (`ACT-42`) aparece como etiqueta nessa cor. Paleta padrão de setor: `#1F4FE0`, `#EA580C`, `#0EA5A4`, `#7C3AED`, depois `#DB2777`, `#65A30D`.
- Início: seção **Atrasadas** separada no topo (bloco vermelho claro, `#DC2626`, com "venceu ontem / há N dias"), depois **Para hoje**.
- Calendário: mês com pontinhos na cor do setor por dia; lista do dia selecionado abaixo.
- Setores: lista com crachá colorido; árvore indentada com barra de progresso.
- Modo escuro derivado da mesma paleta.

## 9. Comportamento offline (abordagem C)

- Cada cliente guarda cópia local do que já carregou: tarefas de hoje, mês corrente do calendário, setores e árvores abertas, cadastros. Mobile: SQLite; web/desktop: IndexedDB (*decisão do Claude*).
- Offline, o usuário **lê** tudo em cache, **cria tarefa rápida** (nome, setor — padrão o último usado —, data opcional; sem pai) e **marca ocorrência** de recorrente como Feita/Pulada. Tudo entra numa fila local e aparece como "pendente de envio".
- O código `<prefixo>-<n>` só é atribuído pelo servidor; até lá a tarefa mostra "pendente".
- Ao reconectar, a fila é enviada em ordem com chave de idempotência (reenvio não duplica). Se o servidor rejeitar (ex.: setor arquivado nesse meio tempo), o item fica na fila com o erro, para o usuário corrigir.
- Editar, mover, concluir ou excluir exige conexão; offline esses controles ficam desabilitados com indicação clara.

## 10. Notificações

- **Resumo da manhã**: uma por dia, horário configurável (padrão 07:00), com as tarefas do dia. No mobile, agendada localmente pelo próprio aparelho a partir do cache, para disparar mesmo sem sinal. Liga/desliga e horário nas Configurações.
- **Lembrete por tarefa** (opcional, configurável por tarefa): destino app, Google ou ambos — "Google" só existe após a fase 2.
- **Caixa de entrada** (fase 4): push quando chegar sugestão, agrupado para não virar ruído.
- Push no Android via FCM (sem custo).

## 11. Integrações e IA (fases 2–4, em alto nível)

- **Google Agenda (fase 2):** tarefas com data/hora viram eventos numa agenda dedicada "Dion" (*decisão do Claude*: evita misturar com a agenda pessoal). Sentido Dion → Google; editar o evento no Google não altera a tarefa na primeira versão.
- **IA de consulta (fase 3):** Chat com acesso por ferramentas (tool use) ao histórico do usuário — buscar tarefas, setores, concluídas por período. Sugestão de Motivo/Como/Porque. Recomendações no Início e no resumo da manhã (revisar matéria antes de prova, próximos passos de projeto).
- **MCP (fase 3):** o servidor Dion expõe um servidor MCP (listar, buscar, criar tarefa, criar sugestão) com autenticação por token pessoal. O James é cliente como qualquer outro agente.
- **Captura (fase 4):**
  - Slack: API oficial, canais escolhidos pelo usuário.
  - Gmail: ver restrição de OAuth em §3; decidir o meio de acesso na spec da fase 4.
  - WhatsApp/Viber: **sem leitura direta oficial** (não há API oficial para conversas pessoais). Entrada por "Compartilhar → Dion" no Android (`expo-share-intent`) e, opcionalmente, número-bot que recebe encaminhamentos. Nota: a VM já roda **WAHA** (API não oficial sobre o WhatsApp Web) e **n8n**. O WAHA permitiria leitura direta, com o risco de banimento do número conectado; decidir na spec da fase 4 (ex.: só com número secundário).
  - Tudo vai para a **Caixa de entrada**; nada vira tarefa sem aprovação.
- **Voz (fase 4):** microfone no Chat usando o reconhecimento de voz nativo do aparelho; Google Assistant (App Actions) no Android para "registrar tarefa". Whisper fica como opção no desktop. Nada de wake word própria no celular.

## 12. Conta e segurança

- Login por e-mail + senha (Argon2id) **ou** Google; as duas formas podem estar ligadas à mesma conta.
- Sessão: access token curto + refresh token rotativo, revogável; no mobile/desktop guardados no armazenamento seguro do SO (*decisão do Claude*).
- Tokens do Google gravados **criptografados** no banco (AES-GCM, chave fora do banco, em variável de ambiente/arquivo de segredo na VM). Nunca em log.
- **Cadastro fechado** (*decisão do Claude*): conta criada por comando no servidor (`dion conta criar ...`), que dispara o e-mail de boas-vindas. Sem endpoint público de cadastro. Login Google só entra em conta já existente com o mesmo e-mail.
- Rate limit no login e na recuperação de senha.
- E-mail transacional apenas: boas-vindas e troca/recuperação de senha. Envio por SMTP configurável (*decisão do Claude*).
- HTTPS obrigatório (o redirect do OAuth do Google exige).
- Nenhum segredo no repositório.

## 13. Arquitetura

Monorepo em `~/SI/Projetos/Dion`:

```
servidor/      Go — API REST, regras de domínio, jobs (sync Google, captura, IA)
  internal/<modulo>/   tarefas, setores, cadastros, contas, calendario, notificacoes,
                       integracoes/google, ia, mcp, captura  (módulos com fronteira explícita)
api/           contrato OpenAPI (fonte da verdade da API)
pacotes/       TS compartilhado: cliente gerado do OpenAPI, tipos, regras de data para validação rápida
web/           React
desktop/       Wails v3 + o mesmo React do web
mobile/        React Native (Expo), Android
infra/         deploy na VM Oracle (arm64)
docs/superpowers/{specs,plans}/
```

- **Monólito modular**: um binário Go; cada módulo expõe uma interface e não acessa tabela de outro módulo direto.
- **Contrato**: OpenAPI escrito primeiro; cliente TS gerado; servidor valida contra ele.
- **Jobs** (sync, captura, resumo, IA) rodam no mesmo binário, em goroutines com agendamento interno, sem fila externa na primeira versão.

## 14. Fases

| Fase | Entrega |
|---|---|
| **1 — Núcleo** | Conta (senha + Google só para login), setores, categorias, origens, tarefas em árvore com todas as regras de §5–§7 (incluindo recorrência), calendário, Em aberto, offline C, resumo da manhã local (só Android), Configurações. Web, desktop (Linux/Windows) e Android (APK instalado direto, sem Play Store). Deploy na VM |
| 2 — Google Agenda | Agenda "Dion", lembrete app/Google/ambos |
| 3 — IA e MCP | Chat, sugestão de Motivo/Como/Porque, recomendações, servidor MCP, James como cliente |
| 4 — Captura e voz | Slack, Gmail, compartilhar do Android, Caixa de entrada com push, voz |

Cada fase tem sua própria spec detalhada e plano antes de código. Esta spec detalha a fase 1 e fixa os contratos que as outras precisam respeitar.

## 15. Testes e verificação

- TDD em tudo. Regras de §6 (datas, progresso, herança de setor, ciclos) com testes de unidade de tabela no Go, cobrindo casos de borda.
- Integração do servidor contra PostgreSQL real em contêiner local.
- Testes de contrato: respostas validadas contra o OpenAPI.
- Clientes: testes de componente; fluxo ponta a ponta no web com navegador real.
- Nada é "pronto" sem a saída da verificação mostrada.

## 16. Deixado para quem constrói

Escolha de bibliotecas (router HTTP, driver Postgres, migrations, gerador OpenAPI, gerenciamento de estado no React), esquema exato das tabelas, layout visual (com aprovação do Arthur via mockup), estratégia de deploy na VM.

## 17. Em aberto

- Confirmar arquitetura da VM (`uname -m`) e qual subdomínio usar.
- Se já existe proxy reverso na VM (nginx/Caddy/Traefik) para WAHA/n8n.
- Sigla final do nome.
- Meio de acesso ao Gmail (fase 4).
