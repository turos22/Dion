import { Pressable, StyleSheet, Text } from "react-native";
import { RAIO, useTema } from "../tema";

export function Botao({ texto, aoTocar, desabilitado }: { texto: string; aoTocar: () => void; desabilitado?: boolean }) {
  const t = useTema();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!desabilitado }}
      disabled={desabilitado}
      onPress={aoTocar}
      style={[estilos.botao, { backgroundColor: t.primaria, opacity: desabilitado ? 0.6 : 1 }]}
    >
      <Text style={estilos.texto}>{texto}</Text>
    </Pressable>
  );
}

export function MensagemErro({ texto }: { texto: string }) {
  const t = useTema();
  return (
    <Text accessibilityRole="alert" style={{ color: t.atrasada }}>
      {texto}
    </Text>
  );
}

const estilos = StyleSheet.create({
  botao: { borderRadius: RAIO, paddingVertical: 12, alignItems: "center" },
  texto: { color: "#FFFFFF", fontWeight: "600", fontSize: 16 },
});
