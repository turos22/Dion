# Dion — visual do Chat, ditado e abas sem piscar — design curto

> Pedido de Arthur em 2026-12-27, com templates de referência no Dribbble ("AI Scanner App" e "Chatbot mobile app animation") e um kit de UI de chatbot no Envato.

**Intenção:** o Chat com cara de assistente moderno, e a troca de abas sem flash branco.

**Escopo (Android)**
- **Tela vazia (conversa nova):**
  - Logo do Dion centralizada (`assets/splash.png`), com uma leve pulsação ou brilho, usando o `ReduceMotion` do sistema.
  - Saudação embaixo: "Olá, Arthur 👋" e "Como posso ajudar hoje?".
  - Grade 2×2 com **4 cartões de sugestão**. Cada um tem ícone e texto, e tocar envia o texto como mensagem:
    - "O que tenho para hoje?" (`calendar-today`);
    - "Resumo da minha semana" (`chart-timeline-variant`);
    - "Criar uma tarefa" (`plus-circle-outline`), que preenche o campo com "Criar tarefa: " em vez de enviar;
    - "O que concluí este mês?" (`check-all`).
  - Os cartões entram em cascata.
- **Com mensagens:**
  - A bolha do usuário fica à direita, em azul. A resposta da IA fica à esquerda, num cartão claro ou escuro conforme o tema, com o ícone do Dion pequeno ao lado.
  - Enquanto a resposta não começa, aparecem três pontinhos animados ("digitando").
- **Campo flutuante:** uma "pílula" arredondada acima da barra de abas, com sombra, no lugar do campo com contorno de hoje. Dentro dela ficam:
  - o texto, que cresce até 5 linhas;
  - o botão de **microfone**: ditado pelo reconhecimento de voz nativo do Android, via `expo-speech-recognition` (dependência nova), em pt-BR, com resultados parciais aparecendo no campo e o botão pulsando enquanto escuta;
  - o botão **enviar**, que só fica ativo com texto.
  - Permissão de microfone pedida no primeiro uso. Se for negada, mostra um aviso curto.
  - Com o teclado aberto, a pílula sobe junto com ele.
- **Abas sem piscar branco:**
  - O fundo do pager e de cada cena usa a cor de fundo do tema (`sceneStyle`, `style` do TabView e o placeholder de cena preguiçosa).
  - A cor de fundo da janela nativa também segue o tema (`expo-system-ui` `setBackgroundColorAsync`, se já houver; senão, o `backgroundColor` do `app.json` com variante escura).
  - Cenas vizinhas pré-carregadas (`lazy` com `lazyPreloadDistance: 1`).

**Fora:** voz falada pela IA (fase 4); anexos.

**Abordagens:** só um caminho fazia sentido. A pílula e os cartões usam os componentes e o tema atuais. Para o ditado, `expo-speech-recognition` usa o `SpeechRecognizer` nativo e evita depender do microfone do teclado.
