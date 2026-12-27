import { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { DURACAO_TOQUE, REDUZIR } from "./movimento";

// Círculo de concluir: ao marcar, o fundo enche a partir do centro e o ✓ é
// revelado da esquerda para a direita, como se fosse traçado (~250 ms).
export function CheckAnimado({
  marcado, cor, corCheck = "#FFFFFF", tamanho = 22, borda = 2,
}: { marcado: boolean; cor: string; corCheck?: string; tamanho?: number; borda?: number }) {
  const progresso = useSharedValue(marcado ? 1 : 0);
  useEffect(() => {
    progresso.value = withTiming(marcado ? 1 : 0, { duration: DURACAO_TOQUE, easing: Easing.out(Easing.cubic), reduceMotion: REDUZIR });
  }, [marcado, progresso]);

  const interno = tamanho - borda * 2;
  const estiloFundo = useAnimatedStyle(() => ({ transform: [{ scale: progresso.value }], opacity: progresso.value > 0 ? 1 : 0 }));
  // O traço só começa depois que o círculo encheu um pouco.
  const estiloTraco = useAnimatedStyle(() => ({ width: interno * Math.min(1, Math.max(0, (progresso.value - 0.3) / 0.7)) }));

  return (
    <View style={{ width: tamanho, height: tamanho, borderWidth: borda, borderColor: cor, borderRadius: tamanho / 2, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
      <Animated.View style={[{ position: "absolute", width: interno, height: interno, borderRadius: interno / 2, backgroundColor: cor }, estiloFundo]} />
      <Animated.View style={[{ position: "absolute", left: 0, top: 0, height: interno, overflow: "hidden" }, estiloTraco]}>
        <View style={{ width: interno, height: interno, alignItems: "center", justifyContent: "center" }}>
          {marcado && <Text style={{ color: corCheck, fontSize: interno * 0.65, lineHeight: interno * 0.8, fontWeight: "700" }}>✓</Text>}
        </View>
      </Animated.View>
    </View>
  );
}
