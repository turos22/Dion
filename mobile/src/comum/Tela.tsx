import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, type ScrollViewProps, type StyleProp, type ViewStyle } from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { useTema } from "../tema";
import { Cabecalho } from "./Cabecalho";

// Respiro entre a status bar (já descontada pelo safe-area) e o conteúdo.
export const RESPIRO_TOPO = 16;

type Props = {
  children: ReactNode;
  bordas?: Edge[];
  estiloConteudo?: StyleProp<ViewStyle>;
  testID?: string;
  titulo?: string;
} & Pick<ScrollViewProps, "refreshControl">;

export function Tela({ children, bordas = ["top"], estiloConteudo, testID, refreshControl, titulo }: Props) {
  const t = useTema();
  return (
    <SafeAreaView edges={bordas} style={{ flex: 1, backgroundColor: t.fundo2 }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView
          testID={testID}
          style={{ backgroundColor: t.fundo2 }}
          contentContainerStyle={[{ flexGrow: 1, paddingTop: RESPIRO_TOPO }, estiloConteudo]}
          keyboardShouldPersistTaps="handled"
          refreshControl={refreshControl}
        >
          {titulo != null && <Cabecalho titulo={titulo} />}
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
