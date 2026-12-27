# Plano — visual do Chat, ditado e abas sem piscar

Spec: `docs/superpowers/specs/2026-12-27-dion-chat-visual-design.md`. Contrato: streaming, proposta Criar/Descartar, Nova conversa e lista seguem como hoje (`app/__tests__/chat.test.tsx`).

Verificação antes de cada commit: `cd mobile && npx tsc --noEmit -p tsconfig.json && npx jest --maxWorkers=2`.

1. **Dependência e mock** — `expo-speech-recognition` 58.2.0 fixa, plugin no `app.json` com textos de permissão em pt-BR, mock em `mobile/__mocks__/expo-speech-recognition.ts` (emite eventos e controla a permissão).
2. **Abas sem piscar** — `opcoesAbas(t, reduzido)` em `src/comum/abas.ts`: `sceneStyle` com `fundo2`, `lazy` + `lazyPreloadDistance: 1`, placeholder com o fundo; `style` do TabView com o fundo. Teste unitário da função.
3. **Tela vazia** — logo pulsando (respeita ReduceMotion), saudação e 4 cartões em cascata. TDD: tocar cartão envia o texto; "Criar uma tarefa" preenche "Criar tarefa: ".
4. **Bolhas e digitando** — usuário à direita em azul, IA à esquerda com ícone; três pontinhos com rótulo "Respondendo".
5. **Pílula e ditado** — campo flutuante com sombra, até 5 linhas, enviar só com texto; microfone com `useDitado` (pt-BR, parciais no campo, pulsa ao escutar, aviso se a permissão for negada). TDD com o mock.
6. **APK, push e PR.**

Fora: `expo-system-ui` (não está no projeto; a cor de fundo nativa fica como está — o flash vem das cenas JS).
