import { Text, View } from "react-native";
import { useTema } from "../tema";

export function Secao({ titulo, contagem, variante, cor }: { titulo: string; contagem: number; variante?: "atrasada"; cor?: string }) {
  const t = useTema();
  const atrasada = variante === "atrasada";
  const corTexto = cor ?? (atrasada ? t.atrasada : t.texto2);
  return (
    <View testID={`secao-${titulo}`} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12, marginBottom: 2 }}>
      <Text accessibilityRole="header" style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.7, color: corTexto }}>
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
          color: corTexto,
        }}
      >
        {contagem}
      </Text>
    </View>
  );
}
