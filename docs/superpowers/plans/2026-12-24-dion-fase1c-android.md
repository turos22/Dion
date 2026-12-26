# Dion — Fase 1c: Android — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** App Android do Dion (Expo / React Native) com Início, Calendário, Setores, criação rápida, detalhe de tarefa e Configurações na direção Bússola, leitura e captura offline (abordagem C), resumo da manhã e lembretes por notificação local, distribuído como APK assinado gerado localmente.

**Architecture:** Primeiro, os pacotes compartilhados deixam de depender do navegador:
- `pacotes/offline` passa a receber o armazenamento, a fonte de rede e o gerador de id por injeção.
- A lógica pura que hoje está em `web/src` (datas, cores, mensagens de erro, diff de edição, sincronização da fila) vai para `pacotes/nucleo`.

O `web/` continua igual por fora e passa a importar dali. O `mobile/` (Expo) usa os mesmos pacotes com adaptadores nativos (SQLite, NetInfo, SecureStore, expo-crypto), telas em React Native e notificações locais agendadas a partir do cache.

**Tech Stack (novo nesta fase):** Expo SDK estável atual (conferir versão no context7), `expo-router`, `expo-sqlite`, `expo-secure-store`, `expo-notifications`, `expo-crypto`, `@react-native-community/netinfo`; testes `jest-expo` e `@testing-library/react-native`. Já existentes e reaproveitados: `@tanstack/react-query`, `openapi-fetch`, `@dion/api`, `@dion/offline`.

**Spec:** `docs/superpowers/specs/2026-12-24-dion-design.md` (§8 direção Bússola, §9 offline, §10 notificações, §12 conta).

## Global Constraints

- Mesmas regras das fases anteriores:
  - português no código, nos textos e nos commits;
  - comentários mínimos;
  - nenhuma dependência fora do Tech Stack sem aprovação;
  - tipos sempre gerados do `api/openapi.yaml`;
  - TDD;
  - um commit por tarefa revisada na branch `feat/fase1c-android`, sem push nem merge.
- **Decisões de escopo:**
  - Login só por senha no Android (o Google fica para depois, junto com o desktop).
  - O APK é gerado localmente, sem EAS e sem Play Store.
- **Paridade com o web** (spec §9: edição pesada é no PC):
  - O Android cria tarefa rápida, mostra o detalhe, conclui, cancela e reabre, marca metas e ocorrências, e edita nome, descrição, prioridade, Motivo/Como/Porque, datas simples (dia inteiro, ou início/fim com hora) e lembrete.
  - Recorrência, janelas, mover e "datas fixas" do pai: só leitura no Android, com o aviso "Edite no computador".
- Cores Bússola: as mesmas constantes do web (`PALETA` e os tokens), vindas de `pacotes/nucleo`; nunca redefinidas no mobile.
- Datas sempre no fuso das preferências do usuário, nunca no do aparelho.
- **Token:**
  - O token de acesso fica só em memória.
  - O token de renovação fica no `expo-secure-store`.
  - A URL do servidor fica no SQLite (chave `config:url-servidor`). Aceita só `https://`; para desenvolvimento, aceita também `http://localhost`, `http://127.0.0.1` e `http://10.0.2.2` (o host visto pelo emulador).
- **Notificações:**
  - Nenhuma usa alarme exato (sem `SCHEDULE_EXACT_ALARM`).
  - Canal Android `dion-rotina` ("Rotina diária").
  - Pedir a permissão de notificação (Android 13+) só quando o usuário ativar o resumo ou um lembrete.
- O `web/` precisa continuar com todos os testes verdes e com o e2e passando (`scripts/e2e.sh`) depois das tasks 1 e 2.

## Review Focus

