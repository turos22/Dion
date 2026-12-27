import { View } from "react-native";
import type { Tokens } from "../tema";

// Opções do pager de abas: cena, placeholder e pager com o fundo do tema para não piscar branco ao trocar.
export function opcoesAbas(t: Tokens, reduzido: boolean) {
  return {
    swipeEnabled: true,
    animationEnabled: !reduzido,
    lazy: true,
    lazyPreloadDistance: 1,
    lazyPlaceholder: () => <View testID="cena-carregando" style={{ flex: 1, backgroundColor: t.fundo2 }} />,
    sceneStyle: { backgroundColor: t.fundo2 },
  };
}
