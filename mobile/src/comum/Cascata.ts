import { useEffect, useRef } from "react";
import { FadeInDown } from "react-native-reanimated";
import { DURACAO_TRANSICAO, REDUZIR } from "./movimento";

const ATRASO = 40;
const MAX_ITENS = 10;

// Entrada em cascata dos cartões: FadeInDown de 300 ms, 40 ms entre um e outro,
// só os 10 primeiros e só na primeira vez que a tela mostra conteúdo (não a cada recarga).
export function useCascata(pronto: boolean): (indice: number) => ReturnType<typeof FadeInDown.duration> | undefined {
  const ativa = useRef(true);
  useEffect(() => {
    if (pronto) ativa.current = false;
  }, [pronto]);
  return (indice) =>
    ativa.current && indice < MAX_ITENS ? FadeInDown.delay(indice * ATRASO).duration(DURACAO_TRANSICAO).reduceMotion(REDUZIR) : undefined;
}