1. **Fuso no resumo da manhã:** com o aparelho em UTC e as preferências em `America/Sao_Paulo`, o resumo agendado para 07:00 dispara às 07:00 de São Paulo e lista as tarefas do dia de São Paulo → teste em Task 9.
2. **Reagendamento sem duplicar:** abrir o app 3 vezes seguidas deixa exatamente 7 notificações de resumo agendadas (uma por dia), não 21 → teste em Task 9.
3. **Fila com SQLite:** a mesma suíte de comportamento da `Fila` (ordem, rejeição que não bloqueia, chave estável, concorrência) passa nos adaptadores IndexedDB e SQLite → teste em Task 1/Task 3.
4. **Troca de usuário no aparelho:** a fila e o cache do usuário A são apagados antes de sincronizar quando B entra (`garantirDono` compartilhado) → teste em Task 8.
5. **Web intacto:** depois de extrair `pacotes/nucleo`, `pnpm --filter web test` e `scripts/e2e.sh` continuam verdes → verificação em Task 2.

---

## Pré-requisitos (Arthur instala uma vez)

O executor confere com `command -v` e `echo $ANDROID_HOME`. Sem isso, as Tasks 3–9 rodam só com testes jest; a Task 10 (APK) fica BLOCKED.

- Android SDK com `platform-tools`, `build-tools` e uma `platform` recente, mais `ANDROID_HOME` no ambiente. Pode ser pelo Android Studio (Flatpak `com.google.AndroidStudio`) ou pelo `cmdline-tools`.
- O JDK na versão que a documentação do React Native da versão em uso exigir (normalmente 17). O JDK 25 instalado hoje pode não ser aceito pelo Gradle do Android.
- `adb` (`sudo dnf install android-tools`) para instalar no celular por cabo, opcional.

## Estrutura de arquivos

```
pacotes/offline/src/   armazem.ts (interface), idb.ts (adaptador IndexedDB), cache.ts, fila.ts, rede.ts (interface + RedeNavegador)
pacotes/nucleo/src/    datas.ts, cores.ts, erros.ts (textoDoCodigo), edicao.ts (diff Formulario→EdicaoTarefa), sincronizar.ts (criarEnviar, garantirDono, iniciarSincronizacao), index.ts
mobile/                app.json, package.json, app/ (expo-router: _layout, (abas)/inicio, calendario, setores, configuracoes, tarefa/[id], tarefa/nova, setor/[id], entrar, servidor)
mobile/src/            adaptadores/ (sqlite.ts, rede.ts, sessao.ts, id.ts), contexto.tsx, tema.ts, comum/ (Codigo, BarraProgresso, Secao, LinhaItem, Confirmacao, AvisoOffline, PainelFila), notificacoes/ (planejar.ts, agendar.ts)
scripts/apk.sh
```

---

### Task 1: `pacotes/offline` sem dependência de navegador

**Files:**
- Create: `pacotes/offline/src/armazem.ts`, `pacotes/offline/src/idb.ts`, `pacotes/offline/src/contrato.ts` (suíte de comportamento reutilizável)
- Modify: `pacotes/offline/src/{cache.ts,fila.ts,rede.ts,index.ts}`, chamadores em `web/src`
- Test: `pacotes/offline/src/*.test.ts`

**Interfaces:**
- Produces:
  - `interface Armazem { ler<T>(loja: "cache"|"fila", chave: IDBValidKey|string|number): Promise<T|undefined>; gravar(loja, chave, valor): Promise<void>; apagar(loja, chave): Promise<void>; listar<T>(loja): Promise<{chave, valor: T}[]>; limpar(loja): Promise<void>; proximoId(loja: "fila"): Promise<number> }`, onde `proximoId` é um autoincremento monotônico.
  - `abrirArmazemIdb(nome = "dion"): Promise<Armazem>` em `idb.ts`, a implementação atual movida para cá.
  - `new Cache(armazem: Armazem)` e `new Fila(armazem: Armazem, enviar, gerarId: () => string)`, com o mesmo comportamento atual (época, dono, reentrada, chave opcional em `adicionar`).
  - `interface FonteRede { online(): boolean; aoMudar(fn: (online: boolean) => void): () => void }`; a classe atual vira `RedeNavegador implements FonteRede`.
  - `contrato.ts`: `export function testarArmazem(nome: string, criar: () => Promise<Armazem>)` registra, com `describe`/`it` do vitest, os testes de Cache e Fila que existem hoje, para qualquer adaptador. Os testes atuais passam a chamar `testarArmazem("idb", ...)`.
  - O `index.ts` exporta tudo isso. `abrirBanco` some, e os chamadores do web migram para `abrirArmazemIdb`.

