import type { ReactNode } from "react";
import { View } from "react-native";
import { Appbar } from "react-native-paper";
import { useRouter } from "expo-router";
import { Tela } from "../comum/Tela";
import { useTema } from "../tema";

export function Subtela({ titulo, testID, children }: { titulo: string; testID: string; children: ReactNode }) {
  const router = useRouter();
  const t = useTema();
  return (
    <Tela testID={testID} estiloConteudo={{ gap: 12, paddingBottom: 24 }}>
      <Appbar style={{ backgroundColor: t.fundo2 }}>
        <Appbar.BackAction accessibilityLabel="Voltar" onPress={() => (router.canGoBack() ? router.back() : router.replace("/configuracoes"))} />
        <Appbar.Content title={titulo} />
      </Appbar>
      <View style={{ paddingHorizontal: 16, gap: 12 }}>{children}</View>
    </Tela>
  );
}
