# Dion — Rotinas — design curto

> Aprovado por Arthur em 2026-12-26. Referência: prints do app "To-Do List" (lista de hábitos e criação de hábito), que não deixa criar rotinas próprias.

**Intenção:** hábitos diários próprios (água, dentes, dormir cedo…) com ícone, avisos e sequência de dias, separados das tarefas.

**Modelo (servidor, migração `00011_rotinas.sql`)**
- `rotinas`:
  - `id`, `usuario_id`;
  - `nome` (1–80);
  - `icone` (chave do catálogo, texto);
  - `cor` (hex, opcional);
  - `frase` (0–140);
  - `dias_semana` (int[] com valores de 0 = domingo a 6, não vazio);
  - `horarios` (text[] "HH:MM", de 0 a 6 itens);
  - `ativa` (bool, padrão true);
  - `ordem` (int);
  - `criada_em`, `alterada_em`.
- `rotina_marcas(rotina_id FK ON DELETE CASCADE, data date, marcada_em timestamptz, PRIMARY KEY (rotina_id, data))`.
- A sequência (`sequencia`) é calculada no servidor: o número de dias **previstos** seguidos com marca, contando para trás a partir de hoje no fuso do usuário. Hoje ainda sem marca não quebra a sequência. Dias fora de `dias_semana` são pulados.

**API (autenticada, sempre do próprio usuário)**
- `GET /rotinas` devolve as rotinas com `sequencia`, `feita_hoje` e `prevista_hoje`.
- `POST /rotinas` cria; `PATCH /rotinas/{id}` edita; `DELETE /rotinas/{id}` apaga (com as marcas).
- `PUT /rotinas/{id}/marcas/{data}` marca e `DELETE /rotinas/{id}/marcas/{data}` desmarca. Ambos são idempotentes e aceitam `Idempotency-Key`, como as tarefas, para funcionar pela fila offline.

**Android**
- **Barra de abas:** Início, Calendário, **Rotinas**, Áreas, Ajustes. O ícone da aba Rotinas é `repeat` ou `sprout`.
- **Aba Rotinas:**
  - Título grande, com as seções "Hoje" (previstas para hoje) e "Outros dias".
  - Cada rotina é um cartão com o ícone num círculo na cor dela, o nome, os horários, o foguinho com o número da sequência e um círculo para marcar.
  - Marcar não pede confirmação: o toque alterna entre feita e não feita, porque é reversível.
  - FAB "+" abre "Nova rotina".
- **Nova/editar rotina:** em cartões.
  - Escolha do ícone em grade e da cor na paleta de Área.
  - Nome, frase de lembrete, chips dos dias (dom…sáb, todos ligados por padrão) e horários em chips com "+", usando o seletor de hora nativo.
  - Na edição, ficam também Ativa e Excluir (este com confirmação).
- **Modelos:** "Começar de um modelo" mostra uma lista agrupada (Saúde, Mente, Vida). Tocar num modelo abre "Nova rotina" já preenchida.
  - Saúde: Beba água, Escovar os dentes, Tomar banho, Ir para a cama cedo, Acordar cedo, Tomar remédio, Coma frutas.
  - Mente: Meditação, Escrever um diário, Ler.
  - Vida: Estudar, Exercício, Caminhar, Alongar.
- **Início:** seção recolhida "Rotinas (n)" com as previstas para hoje ainda não feitas. Marcar ali tem o mesmo efeito da aba Rotinas.
- **Avisos:** notificação local do Android em cada horário, só nos dias previstos. Título = nome, corpo = frase. As notificações são reagendadas sempre que as rotinas mudam, aproveitando o mecanismo de lembretes que já existe (`planejar.ts`).
- **Offline:** a lista sai do cache. Marcar e desmarcar entram na fila. Criar e editar só funcionam online, como as Áreas.
- **Catálogo de ícones:** cerca de 40 chaves mapeadas para MaterialCommunityIcons (`cup-water`, `tooth`, `shower`, `weather-night`, `weather-sunny`, `pill`, `food-apple`, `meditation`, `notebook`, `book-open-variant`, `school`, `dumbbell`, `walk`, `yoga`, `bike`, `swim`…).

**Fora:** rotinas no web e no desktop (etapa MUI); Google Agenda; estatísticas e mapa de calor.

**Abordagens**
- *A (escolhida):* entidade própria `rotinas`. Semântica simples (dias, horários, sequência) e não polui a árvore de tarefas.
- *B:* tarefa recorrente com ícone. Reaproveita a recorrência, mas mistura hábito com tarefa e complica a sequência e os vários horários.