- [ ] **Step 1:** mover os testes atuais para `testarArmazem` e rodá-los contra o adaptador idb → os mesmos 17 verdes (garante que a refatoração não mudou comportamento).
- [ ] **Step 2: Teste falhando:** `ArmazemEmMemoria` (um adaptador de teste em `contrato.test.ts`, feito com `Map`) também passa a suíte toda. O RED vem das interfaces que ainda não existem.
- [ ] **Step 3:** implementar a refatoração e atualizar `web/src` (contexto, main, testes) para as novas assinaturas.
- [ ] **Step 4:** `pnpm -r test` → tudo verde; `pnpm --filter web build` ok.
- [ ] **Step 5:** commit.

---

### Task 2: `pacotes/nucleo` — lógica pura compartilhada

**Files:**
- Create: `pacotes/nucleo/{package.json,tsconfig.json,src/*.ts,src/*.test.ts}`
- Modify: `web/src/datas.ts`, `web/src/tema/cores.ts`, `web/src/dados/tarefas.ts` (`textoDoCodigo`), `web/src/tarefa/formulario.ts` (diff), `web/src/offline/sincronizar.ts`. Esses arquivos viram reexportações finas ou são removidos, e os imports passam a vir de `@dion/nucleo`.

**Interfaces:**
- Produces (`@dion/nucleo`), sem nenhum import de React, DOM ou `window`:
  - `datas`: `diaNoFuso`, `diasEntre`, `hojeNoFuso`, `diasDoMes`, `diasDesde`, `formatarDiaLongo`, `instanteNoFuso`, `localNoFuso`, com as mesmas assinaturas de hoje.
  - `cores`: `PALETA`, `corDoSetor`, `indicePorCriacao(setores)`.
  - `erros`: `textoDoCodigo(codigo, detalhes?)`, os textos pt-BR atuais.
  - `edicao`: `type Formulario`, `diferenca(original, atual): EdicaoTarefa`.
  - `sincronizar`:
    - `criarEnviar(cliente)`;
    - `garantirDono(cliente, cache, fila)`;
    - `iniciarSincronizacao({ fila, rede: FonteRede, aoEnviar, intervaloMs })`, que devolve `{ parar, agora, emCurso }`, sem React;
    - a invalidação do React Query vem por callback `aoEnviar`.
  - Testes: mover os testes puros que já existem (`datas.test.ts`, `sincronizar.test.ts`, os de cores e os do diff) para cá.

- [ ] **Step 1:** mover os testes para `pacotes/nucleo` → rodar → FAIL (módulo inexistente).
- [ ] **Step 2:** mover o código e ajustar os imports no web.
- [ ] **Step 3:** `pnpm -r test` → tudo verde; `pnpm --filter web build` ok; `scripts/e2e.sh` → 1 passed.
- [ ] **Step 4:** commit.

---

### Task 3: `mobile/` — esqueleto Expo, adaptadores nativos, tema, servidor e login

**Files:**
- Create: `mobile/` (Expo com `expo-router`, TypeScript), `mobile/src/adaptadores/{sqlite.ts,rede.ts,sessao.ts,id.ts}`, `mobile/src/tema.ts`, `mobile/src/contexto.tsx`, `mobile/src/comum/*`, `mobile/app/{_layout.tsx,servidor.tsx,entrar.tsx,(abas)/_layout.tsx}`, `pnpm-workspace.yaml` (incluir `mobile`)
- Test: `mobile/src/adaptadores/sqlite.test.ts`, `mobile/app/__tests__/entrar.test.tsx`, `servidor.test.tsx`

