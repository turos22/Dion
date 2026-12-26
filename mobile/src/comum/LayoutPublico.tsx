import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Tela } from "./Tela";
import { RAIO, useTema } from "../tema";

export function LayoutPublico({ titulo, children }: { titulo: string; children: ReactNode }) {
  const t = useTema();
  return (
    <Tela bordas={[]}>
      <View style={[estilos.topo, { backgroundColor: t.primaria }]}>
        <Text style={[estilos.marca, { color: t.textoTopo }]}>Dion</Text>
        <Text style={{ color: t.textoTopo2 }}>suas tarefas, por setor</Text>
      </View>
      <View style={[estilos.cartao, { backgroundColor: t.fundo, borderColor: t.divisoria }]}>
        <Text accessibilityRole="header" style={[estilos.titulo, { color: t.texto }]}>
          {titulo}
        </Text>
        {children}
      </View>
    </Tela>
  );
}

const estilos = StyleSheet.create({
  topo: { paddingTop: 64, paddingBottom: 32, paddingHorizontal: 24 },
  marca: { fontSize: 28, fontWeight: "700" },
  cartao: { margin: 16, marginTop: -16, padding: 20, borderRadius: RAIO, borderWidth: 1, gap: 14 },
  titulo: { fontSize: 20, fontWeight: "600" },
});
