import { Text, View } from "react-native";
import { useTema } from "../tema";

export function Secao({ titulo, contagem, variante }: { titulo: string; contagem: number; variante?: "atrasada" }) {
  const t = useTema();
  const atrasada = variante === "atrasada";
  return (
    <View testID={`secao-${titulo}`} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12, marginBottom: 2 }}>
      <Text accessibilityRole="header" style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.7, color: atrasada ? t.atrasada : t.texto2 }}>
        {titulo}
      </Text>
      <Text
        style={{
          fontSize: 11,
          fontWeight: "600",
          paddingHorizontal: 8,
          paddingVertical: 1,
          borderRadius: 999,
          overflow: "hidden",
          backgroundColor: atrasada ? t.contagemAtrasada : t.superficieSuave,
          color: atrasada ? t.atrasada : t.texto2,
        }}
      >
        {contagem}
      </Text>
    </View>
  );
}