**Interfaces:**
- Consumes: `@dion/api` (`Sessao`, `criarCliente`), `@dion/offline` (`Armazem`, `Cache`, `Fila`, `FonteRede`, `testarArmazem`), `@dion/nucleo`.
- Produces:
  - `abrirArmazemSqlite(nome = "dion.db"): Promise<Armazem>` com `expo-sqlite`. Tabelas `cache(chave TEXT PRIMARY KEY, valor TEXT)`, `fila(id INTEGER PRIMARY KEY AUTOINCREMENT, valor TEXT)`, `config(chave TEXT PRIMARY KEY, valor TEXT)`; valores em JSON.
  - `RedeNativa implements FonteRede` com NetInfo; `online = isConnected && isInternetReachable !== false`.
  - `armazenamentoSecureStore: ArmazenamentoSessao` com a chave `dion.renovacao`.
  - `gerarId()` com `expo-crypto` `randomUUID`.
  - `lerUrlServidor()` e `gravarUrlServidor(url)`, que validam a URL conforme as Global Constraints e devolvem a URL sem a barra final. A `baseUrl` do cliente é `url + "/api/v1"`.
  - `tema.ts`: estilos derivados de `@dion/nucleo` (`PALETA`) e dos tokens Bússola do web, copiados como constantes num único lugar: `primaria #1F4FE0`, `atrasada #DC2626`, `fundoAtrasada #FFF5F5`, `bordaAtrasada #FECACA`, `texto #0F172A`, `texto2 #64748B`, `divisoria #EEF0F4`, mais a variante escura.
  - `contexto.tsx`: `DionProvider` (sessão, cliente, cache, fila, rede, `QueryClient` com `networkMode: "always"`), com o mesmo fluxo de estado do web (verificando → autenticado/anonimo, `aoExpirar`).
  - Rotas:
    - `/servidor` aparece na primeira abertura, sem URL configurada;
    - `/entrar` faz login com e-mail e senha, com os mesmos textos de erro do web;
    - `(abas)` tem as abas Início, Calendário, Setores e Configurações, com abas embaixo no estilo Bússola.
- Mocks de teste: `expo-sqlite` por um adaptador jest com `better-sqlite3`, que não pode entrar como dependência sem aprovação. Usar o mock oficial do `jest-expo`, se houver; senão, o `ArmazemEmMemoria` da Task 1. Para `expo-secure-store` e NetInfo, mocks jest simples.

- [ ] **Step 0:** conferir no context7 a versão atual do Expo SDK, `expo-router` (tabs), `expo-sqlite` (API async), `expo-secure-store` e NetInfo; criar o app com o template oficial mínimo.
- [ ] **Step 1: Testes falhando:**
  - `testarArmazem("sqlite", abrirArmazemSqlite)` passa a suíte da Task 1 (se o mock do `expo-sqlite` não permitir, rodar a suíte contra a camada SQL com um driver de teste e registrar no relatório).
  - `UrlServidor`: `http://exemplo.com` é recusada; `http://10.0.2.2:8080` é aceita; `https://dion.exemplo.com/` grava `https://dion.exemplo.com`.
  - `EntrarErro`: 401 `nao_autenticado` mostra "E-mail ou senha incorretos.".
  - `PrimeiraAbertura`: sem URL configurada, a primeira tela é `/servidor`.
- [ ] **Step 2:** `pnpm --filter mobile test` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS; `pnpm --filter mobile exec tsc --noEmit` ok; `pnpm -r test` verde.
- [ ] **Step 5:** commit.

---

### Task 4: Início (mobile)

**Files:** `mobile/app/(abas)/inicio.tsx`, `mobile/src/dados/{leitura.ts,hoje.ts,emAberto.ts,preferencias.ts,setores.ts,tarefas.ts}`, `mobile/src/comum/LinhaItem.tsx`. Test: `mobile/app/__tests__/inicio.test.tsx`.

**Interfaces:**
- Mesmo comportamento do Início web (Task 5 da 1b e suas correções):
  - cabeçalho azul com os contadores para hoje, atrasadas e em aberto;
  - seção **Atrasadas** em bloco vermelho claro, com "venceu ontem / há N dias" a partir de `item.fim`, no fuso das preferências;
  - **Para hoje**;
  - **Em aberto** recolhível;
  - "Pendentes de envio";
  - botão "+".
