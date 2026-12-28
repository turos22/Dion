import { useEffect } from "react";
import { View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { REDUZIR } from "../comum/movimento";
import { useTema } from "../tema";

function Ponto({ atraso, cor }: { atraso: number; cor: string }) {
  const y = useSharedValue(0);
  useEffect(() => {
    const c = { duration: 300, reduceMotion: REDUZIR };
    y.value = withDelay(atraso, withRepeat(withSequence(withTiming(-4, c), withTiming(0, c)), -1, false, undefined, REDUZIR), REDUZIR);
  }, [atraso, y]);
  const estilo = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: cor }, estilo]} />;
}

// "Digitando": três pontinhos que pulam em sequência enquanto a resposta não começa.
export function Digitando() {
  const t = useTema();
  return (
    <View testID="digitando" accessible accessibilityLabel="Respondendo" style={{ flexDirection: "row", gap: 5, paddingVertical: 6 }}>
      {[0, 150, 300].map((a) => (
        <Ponto key={a} atraso={a} cor={t.texto2} />
      ))}
    </View>
  );
}
