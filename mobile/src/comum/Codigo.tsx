import { StyleSheet, Text } from "react-native";

export function Codigo({ codigo, cor }: { codigo: string; cor: string }) {
  return <Text style={[estilos.codigo, { backgroundColor: cor }]}>{codigo}</Text>;
}

const estilos = StyleSheet.create({
  codigo: { color: "#FFFFFF", borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1, fontFamily: "monospace", fontSize: 10, overflow: "hidden" },
});