- `lerComCache` com as mesmas chaves de cache do web (`hoje`, `em-aberto`, `preferencias`, `setores:todos`), e o fallback para o cache só em erro de rede ou offline.
- Atrasada sempre conclui. Ocorrência offline entra na fila. `filhos_abertos` abre a confirmação.
- Cores via `indicePorCriacao` de `@dion/nucleo`.
- Pull-to-refresh refaz as consultas.

- [ ] **Step 1: Testes falhando:** `SecaoAtrasadas`, `OfflineLeCache`, `OcorrenciaOffline`, `ConcluirComFilhos` (os mesmos cenários do web, adaptados ao `@testing-library/react-native`) e `FusoDoAparelhoIgnorado` (aparelho em UTC: "venceu ontem" conta pelo dia de São Paulo).
- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** commit.

---

### Task 5: Calendário (mobile)

**Files:** `mobile/app/(abas)/calendario.tsx`, `mobile/src/dados/calendario.ts`. Test: `mobile/app/__tests__/calendario.test.tsx`.

- Mesmo comportamento do Calendário web, incluindo as correções:
  - mês inicial e o destaque de "hoje" vêm do fuso das preferências;
  - cabeçalho e setas sempre visíveis;
  - mês sem cache, quando offline, mostra o erro no corpo;
  - até 3 pontos por dia, deduplicados pela cor do setor;
  - lista do dia com a `LinhaItem`.
- Grade 7×N com toque por dia (`accessibilityLabel` com a data completa).
- [ ] **Step 1: Testes falhando:** `HojeNoFusoDasPreferencias` (relógio em `2027-01-01T01:00Z` → abre "Dezembro 2026" com o 31 destacado), `PontosPorSetor`, `OfflineMesSemCache`.
- [ ] **Step 2–5:** FAIL → implementar → PASS → commit.

---

### Task 6: Setores e árvore (mobile)

**Files:** `mobile/app/(abas)/setores.tsx`, `mobile/app/setor/[id].tsx`. Test: `mobile/app/__tests__/setores.test.tsx`.

- Lista com crachá, a contagem "N abertas · M atrasadas", os arquivados recolhidos e a lista **Em aberto**.
- Criar setor, com o erro de prefixo duplicado em pt-BR. Arquivar e desarquivar. Os dois exigem conexão.
- A árvore indentada recolhe e expande (os dois primeiros níveis abertos); tocar abre `/tarefa/[id]`.
- [ ] **Step 1: Testes falhando:** `ArvoreIndentada`, `CriarSetorDuplicado`, `ArvoreOffline`.
- [ ] **Step 2–5:** FAIL → implementar → PASS → commit.

---

### Task 7: Tarefa — criação rápida, detalhe e edição simples (mobile)

**Files:** `mobile/app/tarefa/nova.tsx`, `mobile/app/tarefa/[id].tsx`, `mobile/src/tarefa/*`. Test: `mobile/app/__tests__/tarefa.test.tsx`, `nova.test.tsx`.

**Interfaces:**
- **Nova tarefa:**
  - Campos: nome, setor (padrão: o último usado se ainda ativo, senão o primeiro ativo), data opcional (dia inteiro) e pai opcional (só online).
  - Online → `POST` com `Idempotency-Key`. Se cair com erro de rede, vai para a fila com a mesma chave.
  - Offline → direto para a fila.
- **Detalhe:**
  - Mostra tudo: código, caminho, período efetivo, progresso, metas, Motivo/Como/Porque, categorias, origem, recorrência e janelas (estas duas só em texto).
  - Ações online: concluir (com `filhos_abertos`), cancelar, reabrir e marcar metas.
  - Edição simples online: nome, descrição, prioridade, reflexão, lembrete e datas (dia inteiro, ou início/fim com hora no fuso).
  - O `PATCH` sai de `diferenca` do `@dion/nucleo`.
  - `conflito_periodo` abre a confirmação listando as afetadas, e confirmar repete com `confirmar=true`.
  - Recorrência, janelas, mover e "datas fixas" aparecem só para leitura, com "Edite no computador".
  - Offline, a tela fica só de leitura, com o aviso.
