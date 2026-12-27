import { useCallback, useEffect } from "react";
import { Pressable } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useTema } from "../tema";
import { useBaseFab } from "./BarraAbas";
import { REDUZIR } from "./movimento";

const GIRO = { duration: 150, reduceMotion: REDUZIR };

// Botão "+" flutuante acima da barra de abas, à direita, sem sobrepô-la.
// Ao tocar, o "+" gira 45° (vira "×") e volta quando a tela recebe foco de novo;
// com `aberto`, o giro acompanha esse estado (formulário aberto na própria tela).
export function Fab({ rotulo, onPress, base, desabilitado, dica, aberto }: { rotulo: string; onPress: () => void; base?: number; desabilitado?: boolean; dica?: string; aberto?: boolean }) {
  const t = useTema();
  const baseAbas = useBaseFab();
  const giro = useSharedValue(0);
  const controlado = aberto !== undefined;
  useEffect(() => {
    if (controlado) giro.value = withTiming(aberto ? 45 : 0, GIRO);
  }, [aberto, controlado, giro]);
  useFocusEffect(
    useCallback(() => {
      if (!controlado) giro.value = withTiming(0, GIRO);
    }, [controlado, giro]),
  );
  const estilo = useAnimatedStyle(() => ({ transform: [{ rotate: `${giro.value}deg` }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      onPress={() => {
        if (!controlado) giro.value = withTiming(45, GIRO);
        onPress();
      }}
      disabled={desabilitado}
      accessibilityState={{ disabled: !!desabilitado }}
      accessibilityHint={dica}
      style={{
        position: "absolute", right: 20, bottom: base ?? baseAbas, width: 56, height: 56, borderRadius: 28,
        backgroundColor: t.primaria, alignItems: "center", justifyContent: "center", opacity: desabilitado ? 0.5 : 1,
        elevation: 6, shadowColor: t.sombra, shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 },
      }}
    >
      <Animated.View testID="fab-icone" style={estilo}>
        <MaterialCommunityIcons name="plus" size={28} color={t.sobrePrimaria} />
      </Animated.View>
    </Pressable>
  );
}
