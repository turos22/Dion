import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTema } from "../tema";

// Título de seção "Título (n)"; com filhos, vira recolhível com seta ˄/˅.
export function Secao({
  titulo, contagem, variante, cor, children, inicialAberta = true,
}: { titulo: string; contagem: number; variante?: "atrasada"; cor?: string; children?: ReactNode; inicialAberta?: boolean }) {
  const t = useTema();
  const [aberta, setAberta] = useState(inicialAberta);
  const corTexto = cor ?? (variante === "atrasada" ? t.atrasada : t.texto);
  const recolhivel = children !== undefined;
  const conteudo = (
    <>
      <Text accessibilityRole="header" style={{ fontSize: 16, fontWeight: "700", color: corTexto, flex: 1 }}>
        {`${titulo} (${contagem})`}
      </Text>
      {recolhivel && <MaterialCommunityIcons name={aberta ? "chevron-up" : "chevron-down"} size={22} color={t.texto2} />}
    </>
  );
  const estilo = { flexDirection: "row" as const, alignItems: "center" as const, minHeight: 44, marginTop: 8 };
  return (
    <View testID={`secao-${titulo}`}>
      {recolhivel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${titulo}, ${contagem}`}
          accessibilityState={{ expanded: aberta }}
          onPress={() => setAberta((a) => !a)}
          style={estilo}
        >
          {conteudo}
        </Pressable>
      ) : (
        <View style={estilo}>{conteudo}</View>
      )}
      {recolhivel && aberta && children}
    </View>
  );
}