- [ ] **Step 1: Testes falhando:** `NovaOfflineFila`, `FalhaDeRedeReusaChave`, `PatchSoAlterados`, `EncolherPaiConfirma`, `RecorrenciaSomenteLeitura` e `HoraNoFuso` (19:00 em São Paulo → `22:00Z`).
- [ ] **Step 2–5:** FAIL → implementar → PASS → commit.

---

### Task 8: Configurações, painel da fila e sincronização (mobile)

**Files:** `mobile/app/(abas)/configuracoes.tsx`, `mobile/src/comum/PainelFila.tsx`, `mobile/src/sincronizacao.ts`. Test: `mobile/app/__tests__/configuracoes.test.tsx`, `mobile/src/sincronizacao.test.ts`.

- **Configurações:**
  - Perfil, trocar senha (mínimo de 10 caracteres) e preferências (fuso, tema Sistema/Claro/Escuro, resumo da manhã com ativo e horário). Salvar o fuso invalida tudo o que depende de data.
  - URL do servidor, para ver e trocar. Trocar a URL também desloga.
  - Sair segue o mesmo fluxo do web:
    1. limpa a sessão local primeiro;
    2. aguarda o envio em curso por até 5 s;
    3. limpa o cache e a fila, avisando se houver pendentes;
    4. dispara `POST /auth/sair` sem esperar a resposta, com timeout;
    5. cancela as notificações agendadas.
- **Sincronização:** usa `iniciarSincronizacao` e `garantirDono` do `@dion/nucleo` com `RedeNativa`. Esvazia a fila na reconexão, na abertura do app (`AppState` ativo) e a cada 60 s online; a invalidação vem depois de esvaziar.
- **PainelFila:** indicador "N pendentes" / "N com erro" com "Tentar de novo" (que reenvia na hora) e "Descartar".
- [ ] **Step 1: Testes falhando:** `DonoDiferente` (fila de A, login como B → fila vazia e nada enviado), `SairComPendentes`, `ReconectarEsvazia` e `TemaAplicado`.
- [ ] **Step 2–5:** FAIL → implementar → PASS → commit.

---

### Task 9: Notificações — resumo da manhã e lembretes

**Files:** `mobile/src/notificacoes/{planejar.ts,agendar.ts}`, ligação em `contexto.tsx`. Test: `mobile/src/notificacoes/planejar.test.ts`, `agendar.test.ts`.

**Interfaces:**
- `planejar(entrada: { agora: Date; fuso: string; preferencias: { resumo_ativo: boolean; resumo_horario: string }; diasDoMes: Record<string, Item[]>; tarefasComLembrete: { id, nome, codigo, inicio: string /* RFC 3339 */, lembrete_minutos_antes: number }[] }): Planejada[]` é uma função pura, onde `Planejada = { id: string; quando: Date; titulo: string; corpo: string }`.
  - **Resumo:** para cada um dos próximos 7 dias (contando hoje, se o horário ainda não passou) gera um item:
    - `id = "resumo:YYYY-MM-DD"`, `quando` = `resumo_horario` daquele dia no `fuso`;
    - título "Hoje no Dion";
    - corpo "N tarefas: <até 3 nomes>…", ou "Nada agendado para hoje." quando o dia estiver vazio.
    - `resumo_ativo = false` → nenhum resumo.
  - **Lembrete:** para cada tarefa com `inicio` futuro dentro de 7 dias, `id = "lembrete:<tarefaId>"`, `quando = inicio − lembrete_minutos_antes`, título "Lembrete: <código>", corpo = nome. Ignora os que já passaram.
- `agendar(planejadas, notifications = expo-notifications)`:
  - garante o canal `dion-rotina`;
  - cancela só os agendamentos do Dion cujo id (em `content.data.id`) não está em `planejadas` ou mudou de horário ou texto;
  - agenda os novos com o trigger `DATE`.
  - Abrir o app repetidamente nunca duplica.
