# Dion — animações do Android — plano

Spec: `docs/superpowers/specs/2026-12-27-dion-animacoes-design.md`. Um commit por task.
Verificação antes de cada commit: `cd mobile && npx tsc --noEmit -p tsconfig.json && npx jest --maxWorkers=2`.

## Task 0 — Base
- `expo-haptics` (única dependência nova), mock em `mobile/__mocks__/expo-haptics.ts`.
- Mock do Reanimated em `mobile/jest.setup.ts` (`react-native-reanimated/mock`).
- `mobile/src/comum/movimento.ts`: `useMovimentoReduzido`, `vibrarLeve`, `vibrarSucesso`, durações.
- Teste: `movimento.test.ts` (vibrações chamam o haptics e engolem erro).

## Task 1 — Check que se desenha (item 1)
- `mobile/src/comum/CheckAnimado.tsx`: círculo enche e ✓ revelado da esquerda para a direita (~250 ms).
- Usar em `LinhaItem.tsx`, `CaixaConcluir` (`app/setor/[id].tsx`) e `CirculoMarcar` (`src/rotinas/CartaoRotina.tsx`); vibração leve ao tocar.
- Testes: `LinhaItem.test.tsx` (impactAsync ao concluir), `rotinas.test.tsx` (impactAsync ao marcar).

## Task 2 — Tarefa saindo da lista (item 2)
- Raiz de `LinhaItem` e cartão do detalhe da Área em `Animated.View` com `exiting` (FadeOut + encolhe) e `layout={LinearTransition}`; `ReduceMotion.System`.
- Sem teste visual; testes existentes como contrato.

## Task 3 — Rotinas: foguinho e confete (item 3)
- `CartaoRotina`: foguinho pulsa (mola 1 → 1,3 → 1) quando a sequência aumenta.
- `mobile/src/rotinas/Confete.tsx` (partículas em `View`, ~1,2 s) e `completaODia` em `src/dados/rotinas.ts`.
- Aba Rotinas e Início: ao marcar a última prevista do dia → confete (se não reduzir movimento) + `notificationAsync(Success)`.
- Testes: `completaODia` (unitário); tela Rotinas: confete só na última, nunca com reduzir movimento, vibração de sucesso.

## Task 4 — Entrada em cascata (item 4)
- `mobile/src/comum/Cascata.tsx`: `FadeInDown` 300 ms, atraso 40 ms × índice (até 10), só na primeira montagem da tela.
- Início (grupos/rotinas), Áreas (cartões) e Rotinas (cartões).

## Task 5 — Seção recolhível (item 5)
- `Secao.tsx`: seta gira 180° e o conteúdo entra/sai com altura animada (250 ms).
- Teste existente de alternância continua; novo: estado `expanded` alterna.

## Task 6 — Barra de abas (item 6)
- `BarraAbas.tsx`: pílula de destaque desliza com mola até a aba ativa; ícone tocado dá pulinho 1 → 1,15 → 1.

## Task 7 — Calendário (item 7)
- Círculo do dia selecionado desliza (indicador absoluto animado); troca de mês desliza conforme a direção; `PanResponder` (sem dependência) troca o mês no arraste horizontal.
- Teste: arraste para a esquerda avança o mês (handler do gesto).

## Task 8 — FAB (item 8)
- `Fab.tsx`: "+" gira 45° ao tocar, navega e volta ao receber foco (`useFocusEffect`).
- Teste: toque chama `onPress` (navega).
