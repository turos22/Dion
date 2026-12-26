import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { useTema } from "../tema";

// Cabeçalho sem bloco de cor: título grande sobre o fundo da tela.
export function Cabecalho({ titulo, subtitulo, children }: { titulo: string; subtitulo?: string; children?: ReactNode }) {
  const t = useTema();
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8 }}>
      <Text accessibilityRole="header" style={{ color: t.texto, fontSize: 28, fontWeight: "700" }}>
        {titulo}
      </Text>
      {subtitulo != null && <Text style={{ color: t.texto2, fontSize: 14, marginTop: 4 }}>{subtitulo}</Text>}
      {children}
    </View>
  );
}
