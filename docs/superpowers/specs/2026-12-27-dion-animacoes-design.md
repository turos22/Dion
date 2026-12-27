# Dion — animações do Android — design curto

> Aprovado por Arthur em 2026-12-27 (itens 1, 2, 4, 5, 6, 7, 8 e 9 da proposta; fora: mola no toque e contadores rolando).

**Intenção:** dar vivacidade ao app, com o foco em tornar prazeroso concluir uma tarefa ou uma rotina.

**Escopo (só Android, Reanimated 4 já instalado)**
1. **Check que se desenha:** o círculo enche e o ✓ é traçado em cerca de 250 ms, com vibração curta (`expo-haptics`, `impactAsync(Light)`). Vale para tarefas (`LinhaItem` e o detalhe da Área) e Rotinas.
2. **Tarefa saindo da lista:** a tarefa concluída encolhe e sai (`exiting` FadeOut + encolhe, cerca de 250 ms), e os itens de baixo sobem com `LinearTransition` (Início, Calendário, detalhe da Área).
3. **Rotinas:**
   - o foguinho pulsa (escala 1 → 1,3 → 1 com mola) quando a sequência aumenta;
   - ao marcar a última rotina prevista do dia, aparece um confete de cerca de 1,2 s, feito com Reanimated (partículas em `View`, sem dependência nova), e uma vibração de sucesso (`notificationAsync(Success)`).
4. **Entrada em cascata:** os cartões de Início, Áreas e Rotinas entram com `FadeInDown`, 40 ms de atraso entre um e outro (até 10 itens) e 300 ms de duração. Só na primeira montagem da tela, não a cada recarga.
5. **Seções recolhíveis** (`Secao`): a altura anima ao abrir e fechar, e a seta gira 180°, em 250 ms.
6. **Barra de abas:** a pílula de destaque desliza até a aba ativa com mola, e o ícone tocado dá um pulinho (escala 1 → 1,15 → 1).
7. **Calendário:**
   - o círculo do dia selecionado desliza até o novo dia;
   - a troca de mês desliza para a esquerda ou a direita, conforme a seta;
   - o gesto de arrastar para os lados troca o mês.
8. **FAB:** o "+" gira 45° (vira "×") ao tocar, antes de navegar, e volta quando a tela recebe foco de novo.

**Regras:**
- toques em 150–250 ms, transições em até 300 ms, comemoração em até 1,2 s;
- nenhuma animação bloqueia a interação;
- com "reduzir movimento" ligado no Android (`useReducedMotion`/`ReduceMotion.System`), as animações viram instantâneas e o confete não aparece; a vibração continua.

**Fora:** mola nos toques e contadores rolando (a pedido de Arthur); som; web e desktop.

**Abordagens:** um caminho só. Reanimated já está no projeto, entra só `expo-haptics` como dependência nova, e o confete é próprio para não puxar Skia.