- **Quando replanejar:** ao abrir o app, depois de cada sincronização com `enviados > 0`, ao carregar um novo mês ou hoje, e ao salvar as preferências. Os dados vêm do cache (`mes:*`, `hoje`, `preferencias`), então funciona offline.
- **Permissão:** pedir só quando o resumo estiver ativo ou existir algum lembrete. Se negada, não agenda nada e mostra nas Configurações "Notificações desativadas no Android".
- [ ] **Step 1:** conferir no context7 o trigger `DATE`, `getAllScheduledNotificationsAsync`, `cancelScheduledNotificationAsync` e as permissões do `expo-notifications`.
- [ ] **Step 2: Testes falhando** (com o módulo de notificações falso):
  - `ResumoNoFuso`: aparelho em UTC, `agora = 2026-12-24T12:00Z`, fuso São Paulo, horário `07:00` → o primeiro resumo é `2026-12-25T10:00Z` (hoje já passou das 07:00 em SP); são 7 itens.
  - `ResumoConteudo`: dia com 4 tarefas → "4 tarefas: A, B, C…"; dia vazio → "Nada agendado para hoje.".
  - `ResumoDesativado` → 0 resumos.
  - `Lembrete`: início `2026-12-25T22:00Z` com 30 min → `21:30Z`; um lembrete já passado não entra.
  - `SemDuplicar`: chamar `agendar` 3× com o mesmo plano → 7 resumos agendados ao todo.
  - `Replanejar`: o horário muda de 07:00 para 06:30 → os 7 antigos são cancelados e 7 novos agendados.
  - `PermissaoNegada` → nada agendado e a flag para a UI.
- [ ] **Step 3–5:** FAIL → implementar → PASS → commit.

---

### Task 10: APK assinado local

**Files:** `scripts/apk.sh`, `mobile/app.json` (`android.package = "dev.dion.app"`, nome "Dion", ícone e splash azul `#1F4FE0` com um ícone simples gerado — uma bússola em SVG convertida para PNG pelo próprio script, ou um PNG feito em código; nada baixado da internet), `.gitignore` (`mobile/android/`, `mobile/ios/`, `*.keystore`, `*.jks`).

**Interfaces:**
- `scripts/apk.sh`:
  1. confere `ANDROID_HOME` e o JDK; se faltar, sai com uma mensagem clara;
  2. gera a keystore de release em `~/.config/dion/android-release.keystore` na primeira vez (com `keytool`). A senha é aleatória, gerada e guardada em `~/.config/dion/android-release.env` com `chmod 600`, nunca no repositório nem na saída;
  3. roda `pnpm --filter mobile exec expo prebuild --platform android --clean`;
  4. aplica a configuração de assinatura de release lendo as variáveis de ambiente (como na documentação do Expo, *local app production*), via config plugin ou patch idempotente;
  5. roda `./gradlew assembleRelease`;
  6. copia o resultado para `mobile/dist/dion-<versao>.apk`;
  7. verifica com `apksigner verify --print-certs` (só a impressão digital do certificado, nunca a senha).
- Se houver um aparelho em `adb devices`, oferece `adb install -r`; o script não instala sozinho.
- [ ] **Step 0:** conferir os pré-requisitos; faltando → BLOCKED citando a seção Pré-requisitos.
- [ ] **Step 1:** `scripts/apk.sh` → APK gerado; `apksigner verify` → "Verified using v2 scheme" (ou o equivalente); `aapt dump badging` → `package: name='dev.dion.app'`.
- [ ] **Step 2:** se houver emulador ou aparelho: instalar, abrir, configurar a URL (`http://10.0.2.2:8080` no emulador, com o `dion servir` local), entrar com uma conta de teste e ver o Início. Registrar com captura (`adb exec-out screencap -p`). Sem aparelho, registrar isso.
- [ ] **Step 3:** `pnpm -r test`, `scripts/e2e.sh` e `cd servidor && go test ./...` → tudo verde.
- [ ] **Step 4:** commit.

---

## Fora desta fase

- Login Google no Android e no desktop.
- iOS.
- Push (FCM) e caixa de entrada (fase 4).
- "Compartilhar → Dion" (fase 4).
- Edição completa de recorrência, janelas e mover no Android.
- Play Store.
- Deploy (1d). Um celular de verdade só conversa com o servidor depois que ele tiver HTTPS na VM.
