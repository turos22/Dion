import { Pressable } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTema } from "../tema";
import { useBaseFab } from "./BarraAbas";

// Botão "+" flutuante acima da barra de abas, à direita, sem sobrepô-la.
export function Fab({ rotulo, onPress, base, desabilitado, dica }: { rotulo: string; onPress: () => void; base?: number; desabilitado?: boolean; dica?: string }) {
  const t = useTema();
  const baseAbas = useBaseFab();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      onPress={onPress}
      disabled={desabilitado}
      accessibilityState={{ disabled: !!desabilitado }}
      accessibilityHint={dica}
      style={{
        position: "absolute", right: 20, bottom: base ?? baseAbas, width: 56, height: 56, borderRadius: 28,
        backgroundColor: t.primaria, alignItems: "center", justifyContent: "center", opacity: desabilitado ? 0.5 : 1,
        elevation: 6, shadowColor: t.sombra, shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 },
      }}
    >
      <MaterialCommunityIcons name="plus" size={28} color={t.sobrePrimaria} />
    </Pressable>
  );
}
