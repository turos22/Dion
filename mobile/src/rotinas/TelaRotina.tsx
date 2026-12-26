import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { AvisoOffline } from "../comum/AvisoOffline";
import { Tela } from "../comum/Tela";
import { useTema } from "../tema";

export function TelaRotina({ titulo, children }: { titulo: string; children: ReactNode }) {
  const t = useTema();
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: t.fundo2 }}>
      <Tela testID="tela-rotina" estiloConteudo={{ paddingBottom: 32 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 12 }}>
          <Pressable accessibilityRole="link" accessibilityLabel="Voltar para Rotinas" onPress={() => router.replace("/rotinas")} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 }}>
            <MaterialCommunityIcons name="arrow-left" size={22} color={t.texto} />
            <Text style={{ color: t.texto2, fontSize: 14 }}>Rotinas</Text>
          </Pressable>
          <Text accessibilityRole="header" style={{ color: t.texto, fontSize: 28, fontWeight: "700" }}>{titulo}</Text>
          <AvisoOffline />
          {children}
        </View>
      </Tela>
    </View>
  );
}
