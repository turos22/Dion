import * as Haptics from "expo-haptics";
import { ReduceMotion, useReducedMotion } from "react-native-reanimated";

// Durações do design: toques 150–250 ms, transições até 300 ms, comemoração até 1,2 s.
export const DURACAO_TOQUE = 250;
export const DURACAO_TRANSICAO = 300;
export const DURACAO_COMEMORACAO = 1200;
// Toda animação segue a preferência do sistema: com "reduzir movimento", vira instantânea.
export const REDUZIR = ReduceMotion.System;

// "Reduzir movimento" do Android ligado?
export function useMovimentoReduzido(): boolean {
  return useReducedMotion();
}

// Vibração curta ao concluir/marcar. Falha de haptics nunca atrapalha a ação.
export function vibrarLeve(): void {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

// Vibração de sucesso ao fechar o dia de rotinas.
export function vibrarSucesso(): void {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
}
